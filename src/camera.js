// The startup lens uses the same intrinsics and extrinsics as the Three.js
// camera. No renderer or scene graph has to be parsed on the UI thread.
import {optics,smooth,frameFit,distances,eye} from './rail.js'
export function cameraAt(d,phone,a,film,drift=null){
 const {s,h,lens}=optics(d,phone)
 const anchor=phone?[2.02,-3.57,1.59]:eye
 const yaw=phone?15.4*Math.PI/180:Math.asin(.38)
 const x=Math.sin(yaw),y=Math.cos(yaw)
 const tilt=phone && drift ? .209*smooth((d-426)/962)*smooth((film/a-.78)/1.23):0
 const pitch=Math.atan2(h,s+3.8)+tilt
 const r=Math.hypot(s+3.8,h)
 const co=Math.cos(pitch),si=Math.sin(pitch)
 const right=[y,x,0],up=[-x*si,y*si,co],forward=[-x*co,y*co,-si]
 const origin=[anchor[0]-3.8*x-r*forward[0],anchor[1]+3.8*y-r*forward[1],anchor[2]-r*forward[2]]
 const fx=lens/(18*film),fy=fx*a
 const sx=drift?-2*drift.x:0
 const sy=(phone?.155*2*a/film/(1+d/4.7):0)*(drift?smooth((890-d)/420):1)-(drift?2*drift.y:0)
 const near=Math.max(.035,Math.min(80,d*.006))
 const far=2200+d*4
 const rays=new Float64Array(16)
 for(let j=0;j<3;j++){
  rays[j]=right[j]/fx
  rays[j+4]=up[j]/fy
  rays[j+8]=forward[j]+sx*rays[j]+sy*rays[j+4]
  rays[j+12]=origin[j]
 }
 rays[15]=1
 return {right,up,forward,origin,fx,fy,sx,sy,rays,near,far}
}
export function measureKey(i,phone){
 const d=distances[i]
 const a=phone?(i===0?1800/3900:d<6?936/1647:748/1316):(i===0?4/3:d<7?1690/1274:1152/869)
 return cameraAt(d,phone,a,i===0?1:phone?1.25:1.22).rays
}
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
