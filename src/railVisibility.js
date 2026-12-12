// The shader still receives the original vertices and normals. A distance
// change selects immutable draw ranges, with no per-frame buffer updates.
import {config,restBits,labels} from './railData.js'

async function decode(text){
 const raw=atob(text),packed=new Uint8Array(raw.length)
 for(let i=0;i<raw.length;i++)packed[i]=raw.charCodeAt(i)
 const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
 return new Uint8Array(await new Response(stream).arrayBuffer())
}
function matches(geometry){
 const f=geometry.index.array,p=geometry.attributes.position.array
 if(f.length!==3*config.n||p.length!==3*config.nv)return false
 const words=new Int32Array(p.buffer,p.byteOffset,p.length)
 let sig=0
 for(let i=0;i<f.length;i++)sig=Math.imul(sig^f[i],16777619)
 for(let i=0;i<words.length;i++)sig=Math.imul(sig^words[i],16777619)
 return sig===config.sig
}
function view(geo,attr,groups){
 const g=new geo.constructor()
 for(const [name,a] of Object.entries(geo.attributes))g.setAttribute(name,a)
 g.setIndex(attr)
 g.boundingSphere=geo.boundingSphere
 for(const [start,count] of groups)g.addGroup(start,count,0)
 return g
}
function restIndex(geo,mask,count){
 const input=geo.index.array,out=new Uint32Array(count*3)
 let j=0
 for(let i=0;i<mask.length;i++){
  let bits=mask[i]
  while(bits){
   const low=bits&-bits
   const q=((i<<3)+31-Math.clz32(low))*3
   out[j++]=input[q];out[j++]=input[q+1];out[j++]=input[q+2]
   bits^=low
  }
 }
 if(j!==count*3)throw Error('Rest index mismatch')
 return view(geo,new geo.index.constructor(out,1),[[0,j]])
}
export async function railVisibility(geo,restOnly=false){
 const full=view(geo,geo.index,[[0,geo.index.count]])
 const fallback={moving:()=>full,rest:()=>full,valid:false}
 if(restOnly&&geo.index.count===config.n*3&&geo.attributes.position.count===config.nv){
  const bits=await Promise.all(restBits.map(decode))
  return {valid:true,rest:phone=>restIndex(geo,bits[+phone],config.rest[+phone]),moving:()=>full}
 }
 if(!matches(geo))return fallback
 const [groups,landscape,portrait]=await Promise.all([decode(labels),...restBits.map(decode)])
 if(groups.length!==config.n||landscape.length!==Math.ceil(config.n/8)||portrait.length!==landscape.length)return fallback
 const positions=new Uint32Array(config.counts.length)
 let length=0
 for(let id=1;id<positions.length;id++){
  positions[id]=length
  length+=config.counts[id]*3
 }
 const input=geo.index.array,out=new Uint32Array(length)
 for(let t=0;t<groups.length;t++){
  const g=groups[t]
  if(!g)continue
  const q=positions[g],i=3*t
  out[q]=input[i];out[q+1]=input[i+1];out[q+2]=input[i+2]
  positions[g]=q+3
 }
 const attr=new geo.index.constructor(out,1)
 const ranges=config.plan.map(plan=>view(geo,attr,plan))
 const bits=[landscape,portrait]
 return {
  valid:true,
  rest(phone){return restIndex(geo,bits[+phone],config.rest[+phone])},
  moving(d,phone){
   const b=config.bounds
   let i=0
   while(i<b.length&&d>b[i])i++
   if(i===b.length)return full
   return ranges[(phone?0:b.length)+i]
  }
 }
}
