import {precisionPass} from './precision.js'
import {filmGate} from './film.js'
import {createSurvey} from './cityGlass.js'
const world=new Float64Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])
import {door,entry,clamp,smooth,frameFit,distances,screenSize} from './rail.js'
import {measureKey,travelLens,reproject} from './camera.js'
import {unpackRange} from './unpack_range.js'
import {terrainVertex,terrainFragment,fullScreen,composite} from './dollyShaders.js'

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
export async function exposure(path,priority='low'){
 // A DOM image can be "loaded" while its WebP still awaits decoding.
 // Decode off the animation path, then keep only the GPU texture.
 const url=webp(path)
 if(globalThis.createImageBitmap){
  try{
   const r=await fetch(url,{priority})
   if(r.ok)return await createImageBitmap(await r.blob(),{premultiplyAlpha:'none',colorSpaceConversion:'none'})
  }catch{}
 }
 const el=new Image()
 el.decoding='async';el.fetchPriority=priority;el.src=url
 if(el.decode)await el.decode()
 return decoded(el)
}
async function range(url,phone){
 const request=await fetch(url.startsWith('./')?url:'data:application/octet-stream;base64,'+url,{priority:'high'})
 if(!request.ok)throw Error('No travel geometry')
 let raw=new Uint8Array(await request.arrayBuffer())
 if(raw[0]===31&&raw[1]===139){
  const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
  raw=new Uint8Array(await new Response(stream).arrayBuffer())
 }
 // Prepare the strip as soon as depth is ready. Do not add a second
 // mesh-building task to the frame that transfers the large atlas.
 return lattice(phone?113:193,phone?201:145,unpackRange(raw,phone))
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
 if(source)gl.texImage2D(t,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source)
 else gl.texStorage2D(t,1,gl.RGBA8,w,h)
 return obj
}
// These projections are rendered one at a time. Only their colors survive
// the pass. Keep the framebuffer attachments fixed for tile-based GPUs.
function target(gl,w,h,shared){
 const color=texture(gl,null,w,h)
 const buf=gl.createFramebuffer()
 const depth=shared||gl.createRenderbuffer()
 gl.bindFramebuffer(gl.FRAMEBUFFER,buf)
 if(!shared){
  gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h)
 }
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0)
 gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete travel surface')
 gl.bindFramebuffer(gl.FRAMEBUFFER,null)
 const transient=[gl.DEPTH_ATTACHMENT]
 return {buf,color,depth,end(){gl.invalidateFramebuffer(gl.FRAMEBUFFER,transient)},
  free(){if(!shared)gl.deleteRenderbuffer(depth);gl.deleteTexture(color);gl.deleteFramebuffer(buf)}}
}
// Build the index buffer once at upload.
// Depth is log2 in 4096 units per stop, so a 25% jump is 1319 units.
function lattice(cols,rows,depth){
 const size=cols*rows,keys=depth.length/size
 const offsets=new Uint32Array(keys+1)
 function split(j){
  const jump=Math.abs(depth[j]-depth[j-cols-1])
  return jump>=1319&&jump>Math.abs(depth[j-1]-depth[j-cols])
 }
 // Count the changed diagonals first so the sole GPU upload is tightly sized.
 let length=keys*((rows-1)*(2*cols+2)-1)
 for(let start=0;start<depth.length;start+=size){
  for(let y=1;y<rows;y++){
   const end=start+(y+1)*cols
   for(let j=end-cols+1;j<end;j++)if(split(j))length+=2
  }
 }
 const strip=new Uint16Array(length)
 let n=0
 for(let k=0;k<keys;k++){
  const start=k*size
  strip[n++]=cols // Keep the original clockwise winding.
  for(let y=1;y<rows;y++){
   const row=y*cols
   if(y>1){strip[n++]=row-cols-1;strip[n++]=row} // degenerate row join
   strip[n++]=row;strip[n++]=row-cols
   for(let i=row+1;i<row+cols;i++){
    // A,B,C,D becomes A,B,A,D,C,D. The two nondegenerate triangles
    // now meet along A–D, and the strip still exits through C,D.
    if(split(start+i)){strip[n++]=i-1;strip[n++]=i-cols}
    strip[n++]=i;strip[n++]=i-cols
   }
  }
  offsets[k+1]=n
 }
 return gl=>{
  const va=gl.createVertexArray()
  const z=gl.createBuffer(),ix=gl.createBuffer()
  gl.bindVertexArray(va)
  gl.bindBuffer(gl.ARRAY_BUFFER,z)
  gl.bufferData(gl.ARRAY_BUFFER,depth,gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ix)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,strip,gl.STATIC_DRAW)
  gl.bindVertexArray(null)
  return {use(){gl.bindVertexArray(va);gl.bindBuffer(gl.ARRAY_BUFFER,z)},draw(i){
   gl.vertexAttribPointer(0,1,gl.UNSIGNED_SHORT,false,2,i*size*2)
   gl.drawElements(gl.TRIANGLE_STRIP,offsets[i+1]-offsets[i],gl.UNSIGNED_SHORT,offsets[i]*2)
  },free(){gl.deleteVertexArray(va);gl.deleteBuffer(z);gl.deleteBuffer(ix)}}
 }
}
export async function travelRenderer(canvas,files,city,config,onSkyline){
 function fetchSet(phone){
  const [sheet,geometry,rest]=files[+phone]
  const data=Promise.all([exposure(sheet,'high'),range(geometry,phone),exposure(rest,'high')])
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
 const surface=link(gl,terrainVertex,terrainFragment),combine=link(gl,fullScreen,composite)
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
 let live,terrainW,terrainH
 const rayFrame=new Float32Array(16),projector=new Float32Array(16)
 const origin=[0,0],scale=[0,0]
 let referenceRays,ground
 let width,height,panels=[],layers,aims,tiles,portrait,active,sheetWidth,improved
 function full(img,ready=false){
  return {image:texture(gl,img),box:[0,0,1,1],dx:1/img.width,dy:1/img.height,ready}
 }
 function upload(mobile,[sheet,Z,rest]){
  const cols=mobile?113:193,rows=mobile?201:145
  if(layers){
   geometry.clear()
   if(panels[2])panels.pop().free()
   if(live)gl.deleteTexture(live.tex);live=null
   layers.free()
   for(const t of new Set(tiles.map(k=>k.image)))gl.deleteTexture(t)
  }
  sheetWidth=sheet.width;improved=0
  const image=texture(gl,sheet),dx=1/sheetWidth,dy=1/sheet.height
  tiles=distances.map((_,i)=>{
   if(!i)return full(rest)
   const {x,y,w,h}=filmGate(i,mobile,sheetWidth)
   return {image,dx,dy,box:[x*dx,y*dy,w*dx,h*dy]}
  })
  layers=Z(gl)
  portrait=mobile
  aims=distances.map((d,i)=>measureKey(i,mobile))
  surface.start()
  surface.pair('grid',cols,rows)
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
 function exactPanel(w,h){
  return target(gl,w,h,w===terrainW&&h===terrainH&&panels[0].depth)
 }
 async function size(next){
  active=next
  const {phone}=frameFit(next.width,next.height)
  if(!layers||phone!==portrait){
   // At most one other orientation can be in flight. Drop the decoded
   // atlases and CPU grids after upload, including superseded requests.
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
  const q=Math.min(next.dpr,Math.sqrt((next.lite?1080000:3456000)/(width*height)))
  const tw=Math.round(width*q),th=Math.round(height*q)
  if(w===canvas.width&&h===canvas.height&&tw===terrainW&&th===terrainH)return
  terrainW=tw;terrainH=th
  const ready=panels[2]
  panels.forEach(p=>p.free())
  if(live)gl.deleteTexture(live.tex);live=null
  if(w!==canvas.width)canvas.width=w
  if(h!==canvas.height)canvas.height=h
  const a=target(gl,tw,th)
  panels=[a,target(gl,tw,th,a.depth)]
  surface.start()
  surface.pair('pixelSize',1/tw,1/th)
  if(ready)panels.push(exactPanel(w,h))
 }
 function detail(data){
  if(data.phone!==portrait)return
  if(!panels[2])panels.push(exactPanel(canvas.width,canvas.height))
  geometry.setup(data)
 }
 function improve(i,img,mobile){
  if(mobile!==portrait||tiles[i].ready)return
  tiles[i]=full(img,true)
  improved++
 }
 // With all twelve near exposures installed, only the final row of the
 // startup atlas is sampled. Retain its original bytes, entirely on GPU.
 function compact(){
  if(improved!==12||tiles[13].ready)return
  improved=0
  const {y,h}=filmGate(13,portrait,sheetWidth)
  const old=tiles[13].image,F=gl.READ_FRAMEBUFFER,T=gl.TEXTURE_2D
  const fb=gl.createFramebuffer()
  gl.bindFramebuffer(F,fb)
  gl.framebufferTexture2D(F,gl.COLOR_ATTACHMENT0,T,old,0)
  const image=texture(gl,null,sheetWidth,h)
  gl.copyTexSubImage2D(T,0,0,0,0,y,sheetWidth,h)
  gl.deleteFramebuffer(fb)
  for(const k of tiles)if(k.image===old){
   k.image=image;k.dy=1/h;k.box[1]=0;k.box[3]=1
  }
  gl.deleteTexture(old)
 }
 // This texture comes from the same live WebGL scene that stays on screen.
 // Preserve its actual film crop, including on an asymmetric portrait lens.
 function project(img){
  if(img.width!==canvas.width||img.height!==canvas.height)return false
  const {a,phone,film}=frameFit(width,height)
  const tex=live?.tex||texture(gl,img)
  if(live){
   gl.bindTexture(gl.TEXTURE_2D,tex)
   gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,img)
  }
  live={tex,x:1/film,y:a/(film*(phone?1800/3900:4/3))}
  return true
 }
 function bake(i,where,projection,t){
  gl.bindFramebuffer(gl.FRAMEBUFFER,panels[where].buf)
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  surface.matrix('projector',reproject(projection,aims[i],projector))
  const {box,dx,dy,image}=tiles[i]
  surface.pair('corner',box[0],box[1])
  surface.pair('span',box[2],box[3])
  surface.pair('texel',dx,dy)
  surface.set('influence',smooth(t*3.6))
  surface.texture('sheet',0,image)
  layers.draw(i)
  panels[where].end()
 }
 function draw({d,zoom,motion,mark,rect,drift,time=0}){
  // Both directions use the very same world-space curve. No timing is
  // inferred from network progress or the main courtyard render loop.
  const view=travelLens(width,height,d,drift)
  rayFrame.set(view.rays)
  let i=0
  while(i<distances.length-2&&distances[i+1]<d)i++
  const a=distances[i],b=distances[i+1]
  const t=clamp((d-a)/(b-a))
  let primary=0,secondary=1,exact=0
  if(d<673.){
   gl.enable(gl.DEPTH_TEST)
   surface.start()
   surface.matrix('skyRays',rayFrame)
   gl.viewport(0,0,terrainW,terrainH)
   surface.set('clock',time)
   surface.set('d',d)
   layers.use()
   if(t<1)bake(i,0,view,t)
   else primary=1
   if(t>0)bake(i+1,1,view,1-t)
   else secondary=0
   gl.bindVertexArray(null)
   if(panels[2])exact=geometry.draw(panels[2],view,i,t,d,tiles,live)
   gl.bindFramebuffer(gl.FRAMEBUFFER,null)
   gl.disable(gl.DEPTH_TEST)
  }
  gl.viewport(0,0,canvas.width,canvas.height)
  combine.start()
  combine.texture('firstKey',0,panels[primary].color)
  combine.texture('nextKey',1,panels[secondary].color)
  combine.texture('plate',2,plate)
  combine.texture('exactKey',3,exact?panels[2].color:panels[0].color)
  combine.set('exactAmount',exact)
  combine.set('between',smooth(t))
  combine.set('d',d)
  combine.set('zoom',zoom)
  combine.set('exposure',motion)
  origin[0]=(mark.x-rect.left)/rect.width;origin[1]=1-(mark.y-rect.top)/rect.height
  scale[0]=width/rect.width/entry;scale[1]=height/rect.height/entry
  const focus=smooth(Math.log(zoom/entry)/Math.log(17/entry))
  combine.set('aperture',1-focus)
  combine.pair('origin',...origin)
  combine.pair('scale',...scale)
  combine.pair('drift',drift.x,drift.y)
  combine.point('eye',...view.origin)
  combine.matrix('rayFrame',rayFrame)
  gl.drawArrays(gl.TRIANGLES,0,3)
  if(d>112)photographed(referenceRays,reproject(view,world,projector),origin,scale,drift,ground,
   view.origin[2]-ground,Math.min(1,zoom/entry),focus,smooth((zoom-1.95)/1.1)*smooth(Math.log(d/112)/Math.log(840/112)))
 }
 // The high-altitude part only needs the skyline and its surveyed points.
 // It can run while the courtyard imagery and depth maps are in flight.
 portrait=phone
 targets(config)
 onSkyline?.({draw})
 await size(config)
 return {draw,size,fit,detail,improve,project,compact,isPhone:()=>portrait,config}
}
