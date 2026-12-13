// A light, solid model for a tap before the full room has arrived. Camera,
// scale and material IDs match the high-resolution draw ranges.
import {proxyMesh} from './proxy.js'
import {parcels} from './parcels.js'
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
 const town=parcels()
 let lots=town.next()
 while(!lots.done){
  if(!offThread&&performance.now()-time>3){
   await new Promise(requestAnimationFrame)
   time=performance.now()
  }
  lots=town.next()
 }
 return {positions,indices,kinds,phone,blocks:lots.value,ranges:Array(4).fill([0,indices.length])}
}

// Some mobile WebKit versions convert an entire ImageBitmap to RGBA on
// the calling thread in texImage2D. Do the conversion here in short strips.
// Limit the scratch canvas to ~4 MB, even for a wide landscape atlas.
async function pixels(blob){
 const src=await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
 const {width,height}=src
 let tile
 try{
  const rows=Math.min(height,Math.max(1,Math.floor(1048576/width)))
  tile=new OffscreenCanvas(width,rows)
  const ctx=tile.getContext('2d',{willReadFrequently:true})
  if(!ctx)throw Error('Image conversion unavailable')
  const rgba=new Uint8Array(width*height*4)
  ctx.globalCompositeOperation='copy'
  for(let y=0;y<height;y+=rows){
   const n=Math.min(rows,height-y)
   ctx.drawImage(src,0,y,width,n,0,0,width,n)
   rgba.set(ctx.getImageData(0,0,width,n).data,y*width*4)
  }
  return {width,height,rgba}
 }finally{
  src.close?.()
  if(tile)tile.width=tile.height=0
 }
}
if(offThread&&typeof self!=='undefined')self.onmessage=async({data,ports})=>{
 const reply=ports?.[0]||self
 try{
  if(data.blob){
   const frame=await pixels(data.blob)
   reply.postMessage(frame,[frame.rgba.buffer])
  }else{
   const mesh=await assemble(data.bytes,data.phone)
   reply.postMessage(mesh,[mesh.positions.buffer,mesh.indices.buffer,mesh.kinds.buffer,...mesh.blocks.map(b=>b.buffer)])
  }
 }catch{reply.postMessage(null)}
}
