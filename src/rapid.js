// The same small position stream feeds the resting views, pool reflection
// and both terminal tracks. Decoding once also covers screen rotation.
export async function rapidMesh(bytes,checkpoint){
 let raw=bytes instanceof Uint8Array?new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength):new Uint8Array(bytes)
 if(raw[0]===31&&raw[1]===139){
  const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
  raw=new Uint8Array(await new Response(stream).arrayBuffer())
 }
 if(checkpoint)await checkpoint()
 function invalid(){throw Error('Invalid compact courtyard')}
 if(raw.byteLength<36)invalid()
 const header=new DataView(raw.buffer,raw.byteOffset,36)
 const word=i=>header.getUint32(4*i,true)
 const n=word(1),f=word(2),scale=word(3),first=word(4),late=word(5)
 if(word(0)!==0x31585052||!n||!f||!scale||n+f>1000000||late<first||late>f-2016||raw.length<36+n*5+f*3)invalid()
 const positions=new Float32Array(n*3),indices=new Uint32Array(f*3)
 let ptr=36
 function delta(){
  let b=raw[ptr++],code=b&127,shift=7
  while(b&128){
   if(shift>28)invalid()
   b=raw[ptr++];code|=(b&127)<<shift;shift+=7
  }
  return (code>>>1)^-(code&1)
 }
 let x=0,y=0,z=0
 for(let j=0;j<n*3;j+=3){
  positions[j]=(x+=delta())/scale
  positions[j+1]=(y+=delta())/scale
  positions[j+2]=(z+=delta())/scale
 }
 let next=0
 for(let j=0;j<f*3;j++){
  const v=next-delta()
  if(v<0||v>=n)invalid()
  indices[j]=v
  if(v>=next)next=v+1
 }
 // Octahedral normals. The centre and all six principal axes are exact.
 const table=new Int8Array(225*3)
 for(let j=0;j<225;j++){
  let a=j%15-7,b=(j/15|0)-7,c=7-Math.abs(a)-Math.abs(b)
  if(c<0){
   const t=a
   a=Math.sign(a)*(7-Math.abs(b))
   b=Math.sign(b)*(7-Math.abs(t))
  }
  const k=127/Math.hypot(a,b,c)
  table[j*3]=Math.round(a*k);table[j*3+1]=Math.round(b*k);table[j*3+2]=Math.round(c*k)
 }
 const kind=raw.slice(ptr,ptr+n),normals=new Int8Array(3*n),surface=new Uint8Array(3*n)
 ptr+=n
 let src=ptr+n
 for(let i=0;i<n;i++){
  const k=kind[i],j=3*i,v=3*raw[ptr++]
  if(k>19||k===17||v>=675)invalid()
  normals[j]=table[v];normals[j+1]=table[v+1];normals[j+2]=table[v+2]
  if(k===4||k===5){
   surface[j]=raw[src++];surface[j+1]=raw[src++];surface[j+2]=raw[src++]
  }else{
   surface[j]=66;surface[j+1]=59;surface[j+2]=51
  }
 }
 const len=Math.ceil(f/8)
 if(src+len*3!==raw.length)invalid()
 const fixed=[0,1,2].map(i=>{
  const size=word(6+i),start=src+i*len
  if(!size||size>f)invalid()
  return {size,bits:raw.slice(start,start+len)}
 })
 const ranges=[first,late].map(k=>[3*k,3*(f-k)])
 return {positions,indices,normals,kind,surface,fixed,ranges,scale,parts:1}
}
