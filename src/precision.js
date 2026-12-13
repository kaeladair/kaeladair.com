// Project the same Cycles exposures onto the original solid model while
// approaching the apartment. In particular a lamp, cable or railing cannot
// drag a texel across a gap in front of it. Each exposure gets its own,
// cached, high-precision visibility pass.
import {aerial} from './aerial.js'
import {wind} from './wind.js'
import {distances,smooth} from './rail.js'
import {keyCamera,reproject} from './camera.js'
const world=new Float64Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])
const position=`#version 300 es
precision highp float;
layout(location=0) in vec3 p;
uniform mat4 camera;
void main(){gl_Position=camera*vec4(p,1.);}`
const depth=`#version 300 es
precision highp float;
out vec4 pix;
void main(){pix=vec4(0.);}`
const original=`#version 300 es
precision highp float;
layout(location=0) in vec3 p;
uniform mat4 camera;
uniform mat4 firstView,secondView,roomView;
uniform float clock,registration;
layout(location=1) in float surfaceKind;
flat out float kind;
out float height;
${wind}
out vec4 projectedA,projectedB,roomPoint;
void main(){
 vec4 base=vec4(p,1.);
 kind=surfaceKind;height=p.z;
 vec4 moved=vec4(bendPlant(p,surfaceKind,clock),1.);
 gl_Position=camera*moved;
 projectedA=firstView*base;
 projectedB=secondView*base;
 // The live image records plants after the wind pass. At the endpoint
 // the visible and sampled silhouettes must coincide, including their tips.
 roomPoint=roomView*mix(base,moved,registration);
}`
const material=`#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform sampler2D first,second;
uniform sampler2DShadow firstMask,secondMask;
uniform vec4 firstRect,secondRect;
uniform vec2 nearPlane;
uniform float delta,settled,d;
uniform sampler2D liveRoom;
uniform sampler2DShadow roomMask;
uniform vec2 crop;
in vec4 projectedA,projectedB,roomPoint;
flat in float kind;
in float height;
out vec4 painted;
vec4 sampleKey(vec4 p,sampler2D film,sampler2DShadow mask,vec4 box,float zNear){
 vec3 clip=p.xyz/p.w*.5+.5;
 vec2 margin=min(clip.xy,1.-clip.xy);
 float valid=smoothstep(0.,.009,min(margin.x,margin.y))*step(zNear,p.w);
 float scale=max(p.w,zNear);
 // A world-space bias for the finite footprint of an occluder.
 float z=clip.z-zNear*(.003+.0036*scale)/(scale*scale);
 float cover=texture(mask,vec3(clip.xy,z));
 vec2 uv=clamp(vec2(clip.x,1.-clip.y),.001,.999);
 vec2 st=box.xy+box.zw*uv;
 vec4 exposed=texture(film,st);
 return vec4(exposed.rgb,valid*cover*exposed.a);
}
void main(){
 // Do not stretch the last available exposure onto the outer parcels.
 float coverage=1.;
 if(d>224.){
  float edge=max(abs(projectedB.x),abs(projectedB.y))/max(.001,projectedB.w);
  coverage=1.-smoothstep(224.,352.,d)*smoothstep(.68,.989,edge);
  if(coverage<=0.)discard;
 }
 vec4 a=sampleKey(projectedA,first,firstMask,firstRect,nearPlane.x);
 vec4 b=sampleKey(projectedB,second,secondMask,secondRect,nearPlane.y);
 float l=(1.-delta)*a.a,r=delta*b.a;
 float amount=l+r;
 vec3 color=(l*a.rgb+r*b.rgb)/max(.00001,amount);
 // A disocclusion is a surface, not a hole in the night sky.
 vec3 indirect=clamp(mix(a.rgb,b.rgb,delta),vec3(.012,.016,.025),vec3(.080,.089,.096));
 color=mix(indirect,color,smoothstep(.002,.075,amount));
 if(kind==2.){
  vec3 frond=vec3(.005,.009,.016)+min(color,vec3(.039))*.33;
  color=mix(min(color,.13),frond,smoothstep(1.8,7.5,height));
 }
 // Sample the live lighting at the material point itself. A handle or vine
 // nearer the camera travels faster than the bookcase behind it.
 if(settled>0.){
  vec3 pos=roomPoint.xyz/roomPoint.w*.5+.5;
  vec2 uv=(pos.xy-.5)*crop+.5;
  vec2 q=uv-.5;
  float edge=.5-max(abs(q.x),abs(q.y));
  float bias=.035*(.003+.0036*roomPoint.w)/max(.0001,roomPoint.w*roomPoint.w);
  float occluded=1.-texture(roomMask,vec3(pos.xy,pos.z-bias));
  float seen=smoothstep(-.0004,.009*smoothstep(0.,.14,d)+.0001,edge)*step(.035,roomPoint.w)
              *(1.-occluded*smoothstep(0.,.084,d));
  vec3 live=texture(liveRoom,vec2(uv.x,1.-uv.y)).rgb;
  live/=vec3(.994,1.003,1.034)*(1.028-.35*min(.54,dot(q,q)));
  color=mix(color,live,settled*seen);
 }
 painted=vec4(color,1.)*coverage;
}`
function zBuffer(gl,w,h){
 const image=gl.createTexture(),fb=gl.createFramebuffer(),T=gl.TEXTURE_2D,F=gl.FRAMEBUFFER
 gl.bindTexture(T,image)
 gl.texStorage2D(T,1,gl.DEPTH_COMPONENT24,w,h)
 gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
 gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
 gl.texParameteri(T,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
 gl.texParameteri(T,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
 gl.texParameteri(T,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE)
 gl.texParameteri(T,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL)
 gl.bindFramebuffer(F,fb)
 gl.framebufferTexture2D(F,gl.DEPTH_ATTACHMENT,T,image,0)
 gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE)
 gl.bindFramebuffer(F,null)
 return {image,i:-1,bind(){
  gl.bindFramebuffer(F,fb)
  gl.viewport(0,0,w,h)
 },free(){gl.deleteTexture(image);gl.deleteFramebuffer(fb)}}
}
export function precisionPass(gl,program){
 const basin=aerial(gl,program)
 const onlyZ=program(gl,position,depth),light=program(gl,original,material)
 let vao,xyz,materialIds,faces,segments,phone,calibration
 const memory=[],camera=new Float32Array(16)
 function trim(){
  for(const ref of memory)ref?.free()
  memory.length=0
 }
 function clear(reuse=false){
  if(!vao)return
  gl.deleteVertexArray(vao);gl.deleteBuffer(xyz);gl.deleteBuffer(materialIds);gl.deleteBuffer(faces)
  vao=segments=null
  if(reuse){for(const ref of memory)if(ref)ref.i=-1}
  else trim()
 }
 function setup(data){
  basin.setup(data.blocks)
  clear(phone===data.phone)
  phone=data.phone
  calibration=distances.map((_,i)=>{
   const c=keyCamera(i,phone)
   return {matrix:reproject(c,world),near:c.near}
  })
  vao=gl.createVertexArray()
  xyz=gl.createBuffer();faces=gl.createBuffer()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER,xyz)
  gl.bufferData(gl.ARRAY_BUFFER,data.positions,gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,12,0)
  materialIds=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,materialIds)
  gl.bufferData(gl.ARRAY_BUFFER,data.kinds,gl.STATIC_DRAW)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1,1,gl.UNSIGNED_BYTE,false,1,0)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,faces)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,data.indices,gl.STATIC_DRAW)
  gl.bindVertexArray(null)
  segments=data.ranges
 }
 function renderBand(band){
  const [start,length]=segments[band]
  gl.drawElements(gl.TRIANGLES,length,gl.UNSIGNED_INT,start*4)
 }
 function depthFor(i){
  const distance=distances[i]
  const band=distance<=4?0:distance<=14?1:distance<=68?2:3
  // Keep even/odd slots per resolution. Reallocating a pair of full
  // textures as the camera crossed 8 metres could stall mobile GPUs.
  const far=distance>8,scale=far?.5:1
  const key=i===0?4:(far?2:0)+(i&1)
  const slot=memory[key]??=zBuffer(gl,(phone?(i===0?650:800):1600)*scale,(phone?1408:1200)*scale)
  if(slot.i===i)return slot.image
  slot.bind()
  gl.clear(gl.DEPTH_BUFFER_BIT)
  onlyZ.start()
  onlyZ.matrix('camera',calibration[i].matrix)
  renderBand(band)
  slot.i=i
  return slot.image
 }
 function draw(target,view,i,fraction,d,tiles,room,time){
  if(!segments)return false
  const band=d<=4?0:d<=14?1:d<=68?2:3
  gl.bindVertexArray(vao)
  const first=depthFor(i),second=depthFor(i+1)
  const settled=room&&d<1.45 ? 1-smooth((d-.015)/1.435) : 0
  const roomMask=settled?depthFor(0):first
  gl.bindFramebuffer(gl.FRAMEBUFFER,target.buf)
  gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight)
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  light.start()
  light.set('clock',time)
  light.set('registration',settled?1-smooth(d/.084):0)
  light.texture('firstMask',4,first);light.texture('secondMask',5,second)
  const a=tiles[i],b=tiles[i+1]
  light.texture('first',0,a.image);light.texture('second',1,b.image)
  light.rect('firstRect',...a.box);light.rect('secondRect',...b.box)
  light.matrix('firstView',calibration[i].matrix)
  light.matrix('secondView',calibration[i+1].matrix)
  light.pair('nearPlane',calibration[i].near,calibration[i+1].near)
  light.matrix('roomView',calibration[0].matrix)
  light.texture('roomMask',6,roomMask)
  light.texture('liveRoom',7,room?.tex||a.image)
  light.pair('crop',room?.x||1,room?.y||1)
  light.set('settled',settled)
  light.set('d',d)
  light.matrix('camera',reproject(view,world,camera))
  // The rail already eases. A second ease here would pulse the
  // contrast once per exposure as the camera crosses the block.
  light.set('delta',fraction)
  renderBand(band)
  basin.draw(camera,d,view.fx)
  target.end()
  gl.bindVertexArray(null)
  return true
 }
 function prime(inside){
  if(!segments)return
  gl.enable(gl.DEPTH_TEST)
  gl.bindVertexArray(vao)
  const i=inside?0:distances.length-2
  depthFor(i);depthFor(i+1)
  gl.bindVertexArray(null)
  gl.bindFramebuffer(gl.FRAMEBUFFER,null)
  gl.disable(gl.DEPTH_TEST)
 }
 return {draw,prime,setup,trim}
}
