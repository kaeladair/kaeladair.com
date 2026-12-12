// Lens and timing are shared between the DOM and the offscreen scene.
export const clamp=t=>Math.min(1,Math.max(0,t))
export const smooth=t=>clamp(t)**2*(3-2*clamp(t))
export function frameFit(width,height){
 const a=width/height
 const phone=a<1.24
 const film=phone?Math.min(1,a*2946/1360):Math.min(1,a*.75)
 return {a,phone,film}
}
export function optics(d,phone){
 const h=d*(.164+.488/(1+(d/126)**1.29))*(1-Math.exp(-d/4.6))
 const s=phone?d*1.12:d
 const lens=(phone?21.62:36*920/1672)*Math.pow(1+d/(44+.032*d),.48)*(phone?1+.55*d/(24+d):1)
 return {s,h,lens}
}
export const door=2410,entry=5.74
function perspectiveSpan(d,phone){
 const {s,h,lens}=optics(d,phone)
 return Math.hypot(s+3.8,h)*36/lens
}
export function findFrame(t,phone){
 const span=perspectiveSpan(door,phone),end=perspectiveSpan(0,phone)
 const stops=Math.log(span*entry/end)
 const zoom=Math.exp(stops*smooth(t))
 const want=span*entry/zoom
 if(zoom<entry)return {zoom,city:true,d:door}
 let lo=0,hi=door
 for(let i=0;i<25;i++){
  const mid=(hi+lo)/2
  if(perspectiveSpan(mid,phone)<want)lo=mid;else hi=mid
 }
 return {zoom,city:false,d:t>=1?0:(lo+hi)*.5}
}
