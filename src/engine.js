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
export async function engine({canvas,config,keys,city,geometry,peaks}){
 const pictures=[],pending=[]
 const narrow=options=>+frameFit(options.width,options.height).phone
 function photographs(id){
  if(!pending[id])pending[id]=Promise.all(keys[id].map(decode)).then(set=>pictures[id]=set)
  return pending[id]
 }
 const [bytes,source]=await Promise.all([model(geometry),decode(city),photographs(narrow(config)),photographs(2)])
 const view=await createCourtyard(canvas,bytes,pictures,source,config,peaks)
 let current=config
 async function resize(next){
  current=next
  if(!pictures[narrow(next)])await photographs(narrow(next))
  if(current===next)view.size(next)
 }
 return {resize,draw:view.draw}
}
if(onWorker){
 let view
 self.onmessage=async({data})=>{
  try{
   if(data.action==='start'){
    data.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();self.postMessage({type:'lost'})})
    view=await engine(data)
    self.postMessage({type:'ready'})
   }else if(data.action==='size'){
    await view.resize(data.config)
    self.postMessage({type:'sized'})
   }else if(data.action==='frame'){
    view.draw(...data.args)
    self.postMessage({type:'drew'})
   }
  }catch(e){
   self.postMessage({type:'error',error:String(e?.message??e).slice(0,480)})
  }
 }
}
