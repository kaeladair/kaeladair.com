import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {readGeometry} from '../src/geometry.js'
import {railVisibility} from '../src/railVisibility.js'
import {config} from '../src/railData.js'
import {monitorMesh} from '../src/monitor_masks.js'
import {precisionMesh} from '../src/precision_masks.js'
import {screenSize} from '../src/rail.js'

const file=name=>readFile('public/assets/'+name)
const page=await readFile('public/index.html','utf8')
const original=await file('court.mesh.gz')
const compressed=await file('court.fixed.gz')
const geo=await readGeometry(original),trimmed=await readGeometry(compressed)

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
test('the near approach and CRT have identical geometry and occlusion ranges on the smaller mesh',async()=>{
 const data=g=>[g.attributes.position.array,g.index.array]
 const crt=g=>[...data(g),g.attributes.kind.array,g.attributes.normal.array]
 for(const [phone,k] of [[false,'w'],[true,'n']]){
  const a=await precisionMesh(...data(geo),phone,await file(k+'.visibility.gz'))
  const b=await precisionMesh(...data(trimmed),phone,await file(k+'.near.gz'))
  assert.deepEqual(a,b)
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
