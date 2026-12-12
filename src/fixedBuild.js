// Build only. Keep both lenses in one download so rotating a phone never
// requires another geometry fetch. All face and vertex maps are stable.
import assert from 'node:assert/strict'
import {gunzipSync,gzipSync} from 'node:zlib'
import {decodeCompact} from './compact.js'
import {monitorSignature} from './monitor_masks.js'

function gzip(bytes){
 const packed=gzipSync(bytes,{level:9})
 // Keep version hashes identical on macOS and the Linux Pages runner.
 packed[9]=3
 return packed
}
function words(...values){
 const bytes=Buffer.alloc(values.length*4)
 values.forEach((v,i)=>bytes.writeUInt32LE(v,i*4))
 return bytes
}

// Same predictor and planar tag streams as production/compact.py. Large
// signed deltas use a low byte plus unsigned LEB128 for the remaining bits.
const threshold=192
function encodeDeltas(deltas){
 const tags=Buffer.allocUnsafe(deltas.length)
 const low=Buffer.allocUnsafe(deltas.length)
 const extra=Buffer.allocUnsafe(4*deltas.length)
 let a=0,b=0
 for(let i=0;i<deltas.length;i++){
  const delta=deltas[i]
  let code=((delta<<1)^(delta>>31))>>>0
  if(code<threshold){tags[i]=code;continue}
  code-=threshold
  low[a++]=code&255
  code=(code>>>8)+threshold
  if(code<255){tags[i]=code;continue}
  tags[i]=255
  code-=255
  while(code>=128){extra[b++]=(code&127)|128;code>>>=7}
  extra[b++]=code
 }
 return [tags,low.subarray(0,a),extra.subarray(0,b)]
}

function encodeMesh({positions,indices,normals,kind,surface,parts,scale}){
 const n=kind.length,faces=indices.length/3
 const xyz=new Int32Array(3*n),normal=Buffer.allocUnsafe(3*n)
 for(let axis=0;axis<3;axis++){
  let last=0,previous=0
  for(let v=0;v<n;v++){
   const k=v*3+axis,j=axis*n+v
   const value=Math.round(positions[k]*scale)
   xyz[j]=value-last
   last=value
   normal[j]=normals[k]-previous
   previous=normals[k]
  }
 }
 const topology=new Int32Array(indices.length)
 let a=0,b=0
 for(let t=0;t<faces;t++){
  const i=3*t
  topology[t]=indices[i]-a
  topology[faces+t]=indices[i+1]-b
  a=indices[i];b=indices[i+1]
  topology[2*faces+t]=indices[i+2]-b
 }
 const runs=Buffer.allocUnsafe(8*n)
 let end=0
 for(let v=0;v<n;v++){
  const j=v*3
  if(v+1<n&&kind[v]===kind[v+1]&&surface[j]===surface[j+3]&&
     surface[j+1]===surface[j+4]&&surface[j+2]===surface[j+5])continue
  runs.writeUInt32LE(v+1,end)
  runs[end+4]=kind[v]
  runs[end+5]=surface[j];runs[end+6]=surface[j+1];runs[end+7]=surface[j+2]
  end+=8
 }
 const pos=encodeDeltas(xyz),idx=encodeDeltas(topology)
 const header=words(0x32564743,n,indices.length,parts,scale,
  pos[1].length,pos[2].length,idx[1].length,idx[2].length,end/8,threshold)
 return Buffer.concat([header,...pos,...idx,normal,runs.subarray(0,end)])
}

function signature({positions,indices},stride){
 const bits=new Uint32Array(positions.buffer,positions.byteOffset,positions.length)
 let sig=0
 for(let i=0;i<indices.length;i+=stride)sig=Math.imul(sig^indices[i],16777619)
 for(let i=0;i<bits.length;i+=stride)sig=Math.imul(sig^bits[i],16777619)
 return sig>>>0
}

// Precision tags span two two-bit planes. Desk tags need one. Keep the
// existing bucket counts, glass count and local vertex count because even
// the least frequently used band participates in the union.
function readAuxiliary(data,files,projector){
 assert.equal(files.length,2)
 const count=data.indices.length/3,stride=Math.ceil(count/4)
 const prefix=projector?64:48,planes=projector?2:1
 const sig=projector?signature(data,61):monitorSignature(data.positions,data.indices,data.kind)
 return files.map((file,lens)=>{
  const raw=gunzipSync(file)
  assert.equal(raw.length,prefix+stride*planes)
  assert.equal(raw.readUInt32LE(0),projector?0x3243504b:0x324d544b)
  assert.equal(raw.readUInt32LE(4),count)
  assert.equal(raw.readUInt32LE(8),data.kind.length)
  assert.equal(raw.readUInt32LE(12),lens)
  assert.equal(raw.readUInt32LE(20),sig,'Stale camera mask')
  const tags=[]
  for(let i=0;i<planes;i++)tags.push(raw.subarray(prefix+i*stride,prefix+(i+1)*stride))
  return {header:raw.subarray(0,prefix),tags}
 })
}

function remapAuxiliary({header,tags},faces,nv,sig){
 const stride=Math.ceil(faces.length/4)
 const bytes=Buffer.alloc(header.length+stride*tags.length)
 header.copy(bytes)
 bytes.writeUInt32LE(faces.length,4)
 bytes.writeUInt32LE(nv,8)
 bytes.writeUInt32LE(sig,20)
 for(const [plane,source] of tags.entries()){
  const base=header.length+plane*stride
  for(let i=0;i<faces.length;i++){
   const t=faces[i],value=(source[t>>2]>>(2*(t&3)))&3
   bytes[base+(i>>2)]|=value<<(2*(i&3))
  }
 }
 return gzip(bytes)
}

function subset(data,faces){
 const {indices,positions,normals,surface,kind,parts,scale=16000}=data
 const map=new Uint32Array(kind.length)
 for(const t of faces){
  const i=3*t
  map[indices[i]]=map[indices[i+1]]=map[indices[i+2]]=1
 }
 let nv=0
 for(let v=0;v<map.length;v++)if(map[v])map[v]=++nv
 function copy(input,width){
  const output=new input.constructor(nv*width)
  let j=0
  for(let v=0;v<map.length;v++)if(map[v]){
   for(let k=0;k<width;k++)output[j++]=input[v*width+k]
  }
  return output
 }
 const compact=new Uint32Array(3*faces.length)
 let cursor=0
 for(const t of faces){
  for(let k=0;k<3;k++)compact[cursor++]=map[indices[3*t+k]]-1
 }
 return {positions:copy(positions,3),normals:copy(normals,3),surface:copy(surface,3),
  kind:copy(kind,1),indices:compact,parts,scale}
}

// CGF3 = five little-endian words, three dense one-bit masks, then a
// regular CGV2 stream. The whole payload is compressed once. The inner
// header may be unaligned, which the regular DataView decoder supports.
export async function fixedBuild(data,config,restBits,precision,desk){
 const n=data.indices.length/3
 assert.equal(config.n,n)
 assert.equal(config.nv,data.kind.length)
 assert.equal(signature(data,1),config.sig>>>0,'Stale stationary masks')
 const counts=[...config.rest,config.mirror]
 assert.equal(counts.length,3)
 assert.equal(restBits.length,3)
 const fixed=restBits.map(text=>{
  const bits=gunzipSync(Buffer.from(text,'base64'))
  assert.equal(bits.length,Math.ceil(n/8))
  return bits
 })
 const detail=readAuxiliary(data,precision,true)
 const terminal=readAuxiliary(data,desk,false)
 const planes=[...detail,...terminal].flatMap(file=>file.tags)
 const selected=new Uint32Array(n)
 let length=0
 for(let t=0;t<n;t++){
  const direct=(fixed[0][t>>3]|fixed[1][t>>3]|fixed[2][t>>3])&(1<<(t&7))
  let active=direct
  if(!active){
   const mask=3<<(2*(t&3))
   for(const plane of planes)if(plane[t>>2]&mask){active=1;break}
  }
  if(active)selected[length++]=t
 }
 const faces=selected.subarray(0,length)
 const bitsets=fixed.map((bits,lens)=>{
  const out=Buffer.alloc(Math.ceil(length/8))
  let total=0
  for(let i=0;i<length;i++){
   const t=faces[i]
   if(bits[t>>3]&(1<<(t&7))){out[i>>3]|=1<<(i&7);total++}
  }
  assert.equal(total,counts[lens],'Stationary mask count mismatch')
  return out
 })
 const filtered=subset(data,faces)
 const payload=encodeMesh(filtered)
 // Reject any loss of Float32 precision, signed normals or material runs
 // before emitting files, even if a future exporter uses another scale.
 const decoded=decodeCompact(payload)
 for(const name of ['positions','indices','kind','normals','surface','parts']){
  assert.deepEqual(decoded[name],filtered[name],'Lossy fixed mesh '+name)
 }
 const nv=filtered.kind.length
 const p=signature(filtered,61)
 const d=monitorSignature(filtered.positions,filtered.indices,filtered.kind)
 return {
  mesh:gzip(Buffer.concat([words(0x33464743,...counts,length),...bitsets,payload])),
  precision:detail.map(file=>remapAuxiliary(file,faces,nv,p)),
  desk:terminal.map(file=>remapAuxiliary(file,faces,nv,d))
 }
}
