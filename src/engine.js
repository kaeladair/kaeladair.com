import {lookMesh} from './look_masks.js'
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
export async function engine({canvas,config,keys,city,geometry,peaks,beforeBuild,onDetail,onLight,maskSources,monitors,onComputer,looks,onLook}){
 const pictures=[],pending=[]
 const narrow=options=>+frameFit(options.width,options.height).phone
 function photographs(id){
  const sources=id!==2&&config.restOnly?keys[id].slice(0,1):keys[id]
  if(!pending[id])pending[id]=Promise.all(sources.map(decode)).then(set=>pictures[id]=set)
  return pending[id]
 }
 const geometryRequest=model(geometry).then(readGeometry)
 const received=[]
 function coverage(phone){
  return received[+phone]??(received[+phone]=model(maskSources[+phone]))
 }
 if(onDetail)coverage(narrow(config)).catch(()=>{})
 function detail(geo,settings){
  const phone=!!narrow(settings)
  coverage(phone).then(bytes=>precisionMesh(geo.attributes.position.array,geo.index.array,phone,bytes))
    .then(data=>onDetail?.({...data,phone})).catch(()=>{})
 }
 if(onDetail)geometryRequest.then(geo=>detail(geo,config)).catch(()=>{})
 const [geo,source]=await Promise.all([geometryRequest,config.restOnly?null:decode(city),photographs(narrow(config)),photographs(2)])
 if(beforeBuild)await beforeBuild()
 const view=await createCourtyard(canvas,geo,pictures,source,config,peaks)
 let current=config
 const gl=view.renderer.getContext()
 const attributes=geo.attributes
 const positions=attributes.position.array,indices=geo.index.array,kind=attributes.kind.array
 let generation=0,deskId=-1,requested=false
 const eyes=[]
 const describe=e=>String(e?.message??e).slice(0,220)
 const small=config.lite||view.renderer.capabilities.maxTextureSize<6144
 async function look(id){
  if(!looks||!onLook||eyes[id])return
  const token=eyes[id]={}
  const valid=()=>eyes[id]===token&&(id===2||narrow(current)===id)
  let bitmap
  try{
   const parts=looks[id]
   const [data,file]=await Promise.all([
    model(parts[2]).then(bytes=>lookMesh(positions,indices,kind,id,bytes)),
    compressed(parts[+small])
   ])
   if(!valid())return
   bitmap=await decode(file)
   if(!valid()||!view.prepareLook(id,data,bitmap))return
   if(id!==2)eyes[1-id]=null
   bitmap.close?.();bitmap=null
   await presented()
   if(valid())onLook(id,true)
  }catch(error){
   if(valid()){
    eyes[id]=null
    onLook(id,false,describe(error))
   }
  }finally{bitmap?.close?.()}
 }
 async function warm(){
  requested=true
  const lens=narrow(current)
  if(!pictures[lens]||!monitors||!onComputer)return
  look(lens)
  if(deskId===lens)return
  const version=++generation
  deskId=lens
  const parts=monitors[lens]
  const active=()=>version===generation&&narrow(current)===lens
  let batch
  try{
   // Download concurrently, but never retain multiple decoded desk images.
   const [data,files]=await Promise.all([
    model(parts[8]).then(bytes=>monitorMesh(positions,indices,kind,attributes.normal.array,!!lens,bytes)),
    Promise.all(parts.slice(0,8).map(compressed))
   ])
   if(!active())return
   batch=view.beginMonitor(data,!!lens)
   for(let i=0;i<files.length;i++){
    const bitmap=await decode(files[i])
    try{
     if(!active())return
     batch.add(i,bitmap)
    }finally{bitmap.close?.()}
    // Leave room for interactive frames on browsers without worker WebGL.
    if(!onWorker)await new Promise(requestAnimationFrame)
   }
   if(!active()||!batch.finish())return
   await presented()
   if(active()){
    onComputer(!!lens,true)
    look(2)
   }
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
  createImageBitmap(canvas).then(img=>onLight(img)).catch(()=>{})
 }
 sample()
 async function resize(next,pose){
  if(narrow(next)!==narrow(current)){
   if(onDetail)detail(geo,next)
   generation++;deskId=-1
   eyes[1-narrow(next)]=null
  }
  current=next
  if(!pictures[narrow(next)])await photographs(narrow(next))
  if(current===next){
   view.size(next)
   if(pose&&(pose[2]?.monitor>0||pose[2]?.look))view.draw(...pose)
   else sample(0)
   if(requested)warm()
  }
 }
 // A submitted frame can still be several GPU frames away from display.
 // Keep exactly one submission in flight and never block the browser.
 function presented(){
  if(!gl.fenceSync||gl.isContextLost())return Promise.resolve()
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
  if(!fence)return Promise.resolve()
  gl.flush()
  return new Promise(resolve=>{
   function poll(){
    if(gl.isContextLost()){resolve();return}
    if(gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED){setTimeout(poll,3);return}
    gl.deleteSync(fence);resolve()
   }
   setTimeout(poll,1)
  })
 }
 await presented()
 return {resize,draw:view.draw,presented,sample,warm}
}
if(onWorker){
 let view,resumeBuild
 self.onmessage=async({data})=>{
  try{
   if(data.action==='start'){
    data.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();self.postMessage({type:'lost'})})
    data.beforeBuild=()=>new Promise(resolve=>{
     resumeBuild=resolve
     self.postMessage({type:'prepared'})
    })
    if(data.config.restOnly)data.onDetail=mesh=>self.postMessage({type:'detail',mesh},[mesh.positions.buffer,mesh.indices.buffer])
    data.onComputer=(phone,ok,error)=>self.postMessage({type:'computer',phone,ok,error})
    data.onLook=(id,ok,error)=>self.postMessage({type:'look',id,ok,error})
    data.onLight=img=>self.postMessage({type:'light',img},[img])
    view=await engine(data)
    self.postMessage({type:'ready'})
   }else if(data.action==='build'){
    resumeBuild?.()
    resumeBuild=null
   }else if(data.action==='size'){
    await view.resize(data.config,data.pose)
    self.postMessage({type:'sized'})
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
