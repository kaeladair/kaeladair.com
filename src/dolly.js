import {precisionPass} from './precision.js'
import {filmGate} from './film.js'
import {createSurvey} from './cityGlass.js'
const world=new Float64Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])
import {door,entry,clamp,smooth,frameFit,distances,screenSize} from './rail.js'
import {displayView} from './monitorCamera.js'
import {travelLens,rayBasis,reproject} from './camera.js'
import {fullScreen,composite} from './dollyShaders.js'

function decoded(el){
 if(el.complete&&el.naturalWidth)return Promise.resolve(el)
 return new Promise((resolve,reject)=>{
  const loaded=()=>resolve(el)
  const error=()=>reject(Error('No travel image'))
  el.addEventListener('load',loaded,{once:true})
  el.addEventListener('error',error,{once:true})
  if(el.complete)(el.naturalWidth?loaded:error)()
  else el.decode?.().then(loaded,()=>{if(el.complete&&!el.naturalWidth)error()})
 })
}
const webp=path=>path.startsWith('./')?path:'data:image/webp;base64,'+path
// A message port belongs to one decode, so replies may arrive out of order.
// Share a worker for the short loading burst and release it after the last job.
let lab,retire,unavailable=false
const pending=new Set()
function sourceURL(){
 const code=document.getElementById('approach').textContent
 return URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
}
function halt(){
 lab?.terminate();lab=null
 for(const done of pending)done(null)
}
function processAsset(data){
 if(unavailable||!globalThis.Worker||!globalThis.MessageChannel)return null
 clearTimeout(retire)
 if(!lab){
  const source=sourceURL()
  try{
   lab=new Worker(source,{name:'Balcony'})
   lab.onerror=lab.onmessageerror=()=>{unavailable=true;halt()}
  }catch{unavailable=true;return null}
  finally{URL.revokeObjectURL(source)}
 }
 return new Promise(resolve=>{
  const {port1,port2}=new MessageChannel()
  const done=result=>{
   clearTimeout(timer)
   port1.close()
   pending.delete(done)
   if(lab&&!pending.size)retire=setTimeout(halt,1800)
   resolve(result)
  }
  const timer=setTimeout(()=>done(null),4000)
  pending.add(done)
  port1.onmessage=e=>done(e.data)
  port1.onmessageerror=()=>done(null)
  try{lab.postMessage(data,[port2])}catch{done(null)}
 })
}
async function assetRequest(url,priority){
 const pending=window.flightRequests?.get(url)
 if(pending){
  window.flightRequests.delete(url)
  const response=await pending
  if(response?.ok)return response
 }
 return fetch(url,{priority})
}
export async function exposure(path,priority='low',mobile=false){
 // A DOM image can be "loaded" while its WebP still awaits decoding.
 // Decode off the animation path, then keep only the GPU texture.
 const url=webp(path)
 if(globalThis.createImageBitmap){
  try{
   const r=await assetRequest(url,priority)
   if(r.ok){
    const blob=await r.blob()
    if(mobile&&globalThis.OffscreenCanvas){
     const raw=await processAsset({blob})
     if(raw)return raw
    }
    return await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
   }
  }catch{}
 }
 const el=new Image()
 el.decoding='async';el.fetchPriority=priority;el.src=url
 if(el.decode)await el.decode()
 return decoded(el)
}
async function approachModel(url,phone){
 const request=await assetRequest(url.startsWith('./')?url:'data:application/octet-stream;base64,'+url,'high')
 if(!request.ok)throw Error('No travel geometry')
 const bytes=await request.arrayBuffer()
 // The compressed bytes remain available if a worker lacks gzip support.
 const mesh=await processAsset({bytes,phone})
 if(mesh)return mesh
 const source=sourceURL()
 try{
  if(!window.Approach)await new Promise((resolve,reject)=>{
   const tag=document.createElement('script')
   tag.src=source;tag.onload=resolve;tag.onerror=reject
   document.head.append(tag)
  })
  return window.Approach.assemble(bytes,phone)
 }finally{URL.revokeObjectURL(source)}
}
function program(gl,v,f,queue){
 const p=gl.createProgram()
 const compile=(kind,body)=>{
  const shader=gl.createShader(kind)
  gl.shaderSource(shader,body)
  gl.compileShader(shader)
  gl.attachShader(p,shader)
  return shader
 }
 const vs=compile(gl.VERTEX_SHADER,v),fs=compile(gl.FRAGMENT_SHADER,f)
 gl.linkProgram(p)
 queue.push([p,()=> {
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error([gl.getProgramInfoLog(p),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs)].join(' '))
  gl.deleteShader(vs);gl.deleteShader(fs)
 }])
 const locations={}
 const loc=k=>locations[k]??(locations[k]=gl.getUniformLocation(p,k))
 return {
  start:()=>gl.useProgram(p),
  matrix:(key,val)=>gl.uniformMatrix4fv(loc(key),false,val),
  pair:(key,x,y)=>gl.uniform2f(loc(key),x,y),
  rect:(key,x,y,z,w)=>gl.uniform4f(loc(key),x,y,z,w),
  point:(key,x,y,z)=>gl.uniform3f(loc(key),x,y,z),
  set:(key,x)=>gl.uniform1f(loc(key),x),
  texture:(key,unit,tex)=>{
   gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex)
   // Sampler units are fixed for the lifetime of each program.
   if(!locations[key])gl.uniform1i(loc(key),unit)
  }
 }
}
function texture(gl,source,w,h){
 const obj=gl.createTexture(),t=gl.TEXTURE_2D
 gl.bindTexture(t,obj)
 gl.texParameteri(t,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
 gl.texParameteri(t,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
 gl.texParameteri(t,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
 gl.texParameteri(t,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
 if(source?.rgba)gl.texImage2D(t,0,gl.RGBA,source.width,source.height,0,gl.RGBA,gl.UNSIGNED_BYTE,source.rgba)
 else if(source)gl.texImage2D(t,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source)
 else gl.texStorage2D(t,1,gl.RGBA8,w,h)
 return obj
}
// The single opaque scene pass needs depth only while it draws. Let tile
// GPUs discard that attachment before the final sky and grain composite.
function target(gl,w,h){
 const color=texture(gl,null,w,h)
 const buf=gl.createFramebuffer()
 const depth=gl.createRenderbuffer()
 gl.bindFramebuffer(gl.FRAMEBUFFER,buf)
 gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
 gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h)
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0)
 gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
 const complete=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE
 gl.bindFramebuffer(gl.FRAMEBUFFER,null)
 function free(){gl.deleteRenderbuffer(depth);gl.deleteTexture(color);gl.deleteFramebuffer(buf)}
 if(!complete){free();throw Error('Incomplete travel surface')}
 const transient=[gl.DEPTH_ATTACHMENT]
 return {buf,color,free,end(){gl.invalidateFramebuffer(gl.FRAMEBUFFER,transient)}}
}
export async function travelRenderer(canvas,files,city,config,onSkyline){
 function fetchSet(phone){
  const [sheet,geometry,rest]=files[+phone]
  const data=Promise.all([exposure(sheet,'high',config.lite),approachModel(geometry,phone),exposure(rest,'high',config.lite)])
  let timer
  const limit=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Travel assets unavailable')),12000)})
  return Promise.race([data,limit]).finally(()=>clearTimeout(timer))
 }
 const {phone}=frameFit(config.width,config.height)
 let requested=fetchSet(phone)
 requested.catch(()=>{})
 const gl=canvas.getContext('webgl2',{antialias:false,depth:false,alpha:false,stencil:false,powerPreference:'default',preserveDrawingBuffer:false})
 if(!gl)throw Error('WebGL 2 unavailable')
 // Start the whole shader batch before any blocking GL queries. Linking
 // the near geometry when it arrives used to interrupt an early About tap.
 const queue=[],link=(gl,v,f)=>program(gl,v,f,queue)
 const parallel=gl.getExtension('KHR_parallel_shader_compile')
 const combine=link(gl,fullScreen,composite)
 const photographed=createSurvey(gl,link,document.getElementById('lamps').textContent)
 const geometry=precisionPass(gl,link)
 gl.flush()
 await decoded(city)
 const sky=globalThis.createImageBitmap?await createImageBitmap(city).catch(()=>city):city
 const limit=performance.now()+2000
 for(const [p,validate] of queue){
  while(parallel&&!gl.getProgramParameter(p,parallel.COMPLETION_STATUS_KHR)&&performance.now()<limit)
   await new Promise(requestAnimationFrame)
  validate()
 }
 queue.length=0
 const plate=texture(gl,sky)
 sky.close?.()
 let live,preview
 const rayFrame=new Float32Array(16),projector=new Float32Array(16)
 const origin=[0,0],scale=[0,0]
 let referenceRays,ground
 let width,height,panel,tiles,portrait,active,sheetWidth,atlas
 function full(img,ready=false){
  return {image:texture(gl,img),box:[0,0,1,1],ready}
 }
 function upload(mobile,[sheet,shell,rest]){
  if(tiles){
   if(live)gl.deleteTexture(live.tex);live=null
   for(const t of new Set([atlas,...tiles.map(k=>k.image)]))gl.deleteTexture(t)
  }
  sheetWidth=sheet.width
  const image=atlas=texture(gl,sheet),dx=1/sheetWidth,dy=1/sheet.height
  tiles=distances.map((_,i)=>{
   if(!i)return full(rest)
   const {x,y,w,h}=filmGate(i,mobile,sheetWidth)
   return {image,box:[x*dx,y*dy,w*dx,h*dy]}
  })
  // The first exposure was captured in the same renderer as the room,
  // with the complete film gate. Reuse this texture until the live handoff.
  preview={tex:tiles[0].image,x:1,y:1}
  geometry.setup(shell)
  portrait=mobile
 }
 function fit(w,h){
  width=w;height=h
  const reference=travelLens(width,height,door,{x:0,y:0})
  referenceRays=new Float32Array(reference.rays)
  ground=portrait?1.59:1.145
  combine.start()
  combine.matrix('homeView',reproject(reference,world))
  combine.set('ground',ground)
  combine.set('entry',entry)
 }
 async function size(next){
  active=next
  const {phone}=frameFit(next.width,next.height)
  if(!tiles||phone!==portrait){
   // At most one other orientation can be in flight. Drop the decoded
   // atlas and mesh arrays as soon as they have been uploaded.
   let visuals
   try{visuals=await (requested??=fetchSet(phone))}
   catch(e){if(active===next)throw e}
   finally{requested=null}
   if(active!==next)return
   try{upload(phone,visuals)}
   finally{visuals[0].close?.();visuals[2].close?.()}
  }
  targets(next)
 }
 function targets(next){
  fit(next.width,next.height)
  const [w,h]=screenSize(next)
  if(w===canvas.width&&h===canvas.height&&panel!==undefined)return restore()
  panel?.free()
  panel=null
  if(live)gl.deleteTexture(live.tex);live=null
  if(w!==canvas.width)canvas.width=w
  if(h!==canvas.height)canvas.height=h
  panel=target(gl,w,h)
  combine.start()
  combine.pair('pixelSize',1/w,1/h)
 }
 // Only the hidden travel pass owns these attachments. Keep both camera
 // exposures, the live sample, geometry and the canvas itself in place.
 function trim(){
  if(!config.lite||!panel)return
  panel.free()
  panel=null
  geometry.trim()
  gl.flush()
 }
 function restore(){
  if(panel)return
  panel=target(gl,canvas.width,canvas.height)
  geometry.prime(true)
  gl.viewport(0,0,canvas.width,canvas.height)
 }
 function detail(data){
  if(data.phone!==portrait)return
  geometry.setup(data)
 }
 function improve(i,img,mobile){
  if(mobile!==portrait||tiles[i].ready)return
  tiles[i]=full(img,true)
  // Only the final replacement frees a shared travel atlas.
  if(atlas&&tiles.every((tile,k)=>!k||tile.ready)){
   gl.deleteTexture(atlas)
   atlas=null
  }
 }
 // This texture comes from the same live WebGL scene that stays on screen.
 // Preserve its actual film crop, including on an asymmetric portrait lens.
 function project(img,seconds=0){
  if(img.width!==canvas.width||img.height!==canvas.height)return false
  const {a,phone,film}=frameFit(width,height)
  const tex=live?.tex||texture(gl,img)
  if(live){
   gl.bindTexture(gl.TEXTURE_2D,tex)
   gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,img)
  }
  live={tex,seconds,x:1/film,y:a/(film*(phone?1800/3900:4/3))}
  return true
 }
 function draw({d,zoom,mark,rect,drift,time=0,monitor}){
  if(!panel)restore()
  // Both directions use the very same world-space curve. No timing is
  // inferred from network progress or the main courtyard render loop.
  const view=monitor?displayView(monitor,portrait,width/height):travelLens(width,height,d,drift)
  rayFrame.set(view.rays||rayBasis(view))
  let i=0
  while(i<distances.length-2&&distances[i+1]<d)i++
  const a=distances[i],b=distances[i+1]
  const t=clamp((d-a)/(b-a))
  if(d<2260.){
   gl.enable(gl.DEPTH_TEST)
   geometry.draw(panel,view,i,t,d,tiles,live??preview,time)
   gl.bindFramebuffer(gl.FRAMEBUFFER,null)
   gl.disable(gl.DEPTH_TEST)
  }
  gl.viewport(0,0,canvas.width,canvas.height)
  combine.start()
  combine.texture('plate',2,plate)
  combine.texture('exactKey',3,panel.color)
  combine.set('clock',time)
  // The transferred exposure already contains the courtyard grain.
  combine.set('grainGain',smooth(d/.084))
  combine.set('d',d)
  combine.set('zoom',zoom)
  origin[0]=(mark.x-rect.left)/rect.width;origin[1]=1-(mark.y-rect.top)/rect.height
  scale[0]=width/rect.width/entry;scale[1]=height/rect.height/entry
  const focus=smooth(Math.log(zoom/4.48)/Math.log(14.5/4.48))
  combine.set('aperture',1-focus)
  combine.pair('origin',...origin)
  combine.pair('scale',...scale)
  combine.point('eye',...view.origin)
  combine.matrix('rayFrame',rayFrame)
  gl.drawArrays(gl.TRIANGLES,0,3)
  if(d>112)photographed(referenceRays,reproject(view,world,projector),origin,scale,drift,ground,
   view.origin[2]-ground,Math.min(1,zoom/entry),focus,smooth((zoom-1.95)/1.1)*smooth(Math.log(d/161)/Math.log(1380/161)))
 }
 // The high-altitude part only needs the skyline and its surveyed points.
 // It can run while the courtyard imagery and mesh are in flight.
 portrait=phone
 targets(config)
 onSkyline?.({draw})
 await size(config)
 return {draw,size,fit,detail,improve,project,trim,prime:inside=>panel&&geometry.prime(inside),referenceTime:()=>live?.seconds,isPhone:()=>portrait,config}
}
