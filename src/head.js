import {BufferAttribute,BufferGeometry,Matrix4,RepeatWrapping} from 'three'
import {monitorView} from './monitorCamera.js'
import {setMonitorCamera} from './monitor.js'
import {turn} from './gaze.js'
import {textureFor} from './flight.js'

// The three eyes reuse the same vertex attributes. An angular range table
// selects only the triangles in front of the lens, including moving leaves.
export function stationary(renderer,source){
 const views=[],matrix=new Matrix4()
 function release(id){
  const eye=views[id]
  if(!eye)return
  for(const key of Object.keys(eye.shape.attributes))eye.shape.deleteAttribute(key)
  eye.shape.dispose()
  eye.map?.dispose()
  views[id]=null
 }
 function prepareLook(id,visibility,img){
  if(id!==2)release(1-id)
  let eye=views[id]
  if(visibility){
   release(id)
   const shape=new BufferGeometry()
   shape.setIndex(new BufferAttribute(visibility.indices,1))
   for(const [name,a] of Object.entries(source.attributes))shape.setAttribute(name,a)
   eye=views[id]={shape,ranges:visibility.ranges,map:null}
  }
  if(img&&eye){
   const light=textureFor(img,false)
   light.wrapS=RepeatWrapping
   renderer.initTexture(light)
   eye.map?.dispose()
   eye.map=light
  }
  return !!eye?.map
 }
 function view(camera,uniforms,ratio,phone,desk,angles){
  const eye=views[desk?2:+phone]
  if(!eye)return
  const x=angles?.[0]||0,y=angles?.[1]||0
  const turning=!!(eye.map&&(x||y))
  if(turning){
   const base=monitorView(+desk,phone,ratio)
   if(!desk){base.near=.035;base.far=2200}
   setMonitorCamera(camera,turn(base,x,y))
   uniforms.lookMap.value=eye.map
   uniforms.look.value=Math.min(1,Math.hypot(x,y)*24)
  }
  // The monitor has its own tighter geometry at the centered position.
  if(desk&&!turning)return
  if(eye.x!==x||eye.y!==y||eye.ratio!==ratio){
   matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
   eye.shape.clearGroups()
   for(const [start,n] of eye.ranges(matrix.elements))eye.shape.addGroup(start,n,0)
   eye.x=x;eye.y=y;eye.ratio=ratio
  }
  return eye.shape
 }
 return {prepareLook,view,release}
}
