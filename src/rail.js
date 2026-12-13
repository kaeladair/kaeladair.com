// Lens and timing are shared between the DOM and the offscreen scene.
export const clamp=t=>Math.min(1,Math.max(0,t))
export const smooth=t=>clamp(t)**2*(3-2*clamp(t))
export function frameFit(width,height){
 const a=width/height
 const phone=a<1.24
 const film=phone?Math.min(1,a*3900/1800):Math.min(1,a*.75)
 return {a,phone,film}
}
// A common clock for both crops. The log magnification reaches a single
// maximum rate around t=.425, then decelerates continuously. Both travel
// directions retain exactly the same camera poses and endpoints.
function gate(t){
 return t<=0?0:t>=1?1:t*t*t*(10+t*(6*t-15))
}
export function travelPhase(t){
 if(t<=0||t>=1)return t
 const x=Math.min(1,t/.26)
 return t+.056*x*x*(6+x*(3*x-8))-.068*gate((t-.42)/.48)+.012*gate((t-.8)/.2)
}

// Keep a late loader inside the optical portion. A linked skyline can
// follow the plate to 4.16x. An unlinked one stays inside the DOM view.
// The original clock is bounded so readiness can never cause a catch-up.
export function openingPace(t,dt,previous,waiting,sky){
 const edge=sky?.249:.16
 const cap=waiting?.88*Math.max(0,1-(t/edge)**2):1
 return Math.min(cap,previous+dt/340)
}

// The final pass uses one physical resolution, including in the last moving frame.
export function screenSize({width,height,dpr,lite}){
 const ratio=Math.min(Math.max(1,dpr),Math.sqrt((lite?1550000:7070000)/(width*height)))
 return [Math.max(2,Math.round(width*ratio)),Math.max(2,Math.round(height*ratio))]
}
export function optics(d,phone){
 const nominal=phone?d*1.12:d
 let s=nominal
 if(d>840&&d<=door){
  // Start physical travel from rest at the end of the optical zoom.
  // The integral of smoothstep makes position, speed and acceleration
  // continuous at both joins. Return to the calibrated rail by 840 m.
  const span=door-840,x=(door-d)/span,k=.375
  const u=x<k?x/k:(1-x)/(1-k)
  const ramp=u*u*u*(1-.5*u)
  const travel=x<k?k*(1+k)*ramp:x-k*(1-k)*ramp
  s=(door-span*travel)*(phone?1.12:1)
 }
 const h=.53*s
 // Compensate the focus-plane depth exactly, including the 3.8 m offset.
 const lens=(phone?21.62:36*920/1672)*Math.pow(1+d/(44+.032*d),.48)
  *(phone?1+.55*d/(24+d):1)*((s+3.8)/(nominal+3.8))
 return {s,h,lens,rise:(phone?.155:0)-h*lens/(36*(s+3.8))}
}
export const eye=[2.3131070727637235,-2.729308448338874,1.145]
export const distances=[0,.22,.62,1,1.45,2.9,5,8,12,17,23,32,45,65,97,146,224,340]
export function framing(mark,width,height,t){
 const {phone,a,film}=frameFit(width,height)
 const progress=smooth(t)
 const destination=phone?.155*a/film:0
 return {x:(mark.x/width-.5)*(1-progress),y:(.5-mark.y/height)*(1-progress)-destination*progress}
}
export const door=2410,entry=4.12
function perspectiveSpan(d,phone){
 const {s,lens}=optics(d,phone)
 return (s+3.8)*36/lens
}
export function findFrame(t,phone){
 const span=perspectiveSpan(door,phone),end=perspectiveSpan(0,phone)
 const stops=Math.log(span*entry/end)
 const zoom=Math.exp(stops*smooth(t))
 const want=span*entry/zoom
 if(zoom<entry)return {zoom,city:true,d:door}
 let lo=0,hi=door
 for(let i=0;i<42;i++){
  const mid=(hi+lo)/2
  if(perspectiveSpan(mid,phone)<want)lo=mid;else hi=mid
 }
 return {zoom,city:false,d:t>=1?0:(lo+hi)*.5}
}
