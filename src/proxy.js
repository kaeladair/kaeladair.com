// Compact courtyard shell used while the complete survey is downloading.
export async function proxyMesh(bytes){
 let data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes)
 if(data[0]===31&&data[1]===139){
  const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
  data=new Uint8Array(await new Response(stream).arrayBuffer())
 }
 function invalid(){throw Error('Invalid approach geometry')}
 if(data.length<16)invalid()
 const header=new DataView(data.buffer,data.byteOffset,16)
 const nv=header.getUint32(4,true),nt=header.getUint32(8,true),scale=header.getUint32(12,true)
 if(header.getUint32(0,true)!==0x32585043||!nv||!nt||!scale||nv+nt>2000000||16+3*(nv+nt)>data.length)invalid()
 const positions=new Float32Array(nv*3),indices=new Uint32Array(nt*3)
 let ptr=16
 function delta(){
  let b=data[ptr++],word=b&127,shift=7
  while(b&128){
   if(shift>28)invalid()
   b=data[ptr++]
   word|=(b&127)<<shift
   shift+=7
  }
  return (word>>>1)^-(word&1)
 }
 let x=0,y=0,z=0
 for(let i=0;i<positions.length;i+=3){
  positions[i]=(x+=delta())/scale
  positions[i+1]=(y+=delta())/scale
  positions[i+2]=(z+=delta())/scale
 }
 let next=0
 for(let j=0;j<indices.length;j++){
  const value=next-delta()
  if(value<0||value>=nv)invalid()
  next=Math.max(next,value+1)
  indices[j]=value
 }
 if(ptr!==data.length)invalid()
 return {positions,indices,ranges:Array.from({length:4},()=>[0,indices.length])}
}
