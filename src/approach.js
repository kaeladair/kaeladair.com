// A light, solid model for a tap before the full room has arrived. Camera,
// scale and material IDs match the high-resolution draw ranges.
import {proxyMesh} from './proxy.js'
import {palmSteps} from './palms.js'

const offThread=typeof document==='undefined'
export async function assemble(bytes,phone){
 const shell=await proxyMesh(bytes)
 const trees=palmSteps()
 let step=trees.next(),time=performance.now()
 while(!step.done){
  if(!offThread&&performance.now()-time>3){
   await new Promise(requestAnimationFrame)
   time=performance.now()
  }
  step=trees.next()
 }
 const foliage=step.value
 const positions=new Float32Array(shell.positions.length+foliage.positions.length)
 positions.set(shell.positions);positions.set(foliage.positions,shell.positions.length)
 const indices=new Uint32Array(shell.indices.length+foliage.indices.length)
 indices.set(shell.indices)
 const offset=shell.positions.length/3
 for(let i=0;i<foliage.indices.length;i++)indices[shell.indices.length+i]=foliage.indices[i]+offset
 const kinds=new Uint8Array(positions.length/3)
 kinds.fill(2,offset)
 return {positions,indices,kinds,phone,ranges:Array(4).fill([0,indices.length])}
}

if(offThread&&typeof self!=='undefined')self.onmessage=async({data})=>{
 try{
  const mesh=await assemble(data.bytes,data.phone)
  self.postMessage(mesh,[mesh.positions.buffer,mesh.indices.buffer,mesh.kinds.buffer])
 }catch{self.postMessage(null)}
}
