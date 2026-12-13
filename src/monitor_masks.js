// Static terminal track. At u=.375 both ranges contain every surface
// visible from either one. The middle block is drawn in both passes.
const header=48
function invalid(){throw Error('Unmatched monitor geometry')}
export function monitorSignature(positions,indices,kind){
 const bits=new Uint32Array(positions.buffer,positions.byteOffset,positions.length)
 let sign=0
 for(let i=0;i<indices.length;i+=61)sign=Math.imul(sign^indices[i],16777619)
 for(let i=0;i<bits.length;i+=61)sign=Math.imul(sign^bits[i],16777619)
 for(let i=0;i<kind.length;i+=31)sign=Math.imul(sign^kind[i],16777619)
 return sign>>>0
}
export async function monitorMesh(positions,indices,kind,normals,phone,data,checkpoint){
 if(!data?.byteLength)invalid()
 let mask=data instanceof Uint8Array?data:new Uint8Array(data)
 if(mask[0]===31&&mask[1]===139){
  const stream=new Blob([mask]).stream().pipeThrough(new DecompressionStream('gzip'))
  mask=new Uint8Array(await new Response(stream).arrayBuffer())
 }
 if(checkpoint)await checkpoint()
 if(mask.length<header)invalid()
 const meta=new DataView(mask.buffer,mask.byteOffset,header)
 const word=i=>meta.getUint32(i*4,true)
 const triangles=word(1),nv=word(2),verts=word(4)
 const a=word(6)*3,b=a+word(7)*3,c=b+word(8)*3
 if(word(0)!==0x324d544b||indices.length!==3*triangles||positions.length!==3*nv||
    normals.length!==positions.length||kind.length!==nv||word(3)!==+phone||
    !verts||verts>nv||!a||b<=a||c<b||c>indices.length||
    mask.length!==header+Math.ceil(triangles/4)||
    monitorSignature(positions,indices,kind)!==word(5))invalid()
 const xyz=new Float32Array(3*verts),normal=new Int8Array(3*verts)
 const types=new Uint8Array(verts),faces=new Uint32Array(c)
 const remap=new Uint32Array(nv)
 let count=0
 function vertex(i){
  const old=remap[i]
  if(old)return old-1
  const j=i*3,k=count*3
  xyz[k]=positions[j];xyz[k+1]=positions[j+1];xyz[k+2]=positions[j+2]
  normal[k]=normals[j];normal[k+1]=normals[j+1];normal[k+2]=normals[j+2]
  types[count]=kind[i]
  remap[i]=count+1
  return count++
 }
 const offset=new Uint32Array([0,0,b,a])
 let glass=0
 function remapRange(first,end){
  for(let i=first;i<end;i++){
   const tag=(mask[header+(i>>2)]>>(2*(i&3)))&3
   if(!tag)continue
   const j=3*i,q=offset[tag],type=kind[indices[j]]
   if(type===17||(type===3&&tag!==3))invalid()
   if(type===3)glass++
   faces[q]=vertex(indices[j]);faces[q+1]=vertex(indices[j+1]);faces[q+2]=vertex(indices[j+2])
   offset[tag]+=3
  }
 }
 // Keep the hot loop synchronous. Embedded WebViews without worker WebGL
 // yield to input through the engine's existing navigation barrier.
 if(!checkpoint)remapRange(0,triangles)
 else{
  let start=performance.now()
  for(let i=0;i<triangles;i+=32768){
   remapRange(i,Math.min(i+32768,triangles))
   if(i+32768<triangles&&performance.now()-start>=4){
    await checkpoint()
    start=performance.now()
   }
  }
 }
 if(count!==verts||offset[1]!==a||offset[3]!==b||offset[2]!==c||glass!==word(9))invalid()
 return {positions:xyz,indices:faces,kind:types,normals:normal,ranges:[[0,b],[a,c-a]]}
}
