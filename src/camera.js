// The startup lens uses the same intrinsics and extrinsics as the Three.js
// camera. No renderer or scene graph has to be parsed on the UI thread.
import {optics,frameFit,distances,eye} from './rail.js'
export function cameraAt(d,phone,a,film,drift=null){
 const {s,h,lens}=optics(d,phone)
 const anchor=phone?[2.02,-3.57,1.59]:eye
 const yaw=phone?15.4*Math.PI/180:Math.asin(.38)
 const x=Math.sin(yaw),y=Math.cos(yaw)
 const right=[y,x,0],up=[0,0,1],forward=[-x,y,0]
 const origin=[anchor[0]+s*x,anchor[1]-s*y,anchor[2]+h]
 const fx=lens/(18*film),fy=fx*a
 const sx=drift?-2*drift.x:0
 const sy=(drift?-2*drift.y:phone?.31*a/film:0)-fy*h/(s+3.8)
 const near=Math.max(.035,Math.min(80,d*.006))
 const far=2200+d*4
 const view={right,up,forward,origin,fx,fy,sx,sy,near,far}
 view.rays=rayBasis(view)
 return view
}
export function rayBasis({right,up,forward,origin,fx,fy,sx,sy}){
 const rays=new Float64Array(16)
 for(let j=0;j<3;j++){
  rays[j]=right[j]/fx
  rays[j+4]=up[j]/fy
  rays[j+8]=forward[j]+sx*rays[j]+sy*rays[j+4]
  rays[j+12]=origin[j]
 }
 rays[15]=1
 return rays
}
export function keyCamera(i,phone){
 const d=distances[i]
 const a=phone?(i===0?1800/3900:d<6?936/1647:748/1316):(i===0?4/3:d<7?1690/1274:1152/869)
 return cameraAt(d,phone,a,i===0?1:phone?1.25:1.22)
}
export const measureKey=(i,phone)=>keyCamera(i,phone).rays
export function travelLens(width,height,d,drift){
 const {a,phone,film}=frameFit(width,height)
 return cameraAt(d,phone,a,film,drift)
}
export function reproject(c,frame,out=new Float32Array(16)){
 const {right,up,forward,origin,fx,fy,sx,sy,near,far}=c
 for(let j=0;j<16;j+=4){
  const w=frame[j+3]
  const x=frame[j]-origin[0]*w,y=frame[j+1]-origin[1]*w,z=frame[j+2]-origin[2]*w
  const depth=x*forward[0]+y*forward[1]+z*forward[2]
  out[j]=fx*(x*right[0]+y*right[1])-sx*depth
  out[j+1]=fy*(x*up[0]+y*up[1]+z*up[2])-sy*depth
  out[j+2]=((near+far)*depth-2*w*near*far)/(far-near)
  out[j+3]=depth
 }
 return out
}
