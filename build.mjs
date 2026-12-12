import {build} from 'esbuild'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {readCompact} from './src/compact.js'

const project=new URL('./',import.meta.url)
const read=(path,encoding)=>readFile(new URL(path,project),encoding)
const output=(path,contents)=>writeFile(new URL('public/'+path,project),contents)
await mkdir(new URL('public/assets/',project),{recursive:true})

const assembly=await build({
 entryPoints:['src/app.js'],bundle:true,write:false,minify:true,
 define:{__TEST__:'false'},target:'es2020',legalComments:'inline',
 banner:{js:'/*! Three.js. See three-LICENSE.txt for the MIT license. */'}
})
const worker=await build({
 entryPoints:['src/engine.js'],bundle:true,write:false,minify:true,
 target:'es2020',globalName:'CourtyardEngine',legalComments:'inline',
 banner:{js:'/*! Three.js. See three-LICENSE.txt for the MIT license. */'}
})
const urls=new Map()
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
const mesh=await read('assets/court.mesh.gz')
const data=await readCompact(mesh)
const points=data.positions.length/3,indices=data.indices.length,parts=data.parts
if(!points||!indices||!parts||indices%3)throw new Error('Geometry failed validation')
const rail=['0','0_22','0_62','1','1_45','2_9','5','8','12','17','23','32','45','65','97','146','224','340']
const pass=prefix=>Promise.all(rail.map(n=>asset(prefix+n+'.webp')))
const pathMaps=await Promise.all(['w','n'].map(prefix=>Promise.all(['.dolly.webp','.parallax.gz','.rest.webp','.visibility.gz'].map(suffix=>asset(prefix+suffix)))))
const desk=await Promise.all(['w','n'].map(k=>Promise.all([...Array.from({length:8},(_,i)=>asset(k+'.desk'+(i+1)+'.webp')),asset(k+'.desk.gz')])))
page=page.replace('>MONITOR<','>'+JSON.stringify(desk)+'<')
const maps=await Promise.all([pass('w'),pass('n'),Promise.all([asset('ripples.webp'),asset('pane.webp')])])
await Promise.all([
 ...['sky.webp','city.webp','thatch.webp','icon.svg','urbanist.woff2','three-LICENSE.txt'].map(name=>asset(name)),
 asset('engine.js',worker.outputFiles[0].contents),asset('court.mesh.gz',mesh),asset('courtyard.js',assembly.outputFiles[0].contents)
])
page=page.replace('>ROUTE<','>'+JSON.stringify(pathMaps)+'<')
const hints=pathMaps.map(([sheet,depth,rest],i)=>[sheet,depth,rest].map(uri=>{
 const attr=uri===depth?'as="fetch" crossorigin':'as="image"'
 const media=i?'(max-aspect-ratio: 12399/10000)':'(min-aspect-ratio: 31/25)'
 return '<link rel="preload" '+attr+' href="'+uri+'" media="'+media+'">'
}).join('\n    ')).join('\n    ')
page=page.replace('</head>',hints+'\n  </head>')
page=page.replace('/* COURTYARD */',await read('src/site.css','utf8')).replace('>LIGHTS<','>'+JSON.stringify(maps)+'<')
for(const [path,url] of urls)page=page.replaceAll(path,url)
await output('index.html',page)
await output('CNAME','kaeladair.com\n')
console.log('Built / with '+parts+' mesh parts and '+(indices/3)+' triangles.')
