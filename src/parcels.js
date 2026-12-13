// Extend the streets in block.py out through the basin. The inner parcels
// come from the same physical model as the pool, on 68 x 80 metre centres.
// Build a small, deterministic set of roof volumes and fixtures in the worker.
export function* parcels(){
 const roofs=[],bulbs=[]
 let seed=382029
 function r(){return (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296}
 const white=[1,.942,.79],tungsten=[1,.82,.59],blue=[.684,.898,.93],green=[.568,.884,.803]
 function source(x,y,z,power,tint,size){
  bulbs.push(x,y,z,size,...tint,power)
 }
 function street(x,y,vertical,major,local){
  const n=major?7:3+Math.floor(r()*3)
  const occupancy=r(),c=r()
  const tone=c<.42?white:c<.7?tungsten:c<.9?blue:green
  const place=(lateral,t,high,p,k,w)=>source(...(vertical?[x+lateral,y+t]:[x+t,y+lateral]),high,p,k,w)
  if(!local){
   for(let j=0;j<n;j++){
    const t=((j+.28+.44*r())/n-.5)*(vertical?77:64)
    const u=(vertical?3.36:4.37)*(r()>.54?1:-1)
    if(!major&&r()>.26+occupancy)continue
    const power=(.44+.67*r())*(major?1.37:.84)
    place(u,t,7.2,power,tone,.69+r()*.63)
    if(r()<.4)place(u*.63,t+1.1,6.94,power*.37,tone,.77)
   }
  }
  if(local||(!major&&r()>.23))return
  for(let j=0;j<(major?5:1);j++){
   if(r()>.32+occupancy*.6)continue
   const t=(r()-.5)*57,u=(r()<.5?-1:1)*(1.4+.62*r())
   const a=r()<.6?white:blue
   for(const sign of [-1,1])place(u+sign*.69,t,.63,.36+.37*r(),a,.57)
   if(r()<.48)place(u,t+(u<0?-4:4),.68,.43,[1,.251,.075],.58)
  }
 }
 // The two streets bounding the courtyard. These coordinates are shared
 // with the modeled mast arms, including the missing pole by the driveway.
 for(const y of [-29,51])for(let x=-122;x<=152;x+=21)for(const side of [-1,1]){
  const p=x+5.3*side
  if(y===-29&&Math.abs(p-15)<4||[-104,-36,32,100].some(t=>Math.abs(p-t)<6.1))continue
  // Place the glare just outside the luminaire. The metal cap
  // still occludes a more distant lamp behind the pole.
  source(p,y+4.44*side,7.48,.88+.34*r(),r()<.24?green:r()<.7?white:tungsten,.90)
 }
 for(let iy=-9;iy<=33;iy++){
  for(let ix=-25;ix<=15;ix++){
   const x=68*ix-2,y=80*iy+11,range=Math.hypot(x,y)
   if(range>2630||x>900-y*.24||x< -870-y*.54||range>1270&&y<0)continue
   const arterial=iy===-2||iy===4||iy===10||iy===19||iy===26
   const avenue=ix===-2||ix===-6||ix===-11||ix===-17||ix===5
   street(x-34,y,true,avenue,Math.abs(x-34)<48&&Math.abs(y)<85)
   street(x,y-40,false,arterial,Math.abs(x)<139&&Math.abs(y-40)<70)
   if(range<110)continue
   const near=range<510
   const count=near?3:range<940?2:1
   const stepX=55/count,stepY=64/count
   const shops=arterial||avenue||r()<.12
   const zone=.56+.38*r()+.16*Math.sin(x*.02+y*.01)
   for(let a=0;a<count;a++)for(let b=0;b<count;b++){
    if(r()<.1)continue
    const px=x+stepX*(a+.5-count*.5)+1.4*r()-.7,py=y+stepY*(b+.5-count*.5)+1.3*r()-.65
    const w=stepX*(.57+.36*r()),l=stepY*(.55+.39*r())
    const levels=1+Math.floor(r()*(shops?3.45:2.75))+(r()<.036&&range>260?3:0)
    const h=levels*2.83+.36+.48*r(),t=zone*(.32+.85*r())
    roofs.push(px,py,w,l,h,t,r(),r())
    if(near){
     // Stair enclosures, a setback wing and a pair of rooftop units.
     // Offset the service area so it does not form another visible grid.
     const u=r()-.5,v=r()-.5
     if(r()<.67)roofs.push(px+u*.69*w,py+v*.55*l,w*(.16+.18*r()),l*.23,h+1.25,t*1.19,r(),r())
     if(r()<.45)roofs.push(px-.38*w,py-v*.28*l,w*.42,l*.56,h*(.73+.37*r()),t*.76,r(),r())
     if(range<335&&r()<.5){
      for(let j=0;j<2;j++)roofs.push(px+(.08+j*.136)*w,py-.21*l,w*.084,1.1,h+.61,t*1.54,r(),r())
     }
    }
    if(r()<(shops?.89:.55)){
     const count=r()<.3?2:1
     const tint=r()<.28?tungsten:r()<.71?white:blue
     const high=1.71+Math.floor(r()*levels)*2.83
     for(let p=0;p<count;p++)
      source(px+(r()-.5)*w*.79,py-l*.5-.18,high,(.25+.57*r())*zone,tint,r()+.55)
    }
    if(near&&r()<.3)source(px+.48*w,py-l*.5-1.2,3.73,.31*r()+.174,r()<.51?green:white,.77)
   }
  }
  yield
 }
 return [new Float32Array(roofs),new Float32Array(bulbs)]
}
