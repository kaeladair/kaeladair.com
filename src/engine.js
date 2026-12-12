import {readGeometry} from './geometry.js'
import {precisionMesh} from './precision_masks.js'
import {createCourtyard} from './courtyard'
import {frameFit} from './rail'

const onWorker=typeof document==='undefined'
const decode=async data=>{
 if(typeof createImageBitmap==='function'){
  const response=await fetch(data,{priority:'low'})
  if(!response.ok)throw new Error('Unable to load lighting')
  return await createImageBitmap(await response.blob(),{premultiplyAlpha:'none',colorSpaceConversion:'none'})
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
export async function engine({canvas,config,keys,city,geometry,peaks,beforeBuild,onDetail,onLight,maskSources}){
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
 // Capture in the rendering task. Only a fully drawn frame may be used as
 // a projector, before the compositor recycles the drawing buffer.
 function sample(seconds){
  if(!onLight||!config.restOnly||!globalThis.createImageBitmap)return
  if(seconds!==undefined)view.draw(seconds)
  createImageBitmap(canvas).then(img=>onLight(img)).catch(()=>{})
 }
 sample()
 async function resize(next){
  if(onDetail&&narrow(next)!==narrow(current))detail(geo,next)
  current=next
  if(!pictures[narrow(next)])await photographs(narrow(next))
  if(current===next){view.size(next);sample(0)}
 }
 const gl=view.renderer.getContext()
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
 return {resize,draw:view.draw,presented,sample}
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
    data.onLight=img=>self.postMessage({type:'light',img},[img])
    view=await engine(data)
    self.postMessage({type:'ready'})
   }else if(data.action==='build'){
    resumeBuild?.()
    resumeBuild=null
   }else if(data.action==='size'){
    await view.resize(data.config)
    self.postMessage({type:'sized'})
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
