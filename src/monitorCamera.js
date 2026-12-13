import {frameFit,eye,smooth} from './rail.js'

// Centre of the curved glass, derived from the tilted trunnion in desk.py.
export const glass=[2.954920103,1.741256998,1.108404893]
const normal=[.736225931,.673316048,-.067947607]
const standoff=.48
const end=glass.map((n,i)=>n-standoff*normal[i])
const anchor=phone=>phone?[2.02,-3.57,1.59]:eye
const look=(a,b)=>Math.atan2(a,b)
const mix=(a,b,t)=>a+t*(b-a)
export const monitorKeys=[0,.125,.25,.375,.5,.625,.75,.875,1]

// t is logarithmic camera progress, prior to time easing. Preserve the
// off-axis portrait lens at the patio and arrive square to the glass.
export function monitorCamera(t,phone,ratio=phone?1800/3900:16/9,projector=false){
 const start=anchor(phone)
 const r=Math.hypot(...glass.map((v,i)=>v-start[i]))/standoff
 const u=(1-Math.pow(r,-t))/(1-1/r)
 const eye=start.map((v,i)=>mix(v,end[i],u))
 const delta=glass.map((v,i)=>v-eye[i])
 const initial=glass.map((v,i)=>v-start[i])
 const yaw0=phone?-15.4*Math.PI/180:-Math.asin(.38)
 const track=smooth(t/.74)
 const yaw=look(delta[0],delta[1])-(1-track)*(look(initial[0],initial[1])-yaw0)
 const a=Math.sin(yaw),b=Math.cos(yaw)
 const pitch0=look(initial[2],initial[0]*Math.sin(yaw0)+initial[1]*Math.cos(yaw0))
 const pitch=look(delta[2],a*delta[0]+b*delta[1])-pitch0*(1-track)
 const c=Math.cos(pitch),s=Math.sin(pitch)
 const forward=[a*c,b*c,s],right=[b,-a,0],up=[-a*s,-b*s,c]
 const crop=frameFit(ratio,1).film
 const first=36*crop/(phone?21.62:36*920/1672)
 // A little breathing room around the chassis, within the illuminated
 // footprint of the original wider Cycles projector.
 const last=(projector?Math.max(.336,.383*ratio):
  phone?Math.max(.404,.383*ratio):Math.min(.955,.48*ratio))/standoff
 const film=first*Math.pow(last/first,t)
 const sy=(phone?.31*ratio/crop:0)*(1-track)-.061*track
 return {eye,forward,right,up,film,ratio,sy}
}
export function monitorView(t,phone,ratio,pad=1){
 const v=monitorCamera(t,phone,ratio,pad!==1)
 const fx=2/(v.film*pad)
 return {...v,origin:v.eye,fx,fy:fx*ratio,sx:0,sy:v.sy/pad,near:.012,far:110}
}
// The source cameras and visibility survey keep their full gates.
// Give very tall displays a slightly narrower view within that coverage.
export function displayView(t,phone,ratio){
 const v=monitorView(t,phone,ratio)
 const zoom=phone?Math.pow(Math.max(1,.474/ratio),t):1
 v.fx*=zoom;v.fy*=zoom
 return v
}
