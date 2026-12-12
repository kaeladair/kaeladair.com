import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Matrix4,Vector3} from 'three'
import {door,entry,frameFit,findFrame,framing} from '../src/rail.js'
import {travelLens,reproject} from '../src/camera.js'
import {beaconVertex,readLamps} from '../src/cityGlass.js'
import {composite} from '../src/dollyShaders.js'
import {entranceCamera,unprojectLamp} from '../src/landmarks.js'
import {groundLens} from '../src/path.js'

const html=readFileSync(new URL('../src/index.html',import.meta.url),'utf8')
const lamps=readLamps(html.match(/id="lamps"[^>]*>([^<]+)</)[1])
const sizes=[[320,932],[390,844],[768,1024],[1239,1000],[1240,1000],[1440,900],[4096,2160]]
const origin=[975.5/2172,1-350.5/724]
const identity=new Matrix4().elements
const f=Math.fround
const near=(a,b,tol,label)=>assert.ok(Math.abs(a-b)<tol,label+' ('+a+' vs '+b+')')

// Column-major highp mat4 times vec4, including rounding in the dot products.
function mul(m,x,y,z,w) {
  const dot=i=>f(f(f(f(m[i]*x)+f(m[i+4]*y))+f(m[i+8]*z))+f(m[i+12]*w))
  return [dot(0),dot(1),dot(2),dot(3)]
}

function survey(w,h) {
  const {phone}=frameFit(w,h)
  const width=w<=h?1.39*h:Math.max(1.01*w,1.48*h),height=(w<=h?.59:.65)*h
  const mark={x:w/2+(origin[0]-.5)*width,y:(w<=h?.24:.22)*h+(1-origin[1])*height}
  const scale=[w/width/entry,h/height/entry],ground=phone?1.59:1.145
  const home=entranceCamera(w,h),reference=travelLens(w,h,door,{x:0,y:0})
  const ref=new Float32Array(reference.rays),homeView=reproject(reference,identity)
  const atZoom=z=>{
    let lo=0,hi=1
    for(let i=0;i<48;i++){
      const t=(lo+hi)/2
      if(findFrame(t,phone).zoom<z)lo=t
      else hi=t
    }
    return (lo+hi)/2
  }
  function pose(t){
    const {d,zoom}=findFrame(t,phone),drift=framing(mark,w,h,t)
    const cam=travelLens(w,h,d,drift),view=reproject(cam,identity)
    const eye=cam.origin.map(f),rays=new Float32Array(cam.rays)
    return {d,zoom,drift,view,eye,rays,pre:f(Math.min(1,zoom/entry))}
  }
  // Independent 3D geometry for a known point on the original photograph.
  function real(u,v){
    return unprojectLamp(home,.5+(u-origin[0])/scale[0],.5+(v-origin[1])/scale[1],ground)
  }
  // cityGlass.beaconVertex. All screen coordinates below use a centred,
  // positive-up unit viewport, including the translation during optical zoom.
  function beacon(u,v,{view,pre,drift}){
    const x=f(f(f(u)-f(origin[0]))/f(scale[0]))
    const y=f(f(f(v)-f(origin[1]))/f(scale[1]))
    const ray=mul(ref,2*x,2*y,1,0)
    if(ray[2]>=0)return null
    const depth=f(f(f(ground)-ref[14])/Math.min(-.00001,ray[2]))
    const point=ray.slice(0,3).map((a,i)=>f(ref[12+i]+f(a*depth)))
    const clip=mul(view,...point,1)
    if(clip[3]<3||Math.abs(clip[2])>clip[3])return null
    const project=(n,d)=>f(f(f(clip[n]*pre)+f(f(2*f(d)*(1-pre))*clip[3]))/clip[3])*.5
    return [project(0,drift.x),project(1,drift.y)]
  }
  // dollyShaders.corridor inverse lookup. Test the homogeneous hit even
  // when the reference camera would send a ray to infinity.
  function lookup(x,y,{rays,eye,zoom}){
    const ray=mul(rays,2*f(x),2*f(y),1,0)
    const hit=eye.map((p,i)=>f(f(f(eye[2]-f(ground))*ray[i])-f(p*ray[2])))
    const q=mul(homeView,...hit,-ray[2])
    return scale.map((s,i)=>f(f(origin[i])+f(f(s)*f(f(.5*q[i]/Math.max(.001,q[3]))*Math.max(1,f(f(entry)/f(zoom)))))))
  }
  return {width,height,atZoom,pose,real,beacon,lookup,scale}
}

test('the CSS image, plate lookup and surveyed lamp centres coincide from 2.18× to 4.12×',()=>{
  // Keep the arithmetic probes below paired with the shader paths they model.
  assert.match(beaconVertex,/gl_Position\.xy=gl_Position\.xy\*pre\+2\.\*drift\*\(1\.-pre\)\*axial/)
  assert.match(composite,/homeView\*vec4\(\(eye\.z-ground\)\*ray-eye\*ray\.z,-ray\.z\)/)
  assert.match(composite,/max\(1\.,entry\/zoom\)/)
  for(const [w,h] of sizes){
    const s=survey(w,h)
    for(const z of [2.18,2.27,2.7,3.05,3.61,4.11,entry]){
      const frame=s.pose(s.atZoom(z))
      let hits=0
      for(let i=0;i<lamps.length;i+=5){
        const u=lamps[i],v=lamps[i+1]
        const x=frame.drift.x+(u-origin[0])*s.width*z/w
        const y=frame.drift.y+(v-origin[1])*s.height*z/h
        if(Math.abs(x)>.5||Math.abs(y)>.5)continue
        const tex=s.lookup(x,y,frame)
        near((tex[0]-u)*s.width*z,0,.02,'CSS / photo x px')
        near((tex[1]-v)*s.height*z,0,.02,'CSS / photo y px')
        const p=s.beacon(u,v,frame)
        if(!p)continue // Some extreme off-axis lights are beyond the far plane.
        near((p[0]-x)*w,0,.02,'CSS / beacon x px')
        near((p[1]-y)*h,0,.02,'CSS / beacon y px')
        hits++
      }
      assert.ok(hits>200,'representative visible light count')
    }
  }
})

test('off-axis travel has continuous velocity at entry and expands on both axes',()=>{
  for(const [w,h] of sizes){
    const s=survey(w,h),t0=s.atZoom(entry),eps=1e-6
    const exact=(point,t)=>{
      const {drift,zoom,d}=s.pose(t),pre=Math.min(1,zoom/entry)
      const p=point.clone().project(groundLens(w,h,d,drift))
      return [.5*p.x*pre+drift.x*(1-pre),.5*p.y*pre+drift.y*(1-pre)]
    }
    for(const x of [-.28,-.05,0,.05,.28])for(const y of [-.4,-.06,0,.06,.38,.49]){
      const point=s.real(origin[0]+x*s.scale[0],origin[1]+y*s.scale[1])
      const mid=exact(point,t0),before=exact(point,t0-eps),after=exact(point,t0+eps)
      for(const [j,size] of [w,h].entries()){
        // Difference between one-sided velocities in CSS pixels per 60 Hz frame.
        near((before[j]+after[j]-2*mid[j])*size/(eps*60*2.02),0,.01,'entry speed axis '+j)
      }
      let last=null
      for(let i=0;i<=128;i++){
        const t=t0+(i-16)/1024, {drift,d}=s.pose(t)
        if(d<840)break
        const p=exact(point,t)
        if(p.some(n=>Math.abs(n)>.5))break
        const radius=[Math.abs(p[0]-drift.x),Math.abs(p[1]-drift.y)]
        if(last)for(let j=0;j<2;j++)assert.ok(radius[j]>=last[j]-1e-9,'reversed axis '+j+' at '+d)
        last=radius
      }
    }
  }
})

test('survey and district stay fixed in world space through the change of lighting layers',()=>{
  for(const [w,h] of sizes){
    const s=survey(w,h)
    for(let i=0;i<=112;i++){
      const frame=s.pose(s.atZoom(entry)+i/400)
      const {d,drift,eye,rays,zoom}=frame
      if(d<79)break
      const lens=groundLens(w,h,d,drift)
      if(d>112){
        let visible=0
        for(let k=0;k<lamps.length;k+=5){
          const u=lamps[k],v=lamps[k+1]
          const p=s.beacon(u,v,frame)
          if(!p||p.some(n=>Math.abs(n)>.5))continue
          const point=s.real(u,v)
          const expected=point.project(lens)
          near((p[0]-.5*expected.x)*w,0,.08,'world / beacon x px')
          near((p[1]-.5*expected.y)*h,0,.08,'world / beacon y px')
          if(zoom<17){
            const tex=s.lookup(...p,frame)
            near((tex[0]-u)*2172,0,.002,'beacon / photo texel x')
            near((tex[1]-v)*724,0,.002,'beacon / photo texel y')
          }
          visible++
        }
        assert.ok(visible>0,'marker remains visible')
      }
      // outerCity and directionalLights trace different street elevations.
      // Verify both world hits against independent projected XYZ landmarks.
      for(const z of [-.122,4])for(const [x,y] of [[1,0],[-8,7],[7,-6],[-16,-9],[17,21]]){
        const point=new Vector3(x,y,z).project(lens)
        if(Math.abs(point.x)>1||Math.abs(point.y)>1)continue
        const ray=mul(rays,f(point.x),f(point.y),1,0)
        const depth=f(f(f(z)-eye[2])/ray[2])
        near(f(eye[0]+f(ray[0]*depth)),x,.002,'street x m')
        near(f(eye[1]+f(ray[1]*depth)),y,.002,'street y m')
      }
    }
  }
})
