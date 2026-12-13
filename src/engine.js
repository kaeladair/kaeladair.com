import {rapidMesh} from './rapid.js'
import {geometryFromCompact} from './compact.js'
import {BufferAttribute,BufferGeometry} from 'three'
import {readGeometry} from './geometry.js'
import {monitorMesh} from './monitor_masks.js'
import {precisionMesh} from './precision_masks.js'
import {createCourtyard} from './courtyard'
import {frameFit} from './rail'

const onWorker=typeof document==='undefined'
async function compressed(url){
 if(typeof createImageBitmap!=='function')return url
 const response=await fetch(url,{priority:'low'})
 if(!response.ok)throw Error('Unable to load lighting')
 return response.blob()
}
const decode=async data=>{
 if(typeof createImageBitmap==='function'){
  const bytes=typeof data==='string'?await compressed(data):data
  return createImageBitmap(bytes,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
 }
 const image=new Image()
 image.src=data
 await image.decode()
 return image
}
async function model(data){
 if(data instanceof Uint8Array)return data
 const response=await fetch(data,{priority:'high'})
 if(!response.ok)throw new Error('Unable to load geometry')
 return new Uint8Array(await response.arrayBuffer())
}
export async function engine({canvas,config,keys,mobile,city,geometry,peaks,beforeBuild,onDetail,onLight,maskSources,monitors,onComputer}){
 const pictures=[]
 let deskId=-1,requested=false,hot=-1,downloads
 let current=config,pending,deck=[],generation=0,lensVersion=0,resizeVersion=0
 const narrow=options=>+frameFit(options.width,options.height).phone
 async function photo(path){
  const batch=deck,img=await decode(path)
  // A sibling request may have failed while this one was decoding.
  if(batch===deck)batch.push(img)
  else img.close?.()
  return img
 }
 function photographs(id){
  if(mobile){
   const urls=id===2?mobile.slice(6,8):[mobile[id]]
   return Promise.all(urls.map((path,i)=>photo(path).catch(()=>photo(keys[id][i]))))
  }
  const sources=id!==2&&config.restOnly?keys[id].slice(0,1):keys[id]
  return Promise.all(sources.map(photo))
 }
 function release(){
  for(const image of deck)image.close?.()
  deck=[]
 }
 // On main-thread WebGL a network or decompression promise can resolve
 // after the visitor has already hit Home. Yield to input, then check the
 // camera again before unpacking geometry, building shaders or preparing
 // the desk. Worker builds stay independent of page navigation.
 const checkpoint=!onWorker&&beforeBuild?async()=>{
  await new Promise(resolve=>setTimeout(resolve,0))
  await beforeBuild()
 }:null
 // Mobile has one survey covering both lenses, both halves of the CRT
 // move and the pool reflection. It replaces the full mesh and all four
 // remapping files. The same GPU-ready arrays survive a rotation.
 const compact=mobile?.[8]
 let shared
 if(checkpoint&&!compact)await beforeBuild()
 const geometryRequest=model(compact||geometry).then(async bytes=>{
  if(!compact)return readGeometry(bytes,checkpoint)
  shared=await rapidMesh(bytes,checkpoint)
  return geometryFromCompact(shared,{BufferAttribute,BufferGeometry})
 })
 if(compact)onDetail=null
 const received=[]
 function coverage(phone){
  return received[+phone]??(received[+phone]=model(maskSources[+phone]))
 }
 if(onDetail)coverage(narrow(config)).catch(()=>{})
 function detail(geo,settings){
  const phone=!!narrow(settings),id=lensVersion
  const active=()=>id===lensVersion
  coverage(phone).then(bytes=>active()&&precisionMesh(geo.attributes.position.array,geo.index.array,phone,bytes,checkpoint,geo.attributes.kind.array))
    .then(data=>{if(data&&active())onDetail?.({...data,phone})}).catch(()=>{})
 }
 if(onDetail)geometryRequest.then(geo=>detail(geo,config)).catch(()=>{})
 const first=narrow(config)
 // Fetch the desk along with the room on small screens. Keep only the
 // compressed bytes until the relevant geometry and camera have arrived.
 if(mobile&&!globalThis.navigator?.connection?.saveData)preload()
 let view,geo
 try{
  const [model,source,base,pane]=await Promise.all([geometryRequest,config.restOnly?null:photo(city),photographs(first),photographs(2)])
  geo=model
  pictures[first]=base;pictures[2]=pane
  if(checkpoint)await checkpoint()
  else if(beforeBuild)await beforeBuild()
  view=await createCourtyard(canvas,geo,pictures,source,config,peaks,checkpoint)
 }finally{
  // initTexture and the first water reflection have submitted their pixels.
  // A truthy empty array marks the resident lens, whose GPU textures are
  // owned by projectors(). Source URLs remain intact for a fresh context.
  release();pictures[first]=[];pictures[2]=null
 }
 const gl=view.renderer.getContext()
 const attributes=geo.attributes
 const positions=attributes.position.array,indices=geo.index.array,kind=attributes.kind.array
 async function smallPictures(lens){
  const [packet,glass]=await Promise.all([compressed(mobile[lens+2]),compressed(mobile[lens+4])])
  const table=new DataView(await packet.slice(0,28).arrayBuffer())
  let offset=28
  const cells=[]
  for(let i=0;i<7;i++){
   const bytes=table.getUint32(i*4,true)
   if(bytes<32||bytes>packet.size-offset)throw Error('Invalid desk image')
   cells.push(packet.slice(offset,offset+=bytes,'image/webp'))
  }
  if(offset!==packet.size)throw Error('Incomplete desk')
  return [...cells,glass]
 }
 // An About tap can start requests for the desk. Keep them compressed
 // until the camera stops. The renderer takes ownership on warm().
 function preload(){
  const lens=narrow(current)
  if(!monitors||!onComputer||deskId===lens||downloads?.lens===lens)return
  const parts=monitors[lens]
  const original=()=>Promise.all(parts.slice(0,8).map(compressed))
  const files=mobile&&typeof createImageBitmap==='function'?smallPictures(lens).catch(original):original()
  const ready=Promise.all([compact?null:model(parts[8]),files])
  downloads={lens,ready}
  ready.catch(()=>{if(downloads?.ready===ready)downloads=null})
 }
 const describe=e=>String(e?.message??e).slice(0,220)
 async function warm(){
  requested=true
  const lens=narrow(current)
  if(!pictures[lens]||!monitors||!onComputer)return
  if(deskId===lens)return
  preload()
  const {ready}=downloads
  downloads=null
  const version=++generation
  deskId=lens
  const active=()=>version===generation&&narrow(current)===lens
  let batch
  try{
   const [bytes,files]=await ready
   if(!active())return
   const data=shared||await monitorMesh(positions,indices,kind,attributes.normal.array,!!lens,bytes,checkpoint)
   const gate=current.lite&&config.restOnly&&!onWorker&&beforeBuild
   if(gate)await gate()
   if(!active())return
   batch=view.beginMonitor(data,!!lens)
   for(let i=0;i<files.length;i++){
    let bitmap,upload
    try{bitmap=await decode(files[i])}
    catch(error){
     if(!mobile)throw error
     bitmap=await decode(monitors[lens][i])
    }
    try{
     // Home can be tapped during the previous decode.
     if(gate)await gate()
     if(!active())return
     upload=performance.now()
     batch.add(i,bitmap)
    }finally{bitmap.close?.()}
    // Leave room for interactive frames on browsers without worker WebGL.
    if(!onWorker){
     // Each asynchronous decode already gives input a turn. Only wait a
     // complete frame after a substantial upload on a main-thread phone.
     if(!compact||performance.now()-upload>4)await new Promise(requestAnimationFrame)
     if(checkpoint)await beforeBuild()
    }
   }
   if(!active())return
   if(!batch.stage())throw Error('Incomplete monitor setup')
   await presented()
   if(!active())return
   // Texture allocation and draw errors need not throw in WebGL. Validate
   // once after the existing GPU fence, before exposing the new projectors.
   // On failure the finally clause releases every uncommitted allocation.
   if(gl.isContextLost())throw Error('Monitor context lost')
   const error=gl.getError()
   if(error!==gl.NO_ERROR)throw Error('Monitor WebGL error 0x'+error.toString(16))
   if(!batch.finish())throw Error('Monitor setup cancelled')
   hot=lens
   onComputer(!!lens,true)
  }catch(error){
   if(active()){
    deskId=-1
    onComputer(!!lens,false,describe(error))
   }
  }finally{batch?.cancel()}
 }
 // Capture in the rendering task. Only a fully drawn frame may be used as
 // a projector, before the compositor recycles the drawing buffer.
 function sample(seconds){
  if(!onLight||!config.restOnly||!globalThis.createImageBitmap)return
  if(seconds!==undefined)view.draw(seconds)
  const id=resizeVersion
  createImageBitmap(canvas).then(img=>id===resizeVersion?onLight(img,seconds??0):img.close()).catch(()=>{})
 }
 sample()
 // There are only two lenses. Until the other one is decoded, the original
 // stays resident. Commit the most recent crop atomically, or release an
 // obsolete decode without ever touching the displayed projector.
 async function switchLens(id){
  try{
   const set=await photographs(id)
   if(narrow(current)!==id)return
   pictures[id]=set
   view.size(current)
   pictures[id]=[]
   pictures[1-id]=null
   deskId=hot=-1
  }catch(error){pictures[id]=null;if(narrow(current)===id)throw error}
  finally{pending=null;release()}
 }
 async function resize(next,pose){
  const id=narrow(next),version=++resizeVersion
  if(id!==narrow(current)){
   lensVersion++;generation++;deskId=hot
   if(onDetail)detail(geo,next)
  }
  current=next
  if(pictures[id])view.size(next)
  else await (pending??=switchLens(id))
  if(version===resizeVersion){
   // Resizing clears the surface. Restore once, at the active scene time,
   // so no frame at time zero reaches the compositor between two draws.
   if(!pose?.[2]?.monitor&&onLight&&config.restOnly&&globalThis.createImageBitmap)sample(pose?.[0]??0)
   else view.draw(...(pose??[0]))
   if(requested){
    if(hot===id)onComputer(!!id,true)
    warm()
   }
  }
 }
 // A submitted frame can still be several GPU frames away from display.
 // Keep exactly one submission in flight and never block the browser.
 function presented(){
  if(!gl.fenceSync||gl.isContextLost())return Promise.resolve()
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
  if(!fence)return Promise.resolve()
  gl.flush()
  const until=performance.now()+4000
  return new Promise((resolve,reject)=>{
   function poll(){
    if(gl.isContextLost()){resolve();return}
    const status=gl.clientWaitSync(fence,0,0)
    if(status===gl.TIMEOUT_EXPIRED&&performance.now()<until){setTimeout(poll,3);return}
    gl.deleteSync(fence)
    if(status===gl.TIMEOUT_EXPIRED||status===gl.WAIT_FAILED)reject(Error('Frame did not finish'))
    else resolve()
   }
   setTimeout(poll,1)
  })
 }
 await presented()
 return {resize,draw:view.draw,presented,sample,preload,warm}
}
if(onWorker){
 let view,resumeBuild,gate
 self.onmessage=async({data})=>{
  try{
   if(data.action==='start'){
    data.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();self.postMessage({type:'lost'})})
    data.beforeBuild=()=>gate??=new Promise(resolve=>{
     resumeBuild=resolve
     self.postMessage({type:'prepared'})
    })
    if(data.config.restOnly)data.onDetail=mesh=>self.postMessage({type:'detail',mesh},[mesh.positions.buffer,mesh.indices.buffer,mesh.kinds.buffer])
    data.onComputer=(phone,ok,error)=>self.postMessage({type:'computer',phone,ok,error})
    data.onLight=(img,seconds)=>self.postMessage({type:'light',img,seconds},[img])
    view=await engine(data)
    self.postMessage({type:'ready'})
   }else if(data.action==='build'){
    resumeBuild?.()
    resumeBuild=gate=null
   }else if(data.action==='size'){
    await view.resize(data.config,data.pose)
    self.postMessage({type:'sized'})
   }else if(data.action==='preload'){
    view.preload()
   }else if(data.action==='warm'){
    view.warm()
   }else if(data.action==='sample'){
    view.sample(data.seconds)
   }else if(data.action==='frame'){
    view.draw(...data.args)
    await view.presented()
    self.postMessage({type:'drew'})
   }
  }catch(e){
   self.postMessage({type:'error',error:String(e?.message??e).slice(0,480)})
  }
 }
}
