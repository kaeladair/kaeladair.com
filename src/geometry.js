import {BufferGeometry,BufferAttribute,PerspectiveCamera,Vector3} from 'three'
import {eye} from './rail.js'
export {eye}
export const direction=[-.38,Math.sqrt(1-.38*.38),0]
export function createCamera(){
 const camera=new PerspectiveCamera(Math.atan(470.5/920)*360/Math.PI,1672/941,.035,170)
 camera.up.set(0,0,1)
 camera.position.set(...eye)
 camera.lookAt(...eye.map((x,i)=>x+direction[i]))
 camera.updateMatrixWorld()
 return camera
}
import {readGeometry as unpack} from './compact.js'
export const readGeometry=(buffer,beforeDecode)=>unpack(buffer,{BufferGeometry,BufferAttribute},beforeDecode)

// Reuse the GPU's attributes. Compact triangle lists remove work outside
// the current shot, in particular from reflections and the settled view.
export function region(geometry,low,high,omitHidden=false,clip=null){
 const mask=new Uint8Array(geometry.attributes.position.count)
 const v=geometry.attributes.position.array
 const kind=geometry.attributes.kind.array
 for(let i=0;i<mask.length;i++){
  const x=v[3*i],y=v[3*i+1],z=v[3*i+2]
  mask[i]=(x<low[0]?1:x>high[0]?2:0)|(y<low[1]?4:y>high[1]?8:0)|(z<low[2]?16:z>high[2]?32:0)
  // Conservative six-plane rejection for the two locked views. Retain a
  // world-space margin for fronds, and keep a whole triangle at a crop edge.
  if(clip){
   const m=clip.elements
   const u=m[0]*x+m[4]*y+m[8]*z+m[12],v=m[1]*x+m[5]*y+m[9]*z+m[13]
   const w=m[3]*x+m[7]*y+m[11]*z+m[15]+.38
   mask[i]=(u<-w?1:u>w?2:0)|(v<-w?4:v>w?8:0)|(w<.36?16:0)
  }
  if(kind[i]===17 || (omitHidden&&(kind[i]===1||z<-.182 || (x>.06&&x<3.47&&y>.1&&y<5.4&&z<2.41))))mask[i]|=64
 }
 const indices=geometry.index.array
 let count=0
 for(let i=0;i<indices.length;i+=3)if(!(mask[indices[i]]&mask[indices[i+1]]&mask[indices[i+2]]))count+=3
 const out=new Uint32Array(count)
 for(let i=0,j=0;i<indices.length;i+=3){
  if(mask[indices[i]]&mask[indices[i+1]]&mask[indices[i+2]])continue
  out[j++]=indices[i];out[j++]=indices[i+1];out[j++]=indices[i+2]
 }
 const sub=new BufferGeometry()
 for(const [name,attr] of Object.entries(geometry.attributes))sub.setAttribute(name,attr)
 sub.setIndex(new BufferAttribute(out,1))
 sub.boundingSphere=geometry.boundingSphere
 return sub
}
