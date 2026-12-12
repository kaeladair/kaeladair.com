// Vertex positions and materials stay in the original GPU buffers. Sort once
// by angular cell. A change of view then selects ranges of one immutable index.
const header=48,magic=0x31564b4c
function invalid(){throw Error('Mismatched look-around geometry')}
export function lookSignature(p,f,kind){
 const bits=new Uint32Array(p.buffer,p.byteOffset,p.length)
 let h=0
 for(let i=0;i<bits.length;i+=61)h=Math.imul(h^bits[i],16777619)
 for(let i=0;i<f.length;i+=61)h=Math.imul(h^f[i],16777619)
 for(let i=0;i<kind.length;i+=31)h=Math.imul(h^kind[i],16777619)
 return h>>>0
}

// Morton order reduces the number of noncontiguous draw ranges.
function spread(x){x=(x|(x<<2))&51;return (x|(x<<1))&85}
export async function lookMesh(positions,indices,kind,stationId,bytes){
 let bits=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes)
 if(bits[0]===31&&bits[1]===139){
  const zip=new Blob([bits]).stream().pipeThrough(new DecompressionStream('gzip'))
  bits=new Uint8Array(await new Response(zip).arrayBuffer())
 }
 if(bits.length<header)invalid()
 const meta=new DataView(bits.buffer,bits.byteOffset,header)
 const word=i=>meta.getUint32(4*i,true)
 const n=word(1),nv=word(2),used=word(4)
 if(word(0)!==magic||n*3!==indices.length||nv*3!==positions.length||kind.length!==nv||
    word(3)!==stationId||!used||used>n||bits.length!==header+Math.ceil(n/8)||
    word(5)!==lookSignature(positions,indices,kind))invalid()
 const ox=meta.getFloat64(24,true),oy=meta.getFloat64(32,true),oz=meta.getFloat64(40,true)
 const p=positions,f=indices
 const bins=6*(256+16)+1
 const counts=new Uint32Array(bins),offset=new Uint32Array(bins+1)
 const bounds=new Float64Array(6*bins).fill(-Infinity)
 const order=new Uint32Array(used),cell=new Uint16Array(used)
 let cursor=0
 for(let byte=header;byte<bits.length;byte++){
  let mask=bits[byte]
  while(mask){
   const id=((byte-header)<<3)+31-Math.clz32(mask&-mask)
   mask&=mask-1
   const j=3*id,i=3*f[j],k=3*f[j+1],l=3*f[j+2],type=kind[f[j]]
   if(id>=n||type===17)invalid()
   const ax=p[i]-ox,ay=p[i+1]-oy,az=p[i+2]-oz
   const bx=p[k]-ox,by=p[k+1]-oy,bz=p[k+2]-oz
   const cx=p[l]-ox,cy=p[l+1]-oy,cz=p[l+2]-oz
   const x=(ax+bx+cx)/3,y=(ay+by+cy)/3,z=(az+bz+cz)/3
   const X=Math.abs(x),Y=Math.abs(y),Z=Math.abs(z)
   const scale=1/Math.max(X,Y,Z,1e-7)
   // A single positive scale for all three vertices preserves homogeneous
   // side-plane tests and convex combinations. Include the full wind envelope.
   const r=type===2?.116:type===4?.018:type===5?.016:.00003
   const x0=(Math.min(ax,bx,cx)-r)*scale,x1=(Math.max(ax,bx,cx)+r)*scale
   const y0=(Math.min(ay,by,cy)-r)*scale,y1=(Math.max(ay,by,cy)+r)*scale
   const z0=(Math.min(az,bz,cz)-r)*scale,z1=(Math.max(az,bz,cz)+r)*scale
   const size=Math.max(x1-x0,y1-y0,z1-z0)
   let key=bins-1
   if(size<.7){
    const side=X>=Y&&X>=Z?(x<0?1:0):Y>=Z?(y<0?3:2):(z<0?5:4)
    const u=side<2?y:side<4?z:x,v=side<2?z:side<4?x:y
    const a=Math.min(15,(8+8*u*scale)|0),b=Math.min(15,(8+8*v*scale)|0)
    const tile=spread(a)+2*spread(b)
    key=size<.14?side*256+tile:1536+side*16+(tile>>4)
   }
   const q=6*key
   bounds[q]=Math.max(bounds[q],-x0);bounds[q+3]=Math.max(bounds[q+3],x1)
   bounds[q+1]=Math.max(bounds[q+1],-y0);bounds[q+4]=Math.max(bounds[q+4],y1)
   bounds[q+2]=Math.max(bounds[q+2],-z0);bounds[q+5]=Math.max(bounds[q+5],z1)
   counts[key]+=3;order[cursor]=j;cell[cursor++]=key
  }
 }
 if(cursor!==used)invalid()
 const out=new Uint32Array(used*3)
 for(let i=0;i<bins;i++)offset[i+1]=offset[i]+counts[i]
 counts.set(offset.subarray(0,bins))
 for(let i=0;i<used;i++){
  const bucket=cell[i],src=order[i],j=counts[bucket]
  out[j]=f[src];out[j+1]=f[src+1];out[j+2]=f[src+2]
  counts[bucket]=j+3
 }
 // Discard empty cells before playback. Only side planes are required
 // because the eye is fixed and near/far clipping remains on the GPU.
 const ids=[]
 for(let i=0;i<bins;i++)if(offset[i]<offset[i+1])ids.push(i)
 function outside(q,x,y,z){
  return (x>=0?x*bounds[q+3]:-x*bounds[q])+
         (y>=0?y*bounds[q+4]:-y*bounds[q+1])+
         (z>=0?z*bounds[q+5]:-z*bounds[q+2])<-.00001
 }
 function ranges(m){
  const list=[]
  let start=-1,end=0
  for(let i=0;i<ids.length;i++){
   const k=ids[i],q=6*k
   if(outside(q,m[3]+m[0],m[7]+m[4],m[11]+m[8])||
      outside(q,m[3]-m[0],m[7]-m[4],m[11]-m[8])||
      outside(q,m[3]+m[1],m[7]+m[5],m[11]+m[9])||
      outside(q,m[3]-m[1],m[7]-m[5],m[11]-m[9]))continue
   if(start<0||offset[k]-end>240){
    if(start>=0)list.push([start,end-start])
    start=offset[k]
   }
   end=offset[k+1]
  }
  if(start>=0)list.push([start,end-start])
  return list
 }
 return {indices:out,ranges}
}
