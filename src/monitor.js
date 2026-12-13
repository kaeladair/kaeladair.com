import {
 BufferAttribute,BufferGeometry,CanvasTexture,DepthTexture,LinearMipmapLinearFilter,
 Matrix4,Mesh,NearestFilter,PerspectiveCamera,RedFormat,Scene,UnsignedIntType,WebGLRenderTarget,
} from 'three'
import {monitorKeys,monitorView,displayView} from './monitorCamera.js'
import {depthMaterial,smooth,textureFor,viewMatrix} from './flight.js'
import {profileCanvas} from './profile.js'

// The Blender frames use horizontal sensor fit, a lens of 18*fx mm, and
// shift_y=sy/(2*ratio). Use their orthonormal basis directly, including the
// tilt. The changing window aspect only changes the eye, never a projector.
const basis=new Matrix4()
export function setMonitorCamera(camera,view){
 const {right:r,up:v,forward:f,origin,fx,fy,sx,sy,ratio,near,far}=view
 camera.position.fromArray(origin)
 camera.up.fromArray(v)
 camera.quaternion.setFromRotationMatrix(basis.set(
  r[0],v[0],-f[0],0,
  r[1],v[1],-f[1],0,
  r[2],v[2],-f[2],0,
  0,0,0,1))
 camera.aspect=ratio
 camera.fov=Math.atan(1/fy)*360/Math.PI
 camera.near=near
 camera.far=far
 camera.projectionMatrix.set(
  fx,0,sx,0, 0,fy,sy,0,
  0,0,-(far+near)/(far-near),-2*far*near/(far-near),
  0,0,-1,0)
 camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
 camera.updateMatrixWorld(true)
 return camera
}

function releaseArray(){this.array=null}
function monitorGeometry(data,bounds){
 const g=new BufferGeometry()
 g.setAttribute('position',new BufferAttribute(data.positions,3))
 g.setAttribute('normal',new BufferAttribute(data.normals,3,true))
 g.setAttribute('kind',new BufferAttribute(data.kind,1))
 g.setIndex(new BufferAttribute(data.indices,1))
 // The courtyard mesh uses a material array. Keep one immutable index
 // buffer, switching its draw range for the two halves of this path.
 g.addGroup(0,data.indices.length,0)
 // The compact arrays are private to the desk and immutable. Three
 // needs the bounds for render sorting after its first upload. The entire
 // desk is a subset of the courtyard, with the same world coordinates.
 if(bounds)g.boundingSphere=bounds
 else g.computeBoundingSphere()
 for(const attribute of [g.index,...Object.values(g.attributes)])attribute.onUpload(releaseArray)
 return g
}

function slot(phone,first){
 // A .012 m near plane needs more precision than the distant rail's
 // 16-bit targets. R8 is only a placeholder colour attachment.
 // Slot zero accommodates both the original courtyard and the closer
 // keys. Set the exact baked viewport without reallocating on reversal.
 const w=phone?684:1620,h=phone?1200:900
 const firstW=phone?650:1600,firstH=phone?1408:1200
 const height=first?firstH:h
 const depth=new DepthTexture(w,height,UnsignedIntType)
 const target=new WebGLRenderTarget(w,height,{
  format:RedFormat,minFilter:NearestFilter,magFilter:NearestFilter,depthTexture:depth,
 })
 const scale=[1,h/height]
 function crop(key){
  const width=key===0?firstW:w,rows=key===0?firstH:h
  target.viewport.set(0,0,width,rows)
  scale[0]=width/w
  scale[1]=rows/height
 }
 return {key:-1,target,depth,scale,crop}
}

// The caller can close each decoded bitmap immediately after add(). Only
// finish() commits the track. Key zero stays owned by the courtyard.
export function monitorTrack(renderer,first,data,phone,bounds){
 const keys=[first],memory=[slot(phone,true),slot(phone,false)]
 const geometry=monitorGeometry(data,bounds)
 // Water is static and leaves the left edge early. Keep only those few
 // vertices after the geometry's CPU storage has gone to the GPU.
 const pool=[]
 for(let i=data.kind.indexOf(1);i>=0;i=data.kind.indexOf(1,i+1)){
  const p=3*i
  pool.push(data.positions[p],data.positions[p+1],data.positions[p+2])
 }
 let reflection=false
 function poolVisible({origin:o,forward:f,right:r,fx,sx}){
  // Homogeneous left plane = clip.x + clip.w. If every vertex is
  // strictly outside, all edges and triangle interiors are outside too.
  const a=fx*r[0]+(1-sx)*f[0],b=fx*r[1]+(1-sx)*f[1],c=fx*r[2]+(1-sx)*f[2]
  const limit=a*o[0]+b*o[1]+c*o[2]-.001
  for(let j=0;j<pool.length;j+=3){
   if(a*pool[j]+b*pool[j+1]+c*pool[j+2]>=limit)return true
  }
  return false
 }
 const ranges=data.ranges
 data=null
 const masks=new Scene(),caster=new Mesh(geometry,depthMaterial())
 caster.frustumCulled=false
 masks.add(caster)
 function band(t){
  const range=ranges[t<.375?0:1]
  geometry.setDrawRange(range[0],range[1])
 }
 function prepareDepth(i){
  const slot=memory[i&1]
  if(slot.key===i)return
  band(monitorKeys[i])
  slot.crop(i)
  renderer.setRenderTarget(slot.target)
  renderer.render(masks,keys[i].camera)
  slot.key=i
 }
 function pair(i){
  if(memory[i&1].key===i&&memory[(i+1)&1].key===i+1)return
  const previous=renderer.getRenderTarget()
  try{
   prepareDepth(i)
   prepareDepth(i+1)
  }finally{
   renderer.setRenderTarget(previous)
  }
 }
 function put(uniforms,i,j){
  const key=keys[i]
  uniforms['key'+j].value=key.matrix
  uniforms['light'+j].value=key.tex
  uniforms['range'+j].value=key.nf
  uniforms['depth'+j].value=memory[i&1].depth
  uniforms['depthCrop'+j].value=memory[i&1].scale
 }
 function draw(camera,uniforms,ratio,t,seconds){
  const view=displayView(t,phone,ratio)
  setMonitorCamera(camera,view)
  reflection=t<.125&&poolVisible(view)
  const index=t*8,i=Math.min(7,Math.floor(index))
  pair(i)
  band(t)
  put(uniforms,i,0)
  put(uniforms,i+1,1)
  uniforms.fraction.value=smooth(index-i)
  uniforms.monitor.value=t
  uniforms.profileSeconds.value=seconds
  uniforms.phone.value=+phone
  uniforms.travel.value=0
  return geometry
 }
 let disposed=false,loaded=0
 function dispose(){
  if(disposed)return
  disposed=true
  geometry.dispose()
  caster.material.dispose()
  for(const ref of memory)ref.target.dispose()
  for(let i=1;i<keys.length;i++)keys[i]?.tex.dispose()
  keys.length=0
 }
 function add(index,bitmap){
  const i=index+1
  if(disposed||!Number.isInteger(index)||index<0||index>=8||keys[i]||!bitmap?.width||!bitmap.height)
   throw Error('Invalid monitor image')
  const view=monitorView(monitorKeys[i],phone,phone?.57:1.8,phone?1.48:1.42)
  const camera=setMonitorCamera(new PerspectiveCamera(),view)
  const tex=textureFor(bitmap,i===8)
  keys[i]={camera,tex,matrix:viewMatrix(camera),nf:[camera.near,camera.far]}
  renderer.initTexture(tex)
  loaded++
  // Split geometry upload, depth shader setup and the two first depth
  // buffers across the smaller initial keys. The final close-up image
  // is the largest and should not pay for all of these in one frame.
  if(loaded<=2&&keys[loaded-1]){
   const previous=renderer.getRenderTarget()
   try{prepareDepth(loaded-1)}
   finally{renderer.setRenderTarget(previous)}
  }
 }
 function finish(){
  if(disposed||loaded!==8)return false
  pair(0)
  return true
 }
 return {phone,add,finish,draw,dispose,get reflection(){return reflection}}
}

// These two CanvasTextures are immutable. Their WebGL storage is already
// filled when onUpdate runs. Context recovery constructs a new renderer.
export function releaseRaster(texture){
 texture.onUpdate=null
 texture.image.width=texture.image.height=1
}

export function profileTexture(renderer){
 const texture=new CanvasTexture(profileCanvas())
 texture.minFilter=LinearMipmapLinearFilter
 texture.onUpdate=releaseRaster
 try{renderer.initTexture(texture)}catch(error){texture.dispose();throw error}
 return texture
}
