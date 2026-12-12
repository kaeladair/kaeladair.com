import {entry,clamp,smooth,frameFit,distances} from './rail.js'
import {measureKey,travelLens,reproject} from './camera.js'
import {unpackRange} from './unpack_range.js'
import {terrainVertex,terrainFragment,fullScreen,composite} from './dollyShaders.js'

const image=async path=>{
 const el=new Image()
 el.decoding='async';el.fetchPriority='high'
 el.src=path.startsWith('./')?path:'data:image/webp;base64,'+path
 await el.decode()
 return el
}
async function range(url,phone){
 const request=await fetch(url.startsWith('./')?url:'data:application/octet-stream;base64,'+url,{priority:'high'})
 if(!request.ok)throw Error('No travel geometry')
 let raw=new Uint8Array(await request.arrayBuffer())
 if(raw[0]===31&&raw[1]===139){
  const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
  raw=new Uint8Array(await new Response(stream).arrayBuffer())
 }
 return unpackRange(raw,phone)
}
function program(gl,v,f){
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
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error([gl.getProgramInfoLog(p),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs)].join(' '))
 gl.deleteShader(vs);gl.deleteShader(fs)
 const locations={}
 const loc=k=>locations[k]??(locations[k]=gl.getUniformLocation(p,k))
 return {
  start:()=>gl.useProgram(p),
  matrix:(key,val)=>gl.uniformMatrix4fv(loc(key),false,val),
  pair:(key,x,y)=>gl.uniform2f(loc(key),x,y),
  point:(key,x,y,z)=>gl.uniform3f(loc(key),x,y,z),
  set:(key,x)=>gl.uniform1f(loc(key),x),
  texture:(key,unit,tex)=>{
   gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(loc(key),unit)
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
 else gl.texImage2D(t,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
 return obj
}
function target(gl,w,h){
 const color=texture(gl,null,w,h)
 const buf=gl.createFramebuffer()
 const depth=gl.createRenderbuffer()
 gl.bindFramebuffer(gl.FRAMEBUFFER,buf)
 gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
 gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h)
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0)
 gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete travel surface')
 gl.bindFramebuffer(gl.FRAMEBUFFER,null)
 return {buf,color,free(){gl.deleteRenderbuffer(depth);gl.deleteTexture(color);gl.deleteFramebuffer(buf)}}
}
// Build the index buffer once at upload.
// Depth is log2 in 4096 units per stop, so a 25% jump is 1319 units.
function lattice(gl,cols,rows,depth){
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
export async function travelRenderer(canvas,files,city,config){
 const cache=[]
 function fetchSet(phone){
  const [sheet,geometry,rest]=files[+phone]
  return cache[+phone]??(cache[+phone]=Promise.all([image(sheet),range(geometry,phone),image(rest)]))
 }
 const {phone}=frameFit(config.width,config.height)
 const requested=fetchSet(phone)
 const gl=canvas.getContext('webgl2',{antialias:false,depth:false,alpha:false,stencil:false,powerPreference:'default',preserveDrawingBuffer:false})
 if(!gl)throw Error('WebGL 2 unavailable')
 const surface=program(gl,terrainVertex,terrainFragment),combine=program(gl,fullScreen,composite)
 await Promise.all([requested,city.decode()])
 const plate=texture(gl,city)
 let width,height,panels=[],layers,aims,tiles,portrait,active,pixels
 function upload(mobile,[sheet,Z,rest]){
  const cols=mobile?113:193,rows=mobile?201:145
  if(layers){
   layers.free()
   gl.deleteTexture(tiles[0]);gl.deleteTexture(tiles[1])
  }
  tiles=[texture(gl,sheet),texture(gl,rest)]
  pixels=[1/sheet.width,1/sheet.height,1/rest.width,1/rest.height]
  layers=lattice(gl,cols,rows,Z)
  portrait=mobile
  aims=distances.map((d,i)=>measureKey(i,mobile))
  surface.start()
  surface.pair('grid',cols,rows)
 }
 async function size(next){
  active=next
  const {phone}=frameFit(next.width,next.height)
  if(phone!==portrait){
   const visuals=await fetchSet(phone)
   if(active!==next)return
   upload(phone,visuals)
  }
  width=next.width;height=next.height
  const q=Math.min(next.dpr,Math.sqrt((next.lite?644000:2130000)/(width*height)))
  const w=Math.max(2,Math.round(width*q)),h=Math.max(2,Math.round(height*q))
  if(panels.length&&w===canvas.width&&h===canvas.height)return
  canvas.width=w;canvas.height=h
  gl.viewport(0,0,w,h)
  panels.forEach(p=>p.free())
  panels=[target(gl,w,h),target(gl,w,h)]
 }
 function bake(i,where,projection,t){
  gl.bindFramebuffer(gl.FRAMEBUFFER,panels[where].buf)
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  surface.matrix('projector',reproject(projection,aims[i]))
  const x=i?pixels[0]:pixels[2],y=i?pixels[1]:pixels[3]
  surface.pair('corner',i?(i%6)/6+.5*x:.5*x,i?Math.floor(i/6)/3+.5*y:.5*y)
  surface.pair('span',(i?1/6:1)-x,(i?1/3:1)-y)
  surface.set('influence',smooth(t*3.6))
  surface.texture('sheet',0,tiles[i?0:1])
  layers.draw(i)
 }
 function draw({d,zoom,motion,mark,rect,drift}){
  // Both directions use the very same world-space curve. No timing is
  // inferred from network progress or the main courtyard render loop.
  const view=travelLens(width,height,d,drift)
  const projection=view
  let i=0
  while(i<distances.length-2&&distances[i+1]<d)i++
  const a=distances[i],b=distances[i+1]
  const t=clamp((d-a)/(b-a))
  let primary=0,secondary=1
  if(d<677.){
   gl.enable(gl.DEPTH_TEST)
   surface.start()
   layers.use()
   if(t<1)bake(i,0,projection,t)
   else primary=1
   if(t>0)bake(i+1,1,projection,1-t)
   else secondary=0
   gl.bindVertexArray(null)
   gl.bindFramebuffer(gl.FRAMEBUFFER,null)
   gl.disable(gl.DEPTH_TEST)
  }
  combine.start()
  combine.texture('firstKey',0,panels[primary].color)
  combine.texture('nextKey',1,panels[secondary].color)
  combine.texture('plate',2,plate)
  combine.set('between',smooth(t))
  combine.set('d',d)
  combine.set('zoom',zoom)
  combine.set('entry',entry)
  combine.set('exposure',motion)
  combine.set('aperture',smooth((d-675)/1682))
  combine.pair('origin',(mark.x-rect.left)/rect.width,1-(mark.y-rect.top)/rect.height)
  combine.pair('scale',width/rect.width/entry,height/rect.height/entry)
  combine.pair('drift',drift.x,drift.y)
  combine.point('eye',...view.origin)
  combine.matrix('rayFrame',new Float32Array(view.rays))
  gl.drawArrays(gl.TRIANGLES,0,3)
 }
 await size(config)
 return {draw,size,config}
}
