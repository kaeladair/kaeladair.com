// One bit per triangle and camera band. A pair of adjacent ranges can
// share the same index bytes without adding any draw calls.
const magic=0x3243504b,header=16
function reject(){throw Error('Unmatched precision geometry')}
function fingerprint(positions,indices){
 const words=new Uint32Array(positions.buffer,positions.byteOffset,positions.length)
 let signature=0
 for(let i=0;i<indices.length;i+=61)signature=Math.imul(signature^indices[i],16777619)
 for(let i=0;i<words.length;i+=61)signature=Math.imul(signature^words[i],16777619)
 return signature>>>0
}
export async function precisionMesh(positions,indices,phone,data,checkpoint,materials){
 if(!data?.byteLength)reject()
 let mask=data instanceof Uint8Array?data:new Uint8Array(data)
 if(mask[0]===31&&mask[1]===139){
  const stream=new Blob([mask]).stream().pipeThrough(new DecompressionStream('gzip'))
  mask=new Uint8Array(await new Response(stream).arrayBuffer())
 }
 if(checkpoint)await checkpoint()
 if(mask.byteLength<header*4)reject()
 const meta=new DataView(mask.buffer,mask.byteOffset,header*4)
 const word=i=>meta.getUint32(i*4,true)
 const n=word(1),verts=word(4),stride=Math.ceil(n/4)
 if(word(0)!==magic||indices.length!==n*3||positions.length!==word(2)*3||
    word(3)!==+phone||!verts||verts>word(2)||mask.length!==header*4+2*stride||
    word(5)!==fingerprint(positions,indices))reject()
 // Bucket order is A, AB, B, BC, C, CD, D. This lets the four bands
 // select consecutive indices and each triangle needs at most two slots.
 const offset=new Uint32Array(8),cursor=new Uint32Array(7)
 for(let i=0;i<7;i++){
  cursor[i]=offset[i]
  offset[i+1]=offset[i]+word(6+i)*3
  if(offset[i+1]>indices.length*2)reject()
 }
 const ranges=[[0,offset[2]],[offset[1],offset[4]-offset[1]],
  [offset[3],offset[6]-offset[3]],[offset[5],offset[7]-offset[5]]]
 const points=new Float32Array(3*verts),faces=new Uint32Array(offset[7])
 const kinds=new Uint8Array(verts)
 const remap=new Uint32Array(positions.length/3)
 let v=0
 function vertex(i){
  const old=remap[i]
  if(old)return old-1
  const j=3*i,k=3*v
  points[k]=positions[j];points[k+1]=positions[j+1];points[k+2]=positions[j+2]
  if(materials)kinds[v]=materials[i]
  remap[i]=v+1
  return v++
 }
 // Each nibble is a bucket number plus one, zero means no bucket.
 const slots=[0,1,3,2,5,81,4,82,7,113,115,114,6,97,116,98]
 const base=header*4
 for(let t=0;t<n;t++){
  const k=base+(t>>2),bit=2*(t&3)
  const tag=((mask[k]>>bit)&3)|(((mask[k+stride]>>bit)&3)<<2)
  if(!tag)continue
  const j=3*t,a=vertex(indices[j]),b=vertex(indices[j+1]),c=vertex(indices[j+2])
  let code=slots[tag]
  while(code){
   const id=(code&15)-1,start=cursor[id]
   faces[start]=a;faces[start+1]=b;faces[start+2]=c
   cursor[id]=start+3
   code>>=4
  }
 }
 if(v!==verts)reject()
 for(let i=0;i<7;i++)if(cursor[i]!==offset[i+1])reject()
 return {positions:points,indices:faces,kinds,ranges}
}
