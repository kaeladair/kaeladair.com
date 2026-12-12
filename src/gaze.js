// Optical axis for a stationary camera, with world Z up. Positive yaw
// turns right. Keep the original sensor shifts until a pan has begun.
export function turn(lens,x,y){
 const f=lens.forward
 const yaw=Math.atan2(f[0],f[1])+x
 const pitch=Math.max(-1.49,Math.min(1.49,Math.asin(f[2])+y))
 const a=Math.sin(yaw),b=Math.cos(yaw),c=Math.cos(pitch),s=Math.sin(pitch)
 const drift=Math.min(1,Math.hypot(x,y)*1.45)
 return {...lens,forward:[a*c,b*c,s],right:[b,-a,0],up:[-a*s,-b*s,c],
  sy:lens.sy*(1-drift*drift*(3-2*drift))}
}

// Project all four corners of the cabinet, in case part of it is outside
// the viewport. Both portrait offsets and the tilt of the tube matter here.
export function cabinet(view,glass,w,h){
 const {eye,right,up,forward,film,sy}=view
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
 const dot=(p,q)=>p[0]*q[0]+p[1]*q[1]+p[2]*q[2]
 for(const side of [-1,1])for(const top of [-1,1]){
  const p=[glass[0]-eye[0]+side*.124+top*.008,
           glass[1]-eye[1]-side*.136+top*.007,
           glass[2]-eye[2]+top*.166-.014]
  const z=dot(p,forward)
  if(z<=.01)continue
  const k=w/(film*z),x=w*.5+dot(p,right)*k,y=(1+sy)*h*.5-dot(p,up)*k
  x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
 }
 if(x0>w||x1<0||y0>h||y1<0)return null
 return [(x0+x1)*.5,(y0+y1)*.5,x1-x0,y1-y0]
}
