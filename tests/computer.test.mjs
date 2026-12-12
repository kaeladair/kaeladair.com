import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {glass,monitorKeys,monitorView} from '../src/monitorCamera.js'
import {monitorMesh} from '../src/monitor_masks.js'
import {profileText} from '../src/profile.js'
import {keyCamera,travelLens} from '../src/camera.js'
import {readCompact} from '../src/compact.js'
import {precisionMesh} from '../src/precision_masks.js'
import {assemble} from '../src/approach.js'
import {framing,findFrame} from '../src/rail.js'
import {Box3,Triangle,Vector3} from 'three'

const page=await readFile('public/index.html','utf8')
const asset=name=>readFile('public/assets/'+name)
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const diff=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const close=(a,b,limit,label)=>assert.ok(Math.abs(a-b)<limit,label+' ('+a+' vs '+b+')')
const crops=[[320,932],[390,844],[768,1024],[1239,1000],[1240,1000],[1440,900],[2520,1080]]
function project(p,cam){
 const v=diff(p,cam.origin),z=dot(v,cam.forward)
 return [(1+cam.fx*dot(v,cam.right)/z-cam.sx)/2,
         (1+cam.fy*dot(v,cam.up)/z-cam.sy)/2,z]
}

// Read the image dimensions directly from the RIFF header. The terminal
// bakes may have an alpha channel or be optimized down to opaque WebP.
function dimensions(bytes){
 assert.equal(bytes.toString('ascii',0,4),'RIFF')
 assert.equal(bytes.readUInt32LE(4)+8,bytes.length)
 assert.equal(bytes.toString('ascii',8,12),'WEBP')
 switch(bytes.toString('ascii',12,16)){
  case 'VP8X':return [1+bytes.readUIntLE(24,3),1+bytes.readUIntLE(27,3)]
  case 'VP8 ':return [bytes.readUInt16LE(26)&16383,bytes.readUInt16LE(28)&16383]
  case 'VP8L':{
   const v=bytes.readUInt32LE(21)
   return [1+(v&16383),1+((v>>>14)&16383)]
  }
  default:assert.fail('Missing WebP image header')
 }
}

test('computer transcript and versioned projector assets',async()=>{
 assert.equal(profileText,'Kael Adair\n\nLead Vehicle Software Engineer @ Rainmaker')
 assert.deepEqual(monitorKeys,Array.from({length:9},(_,i)=>i/8))
 const match=page.match(/<script\b[^>]*\bid="monitor"[^>]*>([^<]+)<\/script>/)
 assert.ok(match,'monitor asset manifest')
 assert.match(match[0],/type="application\/json"/)
 const manifest=JSON.parse(match[1])
 assert.equal(manifest.length,2)
 for(const [i,rig] of manifest.entries()){
  assert.equal(rig.length,9)
  const distinct=new Set()
  for(const [j,url] of rig.entries()){
   const name='wn'[i]+'.desk'+(j===8?'.gz':(j+1)+'.webp')
   const bytes=await asset(name)
   const digest=createHash('sha256').update(bytes).digest('hex')
   assert.equal(url,'./assets/'+name+'?v='+digest.slice(0,12))
   distinct.add(digest)
   if(j===8)continue
   const [w,h]=dimensions(bytes)
   close(w/h,i?.57:1.8,.002,name+' projection aspect')
  }
  assert.equal(distinct.size,9,'each exposure has its own image')
 }
})

test('the camera meets the patio lens, tracks the display smoothly and finishes square to the glass',()=>{
 for(const [w,h] of crops){
  const ratio=w/h,phone=ratio<1.24
  const start=monitorView(0,phone,ratio),patio=travelLens(w,h,0)
  for(const name of ['origin','right','up','forward'])
   close(Math.hypot(...diff(start[name],patio[name])),0,1e-10,'patio '+name)
  for(const name of ['fx','fy','sx','sy'])close(start[name],patio[name],1e-10,'patio '+name)
  const end=monitorView(1,phone,ratio)
  close(Math.hypot(...diff(end.origin,glass)),.48,1e-6,'standoff')
  close(dot(end.forward,[.736225931,.673316048,-.067947607]),1,1e-6,'glass normal')
  const [initialX]=project(glass,start)
  let last=null,velocity=null,magnification=0
  for(let j=0;j<=512;j++){
   const t=j/512,cam=monitorView(t,phone,ratio)
   const [x,y,z]=project(glass,cam)
   assert.ok(z>cam.near&&z<cam.far&&x>0&&x<1&&y>0&&y<1,'visible glass')
   assert.ok(cam.fx/z>magnification,'continuous enlargement at '+w+'×'+h)
   magnification=cam.fx/z
   // A slight initial shift is expected as the long lens turns into the room.
   assert.ok(x<initialX+.012&&x>=.5-1e-9,'horizontal overshoot')
   if(t>=.74){
    close(x,.5,1e-9,'locked horizontal aim')
    close(y,.5305,1e-9,'locked vertical aim')
   }
   if(last){
    const step=[x-last[0],y-last[1]]
    assert.ok(Math.hypot(...step)<.0025,'aim jump at '+t)
    if(velocity)assert.ok(Math.hypot(step[0]-velocity[0],step[1]-velocity[1])<.00005,'velocity jump at '+t)
    velocity=step
   }
   last=[x,y]
  }
 }
})

// Independent CPU sightline check. Consecutive blocks of triangles have
// bounding boxes, so each ray only tests a small part of the original mesh.
function tracer(mesh,range=[0,mesh.indices.length]){
 const {positions:p,indices:f,kind=mesh.kinds}=mesh
 const [start,size]=range,end=start+size,stride=72
 const bounds=new Float64Array(6*Math.ceil(size/stride))
 for(let i=start,q=0;i<end;i+=stride,q+=6){
  let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity
  const stop=Math.min(i+stride,end)
  for(let j=i;j<stop;j++){
   const a=3*f[j],x=p[a],y=p[a+1],z=p[a+2]
   x0=Math.min(x0,x);x1=Math.max(x1,x)
   y0=Math.min(y0,y);y1=Math.max(y1,y)
   z0=Math.min(z0,z);z1=Math.max(z1,z)
  }
  bounds[q]=x0;bounds[q+1]=y0;bounds[q+2]=z0
  bounds[q+3]=x1;bounds[q+4]=y1;bounds[q+5]=z1
 }
 return (cam,u,v)=>{
  const [x,y,z]=cam.origin,s=(2*u-1+cam.sx)/cam.fx,t=(2*v-1+cam.sy)/cam.fy
  const [a,b,c]=cam.forward.map((d,i)=>d+s*cam.right[i]+t*cam.up[i])
  const ix=1/(a||1e-30),iy=1/(b||1e-30),iz=1/(c||1e-30)
  let depth=cam.far,type=-1
  for(let i=start,q=0;i<end;i+=stride,q+=6){
   const x0=(bounds[q]-x)*ix,x1=(bounds[q+3]-x)*ix
   const y0=(bounds[q+1]-y)*iy,y1=(bounds[q+4]-y)*iy
   const z0=(bounds[q+2]-z)*iz,z1=(bounds[q+5]-z)*iz
   if(Math.max(cam.near,Math.min(x0,x1),Math.min(y0,y1),Math.min(z0,z1))>
      Math.min(depth,Math.max(x0,x1),Math.max(y0,y1),Math.max(z0,z1)))continue
   const stop=Math.min(i+stride,end)
   for(let j=i;j<stop;j+=3){
    const k=kind[f[j]]
    if(k===17)continue
    const A=3*f[j],B=3*f[j+1],C=3*f[j+2]
    const ex=p[B]-p[A],ey=p[B+1]-p[A+1],ez=p[B+2]-p[A+2]
    const gx=p[C]-p[A],gy=p[C+1]-p[A+1],gz=p[C+2]-p[A+2]
    const rx=b*gz-c*gy,ry=c*gx-a*gz,rz=a*gy-b*gx
    const det=ex*rx+ey*ry+ez*rz
    if(Math.abs(det)<1e-14)continue
    const dx=x-p[A],dy=y-p[A+1],dz=z-p[A+2]
    const l=(dx*rx+dy*ry+dz*rz)/det
    if(l<0||l>1)continue
    const sx=dy*ez-dz*ey,sy=dz*ex-dx*ez,sz=dx*ey-dy*ex
    const r=(a*sx+b*sy+c*sz)/det
    if(r<0||l+r>1)continue
    const d=(gx*sx+gy*sy+gz*sz)/det
    if(d>=cam.near&&d<depth){depth=d;type=k}
   }
  }
  return {depth,type}
 }
}

// Track real crowns through the camera bands. The road palms sweep the
// frame around 35–45 m. Check both the leaves and the gaps beside them.
function checkPalms(phone,full,cold,warm){
 const [w,h]=phone?[390,844]:[1440,900]
 const mark={x:w/2+(975.5/2172-.5)*(phone?1.39*h:1.01*w),y:h*(phone?.24+.59*350.5/724:.22+.65*350.5/724)}
 const checked=warm.ranges.map(range=>tracer(warm,range))
 const simple=tracer(cold)
 // Enclose the entire first metre of the eighth projector in a world box.
 // Even a thin triangle between two sample rays must stay outside it.
 const cam=keyCamera(7,phone),clear=new Box3().expandByPoint(new Vector3(...cam.origin))
 for(const x of [-1,1])for(const y of [-1,1]){
  const corner=cam.origin.map((o,i)=>o+cam.forward[i]+(x+cam.sx)*cam.right[i]/cam.fx+(y+cam.sy)*cam.up[i]/cam.fy)
  clear.expandByPoint(new Vector3(...corner))
 }
 const tri=new Triangle()
 for(const {positions:p,indices:f} of [cold,warm])for(let i=0;i<f.length;i+=3){
  tri.a.fromArray(p,f[i]*3);tri.b.fromArray(p,f[i+1]*3);tri.c.fromArray(p,f[i+2]*3)
  if(clear.intersectsTriangle(tri))assert.fail('Near obstruction at 8 m')
 }

 const pool=[5.332,-.714,9.83],street=[19.118,-20.312,15.36]
 const samples=[[.555,pool],[.603,street],[.615,street],[.625,pool],[.66,pool],[.697,pool],
  [.734,phone?pool:[-14.865,1.275,8.59]],[.83,phone?[-17.513,14.14,21.15]:[-31.36,13.703,12.823]]]
 for(const [t,crown] of samples){
  const {d}=findFrame(t,phone)
  const cam=travelLens(w,h,d,framing(mark,w,h,t)),[u,v,z]=project(crown,cam)
  const detailed=checked[d<=4?0:d<=14?1:d<=68?2:3]
  assert.ok(u>0&&u<1&&v>0&&v<1&&z>cam.near)
  let gaps=0,changes=0
  for(let i=-8;i<=8;i++){
   const x=u+i*.31*cam.fx/(2*z)
   if(x<0||x>1)continue
   const hit=trace=>{
    const ray=trace(cam,x,v)
    return ray.type===2&&Math.abs(ray.depth-z)<3
   }
   const expected=hit(full),proxy=hit(simple)
   assert.equal(hit(detailed),expected,'warm palm at '+d+' m')
   if(i===0)assert.ok(expected&&proxy,'crown missing at '+d+' m')
   if(!expected)gaps++
   if(expected!==proxy)changes++
  }
  // Simplified leaflets may differ at their edges. A stretched sheet or a
  // lost crown changes an entire run of samples across this 5 m transect.
  assert.ok(gaps>=4&&changes<=4,'cold silhouette at '+d+' m')
 }
}
test('both approaches preserve the palm silhouettes, CRT and nearest surfaces in each exposure',async()=>{
 const source=await readCompact(await asset('court.mesh.gz'))
 const full=tracer(source)
 const original=[]
 for(let j=0;j<source.indices.length;j+=3)
  if(source.kind[source.indices[j]]===3)original.push(j)
 assert.equal(original.length,2016)
 const screen=[]
 for(let i=0;i<source.kind.length;i++)if(source.kind[i]===3)
  screen.push(source.positions.subarray(3*i,3*i+3))
 for(const [w,h] of crops)for(let j=0;j<=64;j++){
  const cam=monitorView(j/64,w/h<1.24,w/h)
  for(const p of screen){
   const [u,v,z]=project(p,cam)
   if(!(u>0&&u<1&&v>0&&v<1&&z>cam.near&&z<cam.far))
    assert.fail('CRT edge clipped on '+w+'×'+h+' at '+j/64)
  }
 }
 for(const phone of [false,true]){
  const k=phone?'n':'w'
  const cold=await assemble(await asset(k+'.proxy.gz'),phone)
  const warm=await precisionMesh(source.positions,source.indices,phone,await asset(k+'.visibility.gz'),null,source.kind)
  checkPalms(phone,full,cold,warm)

  const packed=await asset(k+'.desk.gz')
  const load=(bytes,lens=phone)=>monitorMesh(source.positions,source.indices,source.kind,source.normals,lens,bytes)
  const mesh=await load(packed)
  assert.deepEqual(mesh,await load(gunzipSync(packed)))
  await assert.rejects(load(packed,!phone))
  assert.equal(mesh.kind.includes(17),false)
  assert.equal(mesh.ranges.length,2)
  assert.equal(mesh.positions.length,3*mesh.kind.length)
  assert.equal(mesh.normals.length,mesh.positions.length)
  for(const i of mesh.indices)if(i>=mesh.kind.length)assert.fail('Invalid monitor vertex index')
  const trace=mesh.ranges.map(([start,count])=>{
   assert.ok(start>=0&&count>0&&start+count<=mesh.indices.length&&start%3===0&&count%3===0)
   let cursor=0
   for(let j=start;j<start+count;j+=3)if(mesh.kind[mesh.indices[j]]===3){
    const at=original[cursor++]
    for(let k=0;k<3;k++)for(let n=0;n<3;n++){
     const dst=mesh.indices[j+k]*3+n,src=source.indices[at+k]*3+n
     assert.equal(mesh.positions[dst],source.positions[src])
     assert.equal(mesh.normals[dst],source.normals[src])
    }
   }
   assert.equal(cursor,original.length)
   return tracer(mesh,[start,count])
  })
  for(const [i,t] of monitorKeys.entries()){
   const cam=i?monitorView(t,phone,phone?.57:1.8,phone?1.48:1.42):keyCamera(0,phone)
   const w=phone?(i?684:650):(i?1620:1600),h=phone?(i?1200:1408):(i?900:1200)
   const bands=t===.375?[0,1]:[+(t>.375)]
   for(let y=0;y<5;y++)for(let x=0;x<7;x++){
    const u=(Math.floor(w*(x+.5)/7)+.5)/w,v=(Math.floor(h*(y+.5)/5)+.5)/h
    const expected=full(cam,u,v)
    for(const b of bands){
     const hit=trace[b](cam,u,v)
     close(hit.depth,expected.depth,1e-4,'projector depth at '+t+' band '+b)
    }
   }
  }
  for(let i=0;i<=32;i++){
   const t=i/32,cam=monitorView(t,phone,phone?390/844:21/9)
   const [u,v]=project(glass,cam)
   assert.equal(full(cam,u,v).type,3,'glass sightline at '+t)
   assert.equal(trace[+(t>.375)](cam,u,v).type,3,'masked glass sightline at '+t)
  }
  // Interstitial samples have no exposure of their own. Allow subpixel
  // omissions in the moving mask, but require both ranges to match at the cut.
  let misses=0
  for(let j=0;j<=8;j++){
   const t=j===8?.375:(j+.43)/8
   const cam=monitorView(t,phone,phone?390/844:21/9)
   for(let y=0;y<5;y++)for(let x=0;x<7;x++){
    const u=(x+.5)/7,v=(y+.5)/5,expected=full(cam,u,v)
    const hit=trace[+(t>.375)](cam,u,v)
    if(Math.abs(hit.depth-expected.depth)>1e-4)misses++
    if(t===.375)close(hit.depth,trace[1](cam,u,v).depth,1e-4,'visibility range cut')
   }
  }
  assert.ok(misses<=1,'intermediate depth misses: '+misses)
 }
})
