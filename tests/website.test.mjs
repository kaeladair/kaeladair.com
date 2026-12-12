import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {PerspectiveCamera,Vector3} from 'three'
import {readGeometry} from '../src/geometry.js'
import {distances,frameFit,frameCamera} from '../src/flight.js'

const page=await readFile('public/index.html','utf8')
test('single screen and keyboard-accessible navigation',async()=>{
 assert.equal((page.match(/<h1>Kael Adair<\/h1>/g)||[]).length,1)
 assert.match(page,/aria-label="About" aria-controls="room" aria-expanded="false"/)
 assert.match(page,/aria-label="Home"/)
 assert.match(page,/html,body\{height:100%;overflow:hidden/)
 assert.doesNotMatch(page,/mailto:|localhost|127\.0\.0\.1|\/Users\/|file:\/\/|>LIGHTS<|base64,/)
 assert.equal((await readFile('public/CNAME','utf8')).trim(),'kaeladair.com')
})
test('all site assets are local and cache keys match the bytes',async()=>{
 const urls=new Set(Array.from(page.matchAll(/\.\/assets\/[\w.-]+\?v=[0-9a-f]{12}/g),m=>m[0]))
 assert.ok(urls.size>=41)
 for(const url of urls){
  const [path,key]=url.split('?v=')
  const data=await readFile('public/'+path)
  assert.equal(createHash('sha256').update(data).digest('hex').slice(0,12),key,path)
 }
})
test('landscape and portrait have a light map for every stop',()=>{
 const lights=JSON.parse(page.match(/id="lights" type="application\/json">([^<]+)</)[1])
 assert.deepEqual(lights.map(list=>list.length),[distances.length,distances.length,2])
 for(const i of [0,1])for(const [n,d] of distances.entries()){
  assert.ok(lights[i][n].startsWith('./assets/'+'wn'[i]+String(d).replace('.','_')+'.webp?'))
 }
})
test('renderable camera poses on phone, tablet, desktop and wide monitors',()=>{
 const camera=new PerspectiveCamera()
 for(const [w,h] of [[375,812],[430,932],[768,1024],[1440,900],[3440,1440]]){
  const {phone,film,a}=frameFit(w,h)
  for(const distance of [...distances,1200,2410]){
   frameCamera(camera,distance,phone,a,film)
   const target=new Vector3(1,1,1).project(camera)
   assert.ok(Math.abs(target.x)<1&&Math.abs(target.y)<1&&target.z>-1&&target.z<1)
  }
 }
})
test('geometry works with both gzip and pre-expanded server responses',async()=>{
 const mesh=await readFile('public/assets/court.mesh.gz')
 const original=await readGeometry(mesh)
 assert.ok(original.userData.parts>1000)
 const count=original.attributes.position.count
 assert.ok(count>100000)
 assert.equal(original.attributes.normal.count,count)
 for(const index of original.index.array)if(index>=count)assert.fail('Invalid triangle')
 const {gunzipSync}=await import('node:zlib')
 const preExpanded=await readGeometry(gunzipSync(mesh))
 assert.equal(preExpanded.index.count,original.index.count)
})

import {Matrix4,Vector4} from 'three'
import {groundProjection,entranceCamera,unprojectLamp} from '../src/landmarks.js'
import {framing,groundLens,rays,depthLens} from '../src/path.js'
import {door,entry,findFrame} from '../src/rail.js'
test('the selected light stays on one continuous path through the zoom',()=>{
 for(const [w,h] of [[375,812],[390,844],[430,932],[768,1024],[1024,768],[1440,900],[3440,1440]]){
  const {phone}=frameFit(w,h)
  const mark={x:w*.5+(975.5/2172-.5)*Math.max(w*1.01,h*1.39),y:h*.528}
  const eye=entranceCamera(w,h),ground=phone?1.59:1.145
  const center=unprojectLamp(eye,.5,.5,ground)
  const off=unprojectLamp(eye,.535,.49,ground)
  let last=mark.x
  for(let i=0;i<=1000;i++){
   const t=i/1000
   const {city,d}=findFrame(t,phone)
   const drift=framing(mark,w,h,t)
   const view=groundLens(w,h,d,drift)
   const coord=center.clone().project(view),x=(coord.x+1)*w*.5
   assert.ok(Math.abs((.5+drift.x)*w-x)<.0001,'screen alignment')
   assert.ok(x>=last-1e-5&&x-last<=w*.00091,'step bounded and monotone')
   last=x
   if(city||d>560){
    const point=off.clone().project(view)
    const hom=groundProjection(new Matrix4(),eye,view,ground)
    const p=new Vector4(point.x,point.y,0,1).applyMatrix4(hom)
    assert.ok(Math.abs((.5+.5*p.x/p.w-.535)*w)<1e-4)
    assert.ok(Math.abs((.5+.5*p.y/p.w-.49)*h)<1e-4)
   }
  }
 }
})
test('the compact and detailed cameras have the same optical coordinates',()=>{
 for(const phone of [false,true]) for(let i=0;i<distances.length;i++){
  const lens=depthLens(i,phone)
  for(const [x,y] of [[.13,.27],[-.5,-.24],[0,0],[1,-1]]){
   const d=distances[i]+3.8
   const p=new Vector3(x*d,y*d,d).applyMatrix4(rays(lens)).project(lens)
   assert.ok(Math.abs(p.x-x)<1e-6&&Math.abs(p.y-y)<1e-6)
  }
 }
})

import {measureKey,travelLens,reproject} from '../src/camera.js'
import {viewMatrix} from '../src/flight.js'
test('startup lens agrees with Three.js on both curves',()=>{
 for(const [w,h] of [[320,568],[390,844],[768,1024],[1280,720],[2560,1600],[3440,1440]]){
  const {phone}=frameFit(w,h)
  for(let i=0;i<distances.length;i++){
   const key=measureKey(i,phone),keyFrame=rays(depthLens(i,phone))
   for(let j=0;j<16;j++)assert.ok(Math.abs(key[j]-keyFrame.elements[j])<1e-9)
   for(const d of [0,distances[i],distances[i]*1.01+.01,450,612,850,1150,2410]){
    const drift={x:-.082,y:.013}
    const scene=groundLens(w,h,d,drift),travel=travelLens(w,h,d,drift)
    const projected=viewMatrix(scene).multiply(keyFrame).elements
    const compact=reproject(travel,key,new Float64Array(16))
    for(let j=0;j<16;j++)assert.ok(Math.abs(compact[j]-projected[j])<1e-8)
   }
  }
 }
})
test('both startup routes use the solid proxy and stay within the download budgets',async()=>{
 const route=JSON.parse(page.match(/id="route" type="application\/json">([^<]+)</)[1])
 assert.equal(route.length,2)
 assert.ok(!page.includes('>ROUTE<'))
 const excess=[]
 for(const [i,urls] of route.entries()){
  const prefix='./assets/'+'wn'[i]
  const paths=urls.map(url=>url.split('?')[0])
  assert.deepEqual(paths,['.dolly.webp','.proxy.gz','.rest.webp','.visibility.gz'].map(end=>prefix+end))
  // The first three files are preloaded. The full visibility mask is fetched later.
  const files=await Promise.all(paths.slice(0,3).map(path=>readFile('public/'+path)))
  const bytes=files.reduce((n,file)=>n+file.length,0),limit=i?460000:825000
  if(bytes>=limit)excess.push((i?'portrait':'landscape')+' '+bytes+' B must be below '+limit+' B')
 }
 const bundle=await readFile('public/assets/courtyard.js')
 if(bundle.length>=48000)excess.push('courtyard.js '+bundle.length+' B must be below 48000 B')
 assert.equal(excess.length,0,excess.join(', '))
})
