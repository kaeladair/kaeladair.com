import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {runInNewContext} from 'node:vm'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {build} from 'esbuild'
import {BufferAttribute,BufferGeometry,PerspectiveCamera,RepeatWrapping,Vector3} from 'three'
import {turn,cabinet} from '../src/gaze.js'
import {stationary} from '../src/head.js'
import {monitorCamera,monitorKeys,monitorView,glass} from '../src/monitorCamera.js'
import {setMonitorCamera} from '../src/monitor.js'
import {lookMesh} from '../src/look_masks.js'
import {readCompact,geometryFromCompact} from '../src/compact.js'

const sizes=[[320,932],[375,667],[390,844],[430,932],[768,1024],[1239,1000],[1240,1000],
             [1024,768],[1440,900],[1920,1080],[2520,1080],[3440,1440]]
const v=a=>new Vector3(...a)
const near=(a,b,label)=>assert.ok(Math.abs(a-b)<1e-9,label+' ('+a+' vs '+b+')')
const read=name=>readFile(new URL('../public/'+name,import.meta.url))

test('a turn changes the gaze without translating the eye or rolling the horizon',()=>{
 for(const [w,h] of sizes)for(const t of monitorKeys){
  const lens=monitorView(t,w/h<1.24,w/h)
  for(const [x,y] of [[0,0],[.047,.019],[-.8,-.26],[Math.PI,0],[-3.12,1.375],[2.2,-1.375],[.9,2],[-.9,-2]]){
   const pose=turn(lens,x,y)
   const f=v(pose.forward),r=v(pose.right),u=v(pose.up)
   assert.deepEqual(pose.origin,lens.origin)
   assert.deepEqual(pose.eye,lens.eye)
   for(const key of ['film','ratio','fx','fy','sx'])near(pose[key],lens[key],key)
   for(const a of [r,u,f])near(a.lengthSq(),1,'unit axis')
   near(f.dot(r),0,'forward/right')
   near(f.dot(u),0,'forward/up')
   near(u.dot(r),0,'up/right')
   near(r.clone().cross(u).dot(f),-1,'camera handedness')
   near(r.z,0,'level horizon')
   assert.ok(u.z>0,'pitch must stop short of the poles')
   const yaw=Math.atan2(lens.forward[0],lens.forward[1])+x
   near(Math.cos(Math.atan2(f.x,f.y)-yaw),1,'signed yaw')
   if(Math.abs(y)<1)near(Math.asin(f.z),Math.asin(lens.forward[2])+y,'signed pitch')
   if(!x&&!y)near(pose.sy,lens.sy,'centered sensor shift')
   if(Math.abs(x)>1)near(pose.sy,0,'unshifted lens while looking around')
  }
 }
})

test('the computer hit target follows the projected glass at both stops and along the rail',()=>{
 const cam=new PerspectiveCamera()
 const end=monitorView(1,false,1.8)
 // Visible points from the curved screen in desk.py, in world coordinates.
 const points=[v(glass)]
 for(const a of [-1,1])for(const b of [-1,1]){
  points.push(v(glass).addScaledVector(v(end.right),.1375*a*(1-.039))
    .addScaledVector(v(end.up),.103*b*(1-.035)).addScaledVector(v(end.forward),.014))
 }
 for(const [w,h] of sizes)for(const t of monitorKeys){
  const ratio=w/h,phone=ratio<1.24
  const lens=monitorCamera(t,phone,ratio)
  assert.equal(cabinet(turn(lens,Math.PI,0),glass,w,h),null,'behind the viewer')
  for(const [x,y] of [[0,0],[.12,-.035],[-.11,.04],[.31,.18],[-.55,-.12],[1.13,.2]]){
   const box=cabinet(turn(lens,x,y),glass,w,h)
   setMonitorCamera(cam,turn(monitorView(t,phone,ratio),x,y))
   if(box){
    const [cx,cy,bw,bh]=box
    assert.ok(box.every(Number.isFinite)&&bw>0&&bh>0)
    assert.ok(cx+bw/2>=0&&cy+bh/2>=0&&cx-bw/2<=w&&cy-bh/2<=h)
    if(!x&&!y&&t===1)assert.ok(bw<w*1.3&&bh<h*1.1,'cabinet hit area must stay local')
   }
   for(const p of points){
    const q=p.clone().project(cam)
    if(x||y){
     if(Math.max(Math.abs(q.x),Math.abs(q.y),Math.abs(q.z))>1)continue
    }else assert.ok(Math.max(Math.abs(q.x),Math.abs(q.y),Math.abs(q.z))<1)
    assert.ok(box,'visible screen needs a hit target')
    const [cx,cy,bw,bh]=box
    assert.ok(Math.abs((1+q.x)*w/2-cx)<=bw/2&&Math.abs((1-q.y)*h/2-cy)<=bh/2,
              'missed glass on '+w+'×'+h+' at '+[t,x,y])
   }
  }
 }
})

// Execute the actual input controller in an isolated realm with a manually
// advanced event clock. No timers or real browser events enter these tests.
async function controlsSource(){
 const entry=fileURLToPath(new URL('../src/turns.js',import.meta.url))
 const js=await build({entryPoints:[entry],write:false,bundle:true,format:'cjs',platform:'node'})
 return js.outputFiles[0].text
}
function controls(source,w,h,desk,reduced){
 let time=1000,sequence=0
 const frame=new Map(),listeners=new Map(),local=new Map()
 const room={dataset:{},setPointerCapture(){},addEventListener:(type,fn)=>local.set(type,fn)}
 const computer={style:{},setAttribute(){}}
 const module={exports:{}}
 runInNewContext(source,{
  module,innerWidth:w,innerHeight:h,document:{hidden:false},
  performance:{now:()=>time},addEventListener:(type,fn)=>listeners.set(type,fn),
  requestAnimationFrame(fn){frame.set(++sequence,fn);return sequence},
  cancelAnimationFrame(id){frame.delete(id)},
 })
 const controller=module.exports.lookControls({
  room,computer,canTurn:()=>true,focused:()=>desk,reduced:()=>reduced,
  render(){},pause(){},resume(){},
 })
 function advance(){
  time+=16
  const callbacks=[...frame.values()]
  frame.clear()
  for(const fn of callbacks)fn(time)
 }
 function settle(){
  for(let i=0;i<200&&frame.size;i++)advance()
  assert.equal(frame.size,0,'animation must settle')
  assert.ok(!controller.active())
 }
 function event(type,x=0,y=0,key=''){
  const e={type,clientX:x,clientY:y,key,pointerType:'touch',button:0,pointerId:4,
           isPrimary:true,target:{closest:()=>null},preventDefault(){},stopPropagation(){}}
  const fn=local.get(type)??listeners.get(type)
  fn(e)
 }
 return {controller,advance,settle,event,computer,room}
}

test('drag, keyboard, interruption and recenter work at both camera stops with or without motion',async()=>{
 const source=await controlsSource()
 for(const [w,h] of sizes)for(const desk of [false,true])for(const reduced of [false,true]){
  const {controller:c,advance,settle,event,computer,room}=controls(source,w,h,desk,reduced)
  c.place()
  assert.equal(c.pose(),null)
  assert.equal(computer.hidden,desk)
  event('pointerdown',120,120)
  event('pointermove',122,121)
  assert.ok(!c.active(),'small touch jitter is a tap')
  event('pointermove',120-w*.11,120+w*.038)
  settle()
  const film=monitorCamera(+desk,w/h<1.24,w/h).film
  const [yaw,pitch]=c.pose()
  assert.ok(Math.abs(yaw-.11*film)<.0002&&Math.abs(pitch-.038*film)<.0002,'drag in lens units')
  event('pointerup')
  settle()
  assert.equal(room.dataset.drag,undefined)
  let completed=0
  c.center(()=>completed++)
  if(reduced)assert.equal(completed,1)
  else{
   advance()
   assert.ok(c.pose()[0]>0&&c.pose()[0]<yaw,'pan must ease back toward the original yaw')
   assert.equal(completed,0)
  }
  settle()
  assert.equal(completed,1)
  assert.equal(c.pose(),null)
  assert.equal(computer.hidden,desk)
  event('keydown',0,0,'ArrowLeft')
  for(let i=0;i<6;i++)advance()
  event('keyup',0,0,'ArrowLeft')
  settle()
  assert.ok(c.pose()[0]<0)
  event('keydown',0,0,'Home')
  settle()
  assert.equal(c.pose(),null)
  event('pointerdown')
  event('pointermove',0,10*w)
  settle()
  assert.ok(c.pose()[1]>1&&c.pose()[1]<Math.PI/2,'vertical drag stops below the pole')
  event('blur')
  assert.equal(room.dataset.drag,undefined)
  c.center()
  settle()
  assert.equal(c.pose(),null)
 }
})

function webp(bytes){
 assert.equal(bytes.toString('ascii',0,4),'RIFF')
 assert.equal(bytes.readUInt32LE(4)+8,bytes.length)
 assert.equal(bytes.toString('ascii',8,12),'WEBP')
 switch(bytes.toString('ascii',12,16)){
  case 'VP8X':return [1+bytes.readUIntLE(24,3),1+bytes.readUIntLE(27,3)]
  case 'VP8 ':return [bytes.readUInt16LE(26)&16383,bytes.readUInt16LE(28)&16383]
  case 'VP8L':{
   const size=bytes.readUInt32LE(21)
   return [1+(size&16383),1+((size>>>14)&16383)]
  }
  default:assert.fail('unrecognized WebP frame')
 }
}

test('the three stations have distinct, versioned spherical lighting and visibility data',async()=>{
 const page=(await read('index.html')).toString('utf8')
 const match=page.match(/<script\b[^>]*\bid="looks"[^>]*>([^<]+)<\/script>/)
 assert.ok(match,'missing free-look manifest')
 assert.match(match[0],/type="application\/json"/)
 const manifest=JSON.parse(match[1])
 assert.equal(manifest.length,3)
 const digests=new Set()
 for(const [id,urls] of manifest.entries()){
  assert.equal(urls.length,3)
  let full
  for(const [index,suffix] of ['.look.webp','.mobile.webp','.look.gz'].entries()){
   const name='wnd'[id]+suffix
   const bytes=await read('assets/'+name)
   const digest=createHash('sha256').update(bytes).digest('hex')
   assert.equal(urls[index],'./assets/'+name+'?v='+digest.slice(0,12))
   digests.add(digest)
   if(index===2)continue
   const [w,h]=webp(bytes)
   assert.ok(w===2*h&&h>0,'equirectangular lighting for '+name)
   if(index===0)full=w
   else assert.ok(w<full,'mobile map must be smaller')
  }
 }
 assert.equal(digests.size,9)
})

// Independently reject an omitted triangle only if all its vertices lie
// beyond the same side plane. This catches a stale yaw or a wrong eye.
function checkGroups(shape,pose){
 const {forward:f,right:r,up:u,origin:o,fx,fy,sy}=pose
 const p=shape.attributes.position.array,ids=shape.index.array
 const flags=new Uint8Array(p.length/3)
 for(let i=0;i<flags.length;i++){
  const x=p[3*i]-o[0],y=p[3*i+1]-o[1],z=p[3*i+2]-o[2]
  const d=x*f[0]+y*f[1]+z*f[2]
  const a=fx*(x*r[0]+y*r[1]+z*r[2]),b=fy*(x*u[0]+y*u[1]+z*u[2])-sy*d
  flags[i]=(a< -d?1:0)|(a>d?2:0)|(b< -d?4:0)|(b>d?8:0)
 }
 assert.ok(shape.groups.length>0)
 let end=0
 for(const {start,count} of [...shape.groups,{start:ids.length,count:0}]){
  assert.ok(start>=end&&count>=0&&start+count<=ids.length&&start%3===0&&count%3===0)
  for(let j=end;j<start;j+=3)
   if(!(flags[ids[j]]&flags[ids[j+1]]&flags[ids[j+2]]))assert.fail('visible triangle omitted at '+j/3)
  end=start+count
 }
}

test('each compressed mask belongs to its camera, retains the CRT and culls only offscreen groups',async()=>{
 const scene=await readCompact(await read('assets/court.mesh.gz'))
 const source=geometryFromCompact(scene,{BufferAttribute,BufferGeometry})
 const {positions,indices,kind}=scene
 const camera=new PerspectiveCamera()
 const uniforms={lookMap:{value:null},look:{value:0}}
 const head=stationary({initTexture(){}},source)
 const screenCount=ids=>{
  let n=0
  for(let j=0;j<ids.length;j+=3)if(kind[ids[j]]===3)n++
  return n
 }
 const total=screenCount(indices)
 assert.ok(total>0)
 for(const [id,station] of [...'wnd'].entries()){
  const desk=id===2
  const packed=await read('assets/'+station+'.look.gz'),raw=gunzipSync(packed)
  const decode=(bits,eye=id)=>lookMesh(positions,indices,kind,eye,bits)
  const mask=await decode(packed)
  const plain=await decode(raw)
  assert.ok(Buffer.from(plain.indices.buffer).equals(Buffer.from(mask.indices.buffer)),'pre-expanded mask differs')
  await assert.rejects(decode(raw,(id+1)%3))
  await assert.rejects(decode(raw.subarray(0,raw.length-1)))
  const stale=Buffer.from(raw)
  stale[20]^=1
  await assert.rejects(decode(stale))
  assert.equal(screenCount(mask.indices),total)
  for(const i of mask.indices)if(i>=kind.length||kind[i]===17)assert.fail('invalid look vertex '+i)
  assert.equal(head.prepareLook(id,mask,null),false)
  const [width,height]=webp(await read('assets/'+station+'.mobile.webp'))
  const lighting={width,height}
  assert.equal(head.prepareLook(id,null,lighting),true)
  for(const ratio of (desk?[390/844,16/9]:[id?390/844:16/9])){
   const original=monitorView(+desk,ratio<1.24,ratio)
   for(let j=0;j<3;j++)near(raw.readDoubleLE(24+j*8),original.origin[j],'mask eye '+station)
   for(const angles of [[.056,-.017],[Math.PI,0],[-2.7,.95],[1.17,-1.375]]){
    const pose=turn(original,...angles)
    const shape=head.view(camera,uniforms,ratio,ratio<1.24,desk,angles)
    assert.ok(shape&&shape.attributes.position===source.attributes.position)
    assert.equal(uniforms.lookMap.value.image,lighting)
    assert.equal(uniforms.lookMap.value.wrapS,RepeatWrapping)
    assert.ok(uniforms.look.value>0)
    near(camera.position.distanceTo(v(pose.origin)),0,'stationary eye')
    near(camera.getWorldDirection(new Vector3()).dot(v(pose.forward)),1,'renderer direction')
    near(camera.projectionMatrix.elements[9],pose.sy,'sensor shift')
    checkGroups(shape,pose)
   }
  }
  head.release(id)
 }
})
