import {build} from 'esbuild'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {readCompact,geometryFromCompact} from './src/compact.js'
import {BufferGeometry,BufferAttribute} from 'three'
import {config,restBits,labels} from './src/railData.js'
import {stillProfileCSS} from './src/profile.js'
import {fixedBuild} from './src/fixedBuild.js'

const project=new URL('./',import.meta.url)
const read=(path,encoding)=>readFile(new URL(path,project),encoding)
const output=(path,contents)=>writeFile(new URL('public/'+path,project),contents)
await mkdir(new URL('public/assets/',project),{recursive:true})

// The browser never needs shader comments or indentation. Only compact
// the literal GLSL in these modules. Leave #version on its own line.
const glsl={name:'compact-shaders',setup(b){
 b.onLoad({filter:/\/(?:aviation|night|district|cityGlass|aerial|dollyShaders|precision|wind)\.js$/},async({path})=>{
  const file=await readFile(path,'utf8')
  const contents=file.replace(/\x60([^\x60]*)\x60/g,(_,shader)=>{
   const clean=shader.replace(/\/\/[^\n]*/g,'').replace(/\s+/g,' ')
     .replace(/\s*([{}()[\],;=*\/])\s*/g,'$1')
     .replace('#version 300 es ','#version 300 es\n')
   return '\x60'+clean+'\x60'
  })
  return {contents}
 })
}}

const assembly=await build({
 plugins:[glsl],
 entryPoints:['src/app.js'],bundle:true,write:false,minify:true,
 define:{__TEST__:'false'},target:'es2020',legalComments:'inline',
 banner:{js:'/*! Three.js. See three-LICENSE.txt for the MIT license. */'}
})
const approach=await build({
 entryPoints:['src/approach.js'],bundle:true,write:false,minify:true,
 target:'es2020',globalName:'Approach',legalComments:'none'
})
const mesh=await read('assets/court.mesh.gz')
const data=await readCompact(mesh)
const bounds=geometryFromCompact(data,{BufferGeometry,BufferAttribute})
bounds.computeBoundingSphere()
const sphere=bounds.boundingSphere
const urls=new Map()
const table=await asset('rail.json',Buffer.from(JSON.stringify({config,restBits,labels})))
const worker=await build({
 define:{__COURT_BOUND__:JSON.stringify([...sphere.center.toArray(),sphere.radius]),__RAIL_TABLE__:JSON.stringify(urls.get(table))},
 entryPoints:['src/engine.js'],bundle:true,write:false,minify:true,
 target:'es2020',globalName:'CourtyardEngine',legalComments:'inline',
 banner:{js:'/*! Three.js. See three-LICENSE.txt for the MIT license. */'}
})
async function asset(name,data){
 const bytes=data??await read('assets/'+name)
 if(!bytes.length)throw new Error('Missing data in '+name)
 if(name.endsWith('webp')&&bytes.subarray(8,12).toString()!=='WEBP')throw new Error('Bad lighting map '+name)
 const id=createHash('sha256').update(bytes).digest('hex').slice(0,12)
 await output('assets/'+name,bytes)
 const path='./assets/'+name
 urls.set(path,path+'?v='+id)
 return path
}

let page=await read('src/index.html','utf8')
if(config.n*3!==data.indices.length||config.nv*3!==data.positions.length||
   config.sha!==createHash('sha256').update(mesh).digest('hex'))throw Error('Unmatched courtyard geometry')
const approachCode=approach.outputFiles[0].text.replaceAll('</script>','<\\/script>')
page=page.replace('<script id="route"',()=>'<script id="approach" type="text/plain">'+approachCode+'</script>\n<script id="route"')
const bytesPair=ending=>Promise.all(['w','n'].map(k=>read('assets/'+k+ending)))
const fixed=await fixedBuild(data,config,restBits,await bytesPair('.visibility.gz'),await bytesPair('.desk.gz'))
const subset=await Promise.all([
 asset('court.fixed.gz',fixed.mesh),
 ...fixed.precision.map((m,i)=>asset('wn'[i]+'.near.gz',m)),
 ...fixed.desk.map((m,i)=>asset('wn'[i]+'.screen.gz',m))
])
page=page.replace('id="geometry"',`id="geometry" data-fixed='${JSON.stringify(subset)}'`)
const points=data.positions.length/3,indices=data.indices.length,parts=data.parts
if(!points||!indices||!parts||indices%3)throw new Error('Geometry failed validation')
const rail=['0','0_22','0_62','1','1_45','2_9','5','8','12','17','23','32','45','65','97','146','224','340']
const pass=prefix=>Promise.all(rail.map(n=>asset(prefix+n+'.webp')))
const pathMaps=await Promise.all(['w','n'].map(prefix=>Promise.all(['.dolly.webp','.proxy.gz','.rest.webp','.visibility.gz'].map(suffix=>asset(prefix+suffix)))))
const desk=await Promise.all(['w','n'].map(k=>Promise.all([...Array.from({length:8},(_,i)=>asset(k+'.desk'+(i+1)+'.webp')),asset(k+'.desk.gz')])))
page=page.replace('>MONITOR<','>'+JSON.stringify(desk)+'<')
const maps=await Promise.all([pass('w'),pass('n'),Promise.all([asset('ripples.webp'),asset('pane.webp')])])
await Promise.all([
 ...['sky.webp','city.webp','thatch.webp','icon.svg','urbanist.woff2','three-LICENSE.txt'].map(name=>asset(name)),
 asset('engine.js',worker.outputFiles[0].contents),asset('court.mesh.gz',mesh),asset('courtyard.js',assembly.outputFiles[0].contents)
])
page=page.replace('>ROUTE<','>'+JSON.stringify(pathMaps)+'<')
const hints=pathMaps.map(([sheet,depth,rest],i)=>[sheet,depth,rest].map(uri=>{
 const attr='as="fetch" crossorigin fetchpriority="high"'
 const media=i?'(max-aspect-ratio: 12399/10000)':'(min-aspect-ratio: 31/25)'
 return '<link rel="preload" '+attr+' href="'+uri+'" media="'+media+'">'
}).join('\n    ')).join('\n    ')
page=page.replace('</head>',hints+'\n  </head>')
page=page.replace('/* COURTYARD */',(await read('src/site.css','utf8'))+stillProfileCSS()).replace('>LIGHTS<','>'+JSON.stringify(maps)+'<')
for(const [path,url] of urls)page=page.replaceAll(path,url)
await output('index.html',page)
await output('CNAME','kaeladair.com\n')
console.log('Built / with '+parts+' mesh parts and '+(indices/3)+' triangles.')
