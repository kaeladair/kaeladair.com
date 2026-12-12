import {
 BufferAttribute,BufferGeometry,CanvasTexture,DepthTexture,LinearMipmapLinearFilter,
 Matrix4,Mesh,NearestFilter,PerspectiveCamera,RedFormat,Scene,UnsignedIntType,WebGLRenderTarget,
} from 'three'
import {monitorKeys,monitorView} from './monitorCamera.js'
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

function monitorGeometry(data){
 const g=new BufferGeometry()
 g.setAttribute('position',new BufferAttribute(data.positions,3))
 g.setAttribute('normal',new BufferAttribute(data.normals,3,true))
 g.setAttribute('kind',new BufferAttribute(data.kind,1))
 g.setIndex(new BufferAttribute(data.indices,1))
 // The courtyard mesh uses a material array. Keep one immutable index
 // buffer, switching its draw range for the two halves of this path.
 g.addGroup(0,data.indices.length,0)
 return g
}

function slot(phone){
 // A .012 m near plane needs more precision than the distant rail's
 // 16-bit targets. R8 is only a placeholder colour attachment.
 const w=phone?684:1620,h=phone?1200:900
 const depth=new DepthTexture(w,h,UnsignedIntType)
 const target=new WebGLRenderTarget(w,h,{
  format:RedFormat,minFilter:NearestFilter,magFilter:NearestFilter,depthTexture:depth,
 })
 return {key:-1,target,depth}
}

// Set up once, after the compact mesh and all eight bitmaps are available.
// Keep key zero owned by the courtyard, including its original projection.
export function monitorTrack(renderer,first,data,pictures,phone){
 const keys=[first],memory=[slot(phone),slot(phone)]
 const geometry=monitorGeometry(data)
 const masks=new Scene(),caster=new Mesh(geometry,depthMaterial())
 caster.frustumCulled=false
 masks.add(caster)
 function band(t){
  const range=data.ranges[t<.375?0:1]
  geometry.setDrawRange(range[0],range[1])
 }
 function prepareDepth(i){
  const slot=memory[i&1]
  if(slot.key===i)return
  band(monitorKeys[i])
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
 }
 function draw(camera,uniforms,ratio,t,seconds){
  setMonitorCamera(camera,monitorView(t,phone,ratio))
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
 function dispose(){
  geometry.dispose()
  caster.material.dispose()
  for(const ref of memory)ref.target.dispose()
  for(let i=1;i<keys.length;i++)keys[i].tex.dispose()
 }
 try{
  for(let i=1;i<=8;i++){
   const view=monitorView(monitorKeys[i],phone,phone?.57:1.8,phone?1.48:1.42)
   const camera=setMonitorCamera(new PerspectiveCamera(),view)
   const tex=textureFor(pictures[i-1],i===8)
   keys.push({camera,tex,matrix:viewMatrix(camera),nf:[camera.near,camera.far]})
   renderer.initTexture(tex)
  }
  pair(0)
 }catch(error){
  dispose()
  throw error
 }
 return {phone,draw,dispose}
}

export function profileTexture(renderer){
 const texture=new CanvasTexture(profileCanvas())
 texture.minFilter=LinearMipmapLinearFilter
 renderer.initTexture(texture)
 return texture
}
