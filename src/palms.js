import {priority} from './priority.js'

// Reproduce the Blender foliage stream exactly. The offsets advance past
// earlier random draws for the garden beds and street trees respectively.
function stream(seed,skip){
 const m=new Uint32Array(624)
 const mul=(i,n)=>Math.imul(m[i]^m[i]>>>30,n)
 m[0]=19650218
 for(let i=1;i<624;i++)m[i]=mul(i-1,1812433253)+i
 let i=1
 for(let j=0;j<1247;j++){
  m[i]=(m[i]^mul(i-1,j<624?1664525:1566083941))+(j<624?seed:-i)
  if(++i===624){m[0]=m[623];i=1}
 }
 m[0]=0x80000000
 i=624
 function next(){
  if(i===624){
   for(i=0;i<624;i++){
    const y=m[i]&0x80000000|m[(i+1)%624]&0x7fffffff
    m[i]=m[(i+397)%624]^y>>>1^((y&1)*0x9908b0df)
   }
   i=0
  }
  let r=m[i++]
  r^=r>>>11;r^=r<<7&0x9d2c5680;r^=r<<15&0xefc60000
  return (r^r>>>18)>>>0
 }
 while(skip--)next()
 return next
}

// All 17 trees follow the recorded procedural parameters. More segments
// survive on the fronds that break the silhouette in either camera.
// Iterate one tree at a time if this runs on the UI thread. The final
// iterator result is the mesh. No WebGL or browser objects are required.
export function* palmSteps(){
 const {cos,sin,abs,max,exp,sqrt}=Math,tau=2*Math.PI
 let word,bit=0
 const mask=atob(priority)
 const keep=()=>{const i=bit++;return (mask.charCodeAt(i>>3)>>(i&7))&1}
 const value=()=>(word()>>>5)/134217728+(word()>>>6)/9007199254740992
 const pick=n=>{let v;do{v=word()>>>(n===3?30:29)}while(v>=n);return v}
 const positions=new Float32Array(48657*3),indices=new Uint32Array(37700*3)
 let v=0,f=0
 function vertex(x,y,z){
  positions[v*3]=x;positions[v*3+1]=y;positions[v*3+2]=z
  return v++
 }
 function tri(a,b,c){
  indices[f++]=a;indices[f++]=b;indices[f++]=c
 }
 function quad(a,b,c,d){tri(a,b,c);tri(a,c,d)}
 function tree(x,y,z,k,drift,scar=0){
  const grade=scar ? .021 : -.122
  for(let j=0;j<=11;j++){
   const t=(j<=1?j:j>=10?j+7:2*j-2)/18
   const r=k*(.154+.12*exp(-20*t)+.058*exp(-23*(1-t))+.007*sin(48*t))*1.070
   const base=v
   for(let a=0;a<6;a++){
    const angle=tau*a/6
    vertex(x+drift*(t*t-1)+cos(angle)*r,y+.6*drift*sin(t*Math.PI)+sin(angle)*r,j?z*t:grade)
    const p=base+a,q=base+(a+1)%6
    if(j)quad(p-6,q-6,q,p)
   }
  }
  for(let i=0;i<33;i++){
   const yaw=2.4*i+value()*.76-.38,A=cos(yaw),B=sin(yaw)
   const pitch=1.39-.078*i+value()*.2-.1,U=cos(pitch),V=sin(pitch)
   const stem=(.57+value()*.4)*k,H=z-.012*k*i
   const X=x+A*U*stem,Y=y+B*U*stem,Z=H+V*stem
   const ax=-.38,ay=.925,az=.28
   const u=ay*V-az*B*U,r=az*A*U-ax*V,m=ax*B*U-ay*A*U
   const w=.023*k/sqrt(u*u+r*r+m*m)
   const start=v
   vertex(x-w*u,y-w*r,H-w*m)
   vertex(x+w*u,y+w*r,H+w*m)
   vertex(X-w*u,Y-w*r,Z-w*m)
   vertex(X+w*u,Y+w*r,Z+w*m)
   quad(start,start+1,start+3,start+2)
   const count=14+pick(7),span=.91+value()*.48,reach=(.8+value()*.41)*k
   const root=vertex(X,Y,Z)
   for(let j=0;j<count;j++){
    const angle=span*((2*j+1)/count-1),C=cos(angle),S=sin(angle)
    const length=reach*(.8+value()*.29)*(1-.14*angle*angle)
    const droop=.23+.46*value()+max(0,-pitch)*.31,side=(value()*.26-.13)*k
    const last=1+keep()
    for(let s=0;s<=last;s++){
     const t=s===last ? 1 : last===1 ? .624 : s ? .836 : .547
     // Offset the intermediate ribs slightly to follow the original
     // cubic droop after reducing the number of samples on each blade.
     const tt=t*t,delta=s===last ? 0 : last===1 ? .093 : s ? .023 : .014
     const width=span/count*length*t*(1.07-.55*t-.31*tt*tt)*(last===2?(s?1.16:1.14):1.26)
     const rib=k*.012*(2*(j&1)-1)*(1-.8*t)
     const idx=v
     for(let q=s===last?0:-1;q<=1;q+=2){
      const along=t*length,turn=side*(tt*tt-1.4*delta)+q*width
      const u=C*along-S*turn,r=C*turn+S*along
      const down=k*(.12*(tt-.48*delta)+.19*t*abs(angle))+q*rib,h=u*U+down*V
      vertex(X+A*h-B*r,Y+B*h+A*r,Z+u*V-down*U-length*droop*(tt*t-delta))
     }
     if(!s)tri(root,idx+1,idx)
     else if(s===last)tri(idx-2,idx-1,idx)
     else quad(idx-2,idx-1,idx+1,idx)
    }
   }
   pick(5)
  }
  for(let j=0;j<3;j++){
   for(let i=0;i<46;i++){
    const yaw=value()*tau,A=cos(yaw),B=sin(yaw)
    const width=(.061+.157*value())*k,out=(.14+.37*value())*k,length=(.76+.63*value())*k
    if(!keep())continue
    for(let s=0;s<3;s++){
     const t=s*.5,r=.255*k+out*sin(Math.PI*t*.92),h=width*(1-t*t)
     const q=vertex(x+A*r-B*h,y+B*r+A*h,z-t*length)
     if(s<2)vertex(x+A*r+B*h,y+B*r-A*h,z-t*length)
     if(s===1)quad(q-2,q-1,q+1,q)
     if(s===2)tri(q-2,q-1,q)
    }
   }
   pick(3)
  }
 }
 word=stream(661,0)
 yield tree(-30.968,17.714,15.5,1.04,-2.31)
 yield tree(-30.186,22.88,18.4,1.24,-1.977)
 yield tree(-31.36,13.703,12.823,.895,-2.178)
 yield tree(-25.322,22.879,16.4,.8,.61)
 word=stream(9021,13464)
 yield tree(-12.552,-4.54,11.32,1.18,-.642,1)
 yield tree(-4.078,-5.724,13.7,.985,-1.54,1)
 yield tree(-14.865,1.275,8.59,.907,-.133,1)
 yield tree(5.332,-.714,9.83,.793,-.35,1)
 yield tree(-17.513,14.14,21.15,1.146,-.925)
 yield tree(-20.609,14.366,28.76,1.205,-1.34)
 yield tree(-16.766,18.928,17.436,.927,-.82)
 yield tree(-23.5,15.296,15.51,.83,-.473)
 word=stream(4121,27960)
 yield tree(-24.131,-20.517,16,.99,.884)
 yield tree(-5.912,-20.598,11.486,.847,-.714)
 yield tree(19.118,-20.312,15.36,1.02,-.931)
 yield tree(23.122,-20.406,12.376,.844,.745)
 tree(23.941,8.07,13.09,.991,-.524)
 return {positions,indices}
}

// Synchronous convenience for workers or loading before navigation.
export function palms(){
 const build=palmSteps()
 let step
 do{step=build.next()}while(!step.done)
 return step.value
}
