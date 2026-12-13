import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {BufferAttribute,BufferGeometry} from 'three'
import {rapidMesh} from '../src/rapid.js'
import {geometryFromCompact} from '../src/compact.js'
import {railVisibility} from '../src/railVisibility.js'
import {monitorView,displayView} from '../src/monitorCamera.js'
import {rayBasis,reproject,travelLens} from '../src/camera.js'

const page=await readFile('public/index.html','utf8')
const manifest=JSON.parse(page.match(/data-mobile='([^']+)'/)[1])
const file=path=>readFile('public/'+path.split('?')[0])
const entries=await Promise.all(manifest.map(file))
const length=items=>items.reduce((n,item)=>n+item.byteLength,0)
const names=manifest.map(x=>x.split('?')[0].split('/').pop())

test('the phone gets a preloaded version of each layer and one compact 3D set',async()=>{
 const layers=Array.from(page.matchAll(/<picture><source media="([^"]+)" srcset="([^"]+)"><img id="(\w+)"/g))
 assert.equal(layers.length,3)
 const art=[]
 for(const [,media,url,layer] of layers){
  assert.match(media,/max-aspect-ratio: 3\/4/)
  assert.ok(url.startsWith('./assets/'+layer+'.mobile.webp?v='))
  assert.ok(page.includes('as="image" media="'+media+'" href="'+url+'"'))
  art.push(await file(url))
 }
 assert.ok(length(art)<220000,'home artwork')
 assert.deepEqual(names,['w.room.webp','n.room.webp','w.approach.bin','n.approach.bin',
  'w.display.webp','n.display.webp','ripples.small.webp','pane.small.webp','rapid.gz'])
 for(const lens of [0,1]){
  const files=[entries[lens],entries[lens+2],entries[lens+4],...entries.slice(6)]
  assert.ok(length(files)<(lens?800000:890000),'complete mobile indoor transfer')
  const packet=files[1]
  let offset=28
  for(let i=0;i<7;i++){
   const size=packet.readUInt32LE(i*4)
   assert.equal(packet.toString('ascii',offset,offset+4),'RIFF')
   assert.equal(packet.readUInt32LE(offset+4)+8,size)
   assert.equal(packet.toString('ascii',offset+8,offset+12),'WEBP')
   offset+=size
  }
  assert.equal(offset,packet.length)
 }
})

test('both mobile lenses keep their pool, palms, foreground and all curved monitor faces',async()=>{
 const encoded=entries.at(-1)
 const mesh=await rapidMesh(encoded)
 assert.deepEqual(mesh,await rapidMesh(gunzipSync(encoded)))
 const broken=gunzipSync(encoded).subarray(0,-1)
 await assert.rejects(rapidMesh(broken))
 const geometry=geometryFromCompact(mesh,{BufferAttribute,BufferGeometry})
 const rail=await railVisibility(geometry,true)
 const count=(indices,kind)=>{
  let n=0
  for(let k=0;k<indices.length;k+=3)if(mesh.kind[indices[k]]===kind)n++
  return n
 }
 for(const phone of [false,true]){
  const idx=rail.rest(phone).index.array
  assert.ok(count(idx,1)>0&&count(idx,2)>0&&count(idx,3)>0)
  assert.equal(idx.length,mesh.fixed[+phone].size*3)
  assert.equal(count(idx,17),0)
 }
 assert.ok(rail.mirror().index.count>0)
 for(const [start,n] of mesh.ranges){
  assert.equal(start+n,mesh.indices.length)
  assert.equal(count(mesh.indices.subarray(start,start+n),3),2016)
 }
})

test('the mobile camera continues from the same rays and stays inside the final lighting map',()=>{
 const world=new Float64Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])
 for(const [w,h] of [[300,960],[320,932],[390,844],[430,932],[768,1024],[844,390],[1280,720]]){
  const ratio=w/h,phone=ratio<1.24
  const patio=travelLens(w,h,0)
  const initial=displayView(0,phone,ratio)
  rayBasis(initial).forEach((v,i)=>assert.ok(Math.abs(v-patio.rays[i])<1e-9))
  const last=monitorView(1,phone,phone?.57:1.8,phone?1.48:1.42)
  const projection=reproject(last,rayBasis(displayView(1,phone,ratio)))
  for(const a of [-1,1])for(const b of [-1,1]){
   // Project corner rays as directions. Both cameras share the glass centre.
   const clip=i=>projection[i]*a+projection[4+i]*b+projection[8+i]
   for(const axis of [0,1])assert.ok(Math.abs(clip(axis)/clip(3))<=1.0001,w+'×'+h+' outside the projector')
  }
  const front=reproject(initial,world)
  assert.ok(front.every(Number.isFinite))
 }
})
