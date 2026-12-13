import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {readGeometry} from '../src/geometry.js'
import {railVisibility} from '../src/railVisibility.js'
import {config} from '../src/railData.js'
import {monitorMesh} from '../src/monitor_masks.js'
import {precisionMesh} from '../src/precision_masks.js'
import {screenSize,openingPace,findFrame,travelPhase} from '../src/rail.js'
import {assemble} from '../src/approach.js'
import {runInNewContext} from 'node:vm'

const file=name=>readFile('public/assets/'+name)
const page=await readFile('public/index.html','utf8')
test('slow assets preserve the complete route, with no catch-up or camera reversal',()=>{
 for(const ready of [0,450,1150,2500,6000])for(const step of [8,16,32,40]){
  let t=0,pace=1,frames=0
  while(t<1&&frames<2000){
   const dt=step,ms=frames++*dt,waiting=ms<ready
   const sky=ms>350
   pace=openingPace(t,dt,pace,waiting,sky)
   const next=Math.min(1,t+pace*dt/2020)
   assert.ok(next+1e-12>=t&&next-t<=dt/2020+1e-12)
   if(!ready)assert.equal(pace,1)
   if(waiting)for(const phone of [true,false]){
    const pose=findFrame(travelPhase(next),phone)
    assert.ok(sky?pose.d>2260:pose.zoom<2.18)
   }
   t=next
  }
  assert.equal(t,1)
  assert.ok(frames*step>=2020&&frames*step<ready+2220)
 }
})
test('the normal worker omits fallback tables and the deployment hashes are platform independent',async()=>{
 const [engine,table]=await Promise.all([file('engine.js'),file('rail.json')])
 const {createHash}=await import('node:crypto')
 const key=createHash('sha256').update(table).digest('hex').slice(0,12)
 assert.ok(engine.includes('rail.json?v='+key))
 assert.ok(!engine.includes(JSON.parse(table).labels.slice(-150)))
 for(const fileName of ['court.fixed.gz','n.near.gz','w.near.gz','n.screen.gz','w.screen.gz']){
  const payload=await file(fileName)
  assert.equal(payload[9],3)
 }
 assert.match(page,/data:image\/svg\+xml,/)
 assert.ok(!page.includes('>ROUTE<'))
})
const original=await file('court.mesh.gz')
const compressed=await file('court.fixed.gz')
const geo=await readGeometry(original),trimmed=await readGeometry(compressed)

test('the fallback renderer defers unpacking the room and masks when the user leaves',async t=>{
 const g=trimmed.attributes
 const p=g.position.array,i=trimmed.index.array
 const near=await file('n.near.gz'),desk=await file('n.screen.gz')
 const checks=[
  pause=>readGeometry(compressed,pause),
  pause=>precisionMesh(p,i,true,near,pause,g.kind.array),
  pause=>monitorMesh(p,i,g.kind.array,g.normal.array,true,desk,pause)
 ]
 // Advance past a frame slice on every clock check, even on fast CI.
 let ms=0
 t.mock.method(performance,'now',()=>ms+=5)
 for(const [index,run] of checks.entries()){
  const waiting=Promise.withResolvers(),resume=Promise.withResolvers()
  let calls=0,finished=false
  const result=run(()=>{calls++;waiting.resolve();return resume.promise})
    .then(value=>{finished=true;return value})
  await Promise.race([waiting.promise,result])
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls,1)
  assert.equal(finished,false)
  resume.resolve()
  const decoded=await result
  assert.equal(finished,true)
  assert.ok((decoded.index?.array??decoded.indices).length>0)
  if(index===2){
   assert.ok(calls>1)
   assert.deepEqual(decoded,await monitorMesh(p,i,g.kind.array,g.normal.array,true,desk))
  }else assert.equal(calls,1)
 }
})

test('fixed cameras have one compact mesh for both orientations and a separate complete fallback',async()=>{
 const list=JSON.parse(page.match(/data-fixed='([^']+)'/)[1])
 assert.deepEqual(list.map(x=>x.split('?')[0]),['court.fixed','w.near','n.near','w.screen','n.screen'].map(k=>'./assets/'+k+'.gz'))
 assert.match(page,/data-src="\.\/assets\/court\.mesh\.gz\?v=/)
 assert.ok(compressed.length<original.length*.84)
 assert.ok(trimmed.index.count<geo.index.count*.65)
 assert.ok(trimmed.attributes.position.count<geo.attributes.position.count*.75)
 const raw=gunzipSync(compressed)
 const duplicate=await readGeometry(raw)
 assert.deepEqual(trimmed.index.array,duplicate.index.array)
 assert.deepEqual(trimmed.userData,duplicate.userData)
 await assert.rejects(railVisibility(trimmed,false))
 for(const i of [4,16,20+3*Math.ceil(trimmed.index.count/24)]){
  const bad=Buffer.from(raw)
  bad.writeUInt32LE(0,i)
  await assert.rejects(readGeometry(bad))
 }
})

// Check every vertex in draw order, including the wind/material classification
// and quantized albedo. Index numbers may change when vertices are removed.
function samePass(a,b){
 const first=a.index.array,second=b.index.array
 assert.equal(first.length,second.length)
 assert.deepEqual(a.groups,b.groups)
 for(const key of ['position','normal','kind','surface']){
  const attr=a.attributes[key],buf=attr.array,k=attr.itemSize
  const other=b.attributes[key].array
  for(let i=0;i<first.length;i++){
   const x=k*first[i],y=k*second[i]
   for(let j=0;j<k;j++)if(buf[x+j]!==other[y+j])assert.fail(key+' changed at vertex '+i)
  }
 }
}
test('both settled frames and the mirror retain identical draw order and attributes',async()=>{
 const full=await railVisibility(geo,true),small=await railVisibility(trimmed,true)
 for(const phone of [false,true]){
  const current=small.rest(phone)
  assert.equal(current.index.count,config.rest[+phone]*3)
  samePass(full.rest(phone),current)
 }
 assert.equal(small.mirror().index.count,config.mirror*3)
 samePass(full.mirror(),small.mirror())
})
test('the mobile texture worker transfers complete strips, including the last partial row',async()=>{
 const code=page.match(/<script id="approach" type="text\/plain">([\s\S]+?)<\/script>/)[1]
 const width=1908,height=1355,strip=Math.floor(1048576/width)
 let closed=0,result
 const rows=[]
 const self={}
 const port={postMessage:(payload,buffers)=>{result=structuredClone(payload,{transfer:buffers})}}
 class Canvas {
  constructor(w,h){assert.equal(w,width);assert.equal(h,strip)}
  getContext(){
   return {
    drawImage(src,x,y,w,h){rows.push([y,h]);assert.equal(w,width)},
    getImageData(x,y,w,h){
     const a=new Uint8ClampedArray(w*h*4)
     a.fill(rows.length)
     return {data:a}
    }
   }
  }
 }
 const globals={self,OffscreenCanvas:Canvas,createImageBitmap:async()=>({width,height,close:()=>closed++})}
 runInNewContext(code,globals)
 const message={data:{blob:new Blob()},ports:[port]}
 await self.onmessage(message)
 assert.deepEqual(rows,[[0,strip],[strip,strip],[2*strip,height-2*strip]])
 assert.equal(result.rgba.length,width*height*4)
 for(let y=0;y<height;y++)assert.equal(result.rgba[y*width*4],1+Math.floor(y/strip))
 assert.equal(result.rgba.at(-1),3)
 globals.OffscreenCanvas=undefined
 await self.onmessage(message)
 assert.equal(result,null)
 assert.equal(closed,2)
})

// Use the actual inline worker with a pre-expanded response. Compare its
// transferable arrays with the module reading the compressed network bytes.
async function checkApproachWorker(phone,k){
 const packed=await file(k+'.proxy.gz'),raw=gunzipSync(packed)
 const code=page.match(/<script id="approach" type="text\/plain">([\s\S]+?)<\/script>/)[1]
 let result
 const self={postMessage:(mesh,transfer)=>{result=structuredClone(mesh,{transfer})}}
 runInNewContext(code,{self,performance,atob})
 await self.onmessage({data:{bytes:raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),phone}})
 const mesh=await assemble(packed,phone)
 assert.deepEqual(result,mesh)
 assert.equal(mesh.phone,phone)
 await assert.rejects(assemble(raw.subarray(0,15),phone))
 const vertices=raw.readUInt32LE(4),triangles=raw.readUInt32LE(8)
 assert.ok(vertices>10000&&triangles>10000)
 assert.equal(mesh.positions.length,mesh.kinds.length*3)
 assert.ok(mesh.positions.every(Number.isFinite))
 assert.equal(mesh.kinds.length-vertices,48657)
 assert.equal(mesh.indices.length/3-triangles,37700)
 for(let i=0;i<mesh.kinds.length;i++)if(mesh.kinds[i]!==(i<vertices?0:2))assert.fail('Incorrect palm material')
 for(let i=0;i<mesh.indices.length;i++){
  const v=mesh.indices[i]
  if(v>=mesh.kinds.length||(v<vertices)!==(i<3*triangles))assert.fail('Proxy index crosses the canopy boundary')
 }
 assert.deepEqual(mesh.ranges,Array(4).fill([0,mesh.indices.length]))
}

test('the proxy transfers its palms and the compact approach and CRT match the full geometry',async()=>{
 const data=g=>[g.attributes.position.array,g.index.array]
 const crt=g=>[...data(g),g.attributes.kind.array,g.attributes.normal.array]
 for(const [phone,k] of [[false,'w'],[true,'n']]){
  const precision=(g,bytes,lens=phone)=>precisionMesh(...data(g),lens,bytes,null,g.attributes.kind.array)
  const near=await file(k+'.near.gz')
  const a=await precision(geo,await file(k+'.visibility.gz'))
  const b=await precision(trimmed,near)
  assert.deepEqual(a,b)
  assert.deepEqual(b,await precision(trimmed,gunzipSync(near)))
  await assert.rejects(precision(trimmed,near,!phone))
  assert.equal(b.ranges.length,4)
  assert.equal(b.positions.length,3*b.kinds.length)
  assert.ok(b.kinds.includes(2))
  await checkApproachWorker(phone,k)
  const c=await monitorMesh(...crt(geo),phone,await file(k+'.desk.gz'))
  const d=await monitorMesh(...crt(trimmed),phone,await file(k+'.screen.gz'))
  assert.deepEqual(c,d)
 }
})
test('fixed camera, single-screen controls and identical approach and rest resolution',async()=>{
 const app=await readFile('src/app.js','utf8')
 const dolly=await readFile('src/dolly.js','utf8')
 const court=await readFile('src/courtyard.js','utf8')
 assert.doesNotMatch(app,/pointermove|touchmove|Arrow(Left|Right|Up|Down)|[Rr]ecenter|OrbitControls/)
 assert.match(page,/#room\{[^}]*touch-action:none/)
 assert.match(dolly,/\[w,h\]=screenSize\(next\)/)
 assert.match(court,/\[w,h\]=screenSize\(options\)/)
 for(const [width,height,dpr,lite] of [[390,844,3,true],[844,390,3,true],[1440,900,2,false],[2560,1440,2,false]]){
  const [w,h]=screenSize({width,height,dpr,lite})
  assert.ok(w>=width&&h>=height)
  assert.ok(Math.abs(w/h-width/height)<.002)
 }
})

test('the log zoom has one peak speed and the camera never reverses on either crop',()=>{
 for(const portrait of [false,true]){
  let previous=0,rate=0,slowing=false
  for(let i=1;i<=1024;i++){
   const t=travelPhase(i/1024)
   const zoom=Math.log(findFrame(t,portrait).zoom)
   const speed=zoom-previous
   assert.ok(speed>0)
   if(speed<rate-1e-10)slowing=true
   if(slowing)assert.ok(speed<=rate+1e-10)
   rate=speed
   previous=zoom
  }
  assert.ok(slowing)
 }
 assert.equal(travelPhase(0),0)
 assert.equal(travelPhase(1),1)
})
test('both lenses share the same blocks, lamps and uncluttered central courtyard',async()=>{
 const {parcels}=await import('../src/parcels.js')
 const generate=()=>{
  const iter=parcels()
  for(;;){const step=iter.next();if(step.done)return step.value}
 }
 const [roofs,lights]=generate()
 assert.deepEqual(generate(),[roofs,lights])
 for(const data of [roofs,lights]){
  assert.equal(data.length%8,0)
  assert.ok(data.every(Number.isFinite))
 }
 assert.ok(roofs.length>8000&&lights.length>8000)
 for(let i=0;i<roofs.length;i+=8){
  assert.ok(roofs[i+2]>0&&roofs[i+3]>0&&roofs[i+4]>0)
  assert.ok(Math.abs(roofs[i]+2)-roofs[i+2]/2>=34||Math.abs(roofs[i+1]-11)-roofs[i+3]/2>=40)
 }
 let near=0
 for(let i=0;i<lights.length;i+=8){
  if(Math.abs(lights[i+2]-7.48)>.001)continue
  near++
  assert.ok(Math.abs(Math.abs(lights[i+1]-11)-40+4.44)<.001||Math.abs(Math.abs(lights[i+1]-11)-40-4.44)<.001)
 }
 assert.ok(near>20)
})
