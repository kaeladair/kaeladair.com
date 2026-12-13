import {screenSize} from './rail.js'
import {wind} from './wind'
import {district} from './district'
import {railVisibility} from './railVisibility'
import {aim} from './path'
import {night} from './night.js'
import {
 WebGLRenderer,Scene,Mesh,ShaderMaterial,DoubleSide,Matrix4,Vector2,Texture,CanvasTexture,
 LinearFilter,LinearMipmapLinearFilter,SRGBColorSpace,NoColorSpace,SphereGeometry,BackSide,Sphere,Vector3,
} from 'three'
import {createCamera,region} from './geometry'
import {reflection,waterGLSL,waves} from './water'
import {textureFor} from './flight'
import {ambience} from './atmosphere'
import {terminalGLSL,terminalCanvas} from './terminal'
import {profileGLSL} from './profile.js'
import {monitorTrack,profileTexture,releaseRaster} from './monitor.js'
import {steam} from './steam'
import {projectors,projectedUniforms,projectorFrag,frameCamera,frameFit,viewMatrix,smooth} from './flight'
import {lateTraffic,streetGLSL} from './traffic'
import {basin} from './skyline'
import {shutter} from './shutter'
const vert=`

uniform float time;
attribute float kind;
attribute vec3 surface;
varying vec3 wp,undeformed;
varying vec3 nrm;

varying float typeId;
varying vec3 diffuse;
${wind}
void main(){
 vec3 pos=bendPlant(position,kind,time);
 typeId=kind;
 undeformed=position;wp=pos;diffuse=surface;nrm=normal;
 // Kind is constant per triangle. Clip invisible glass here so opaque
 // fragments can be rejected by the depth buffer before shading.
 gl_Position=kind==17. ? vec4(0.,0.,-2.,1.) : projectionMatrix*modelViewMatrix*vec4(pos,1.);
}
`
const frag=`
varying vec3 undeformed;
${projectorFrag}
uniform sampler2D crtMap;
uniform sampler2D profileMap;
uniform float profileSeconds;
uniform sampler2D mirrorTex;
uniform float time;
uniform vec2 bakeSize;
varying vec3 wp,nrm,diffuse;
varying float typeId;
${waves}
${waterGLSL}
${terminalGLSL}
${profileGLSL}
float hash(vec2 uv){
 vec3 x=fract(uv.xyx*.1031);x+=dot(x,x.yzx+33.33);return fract((x.x+x.y)*x.z);
}
float softnoise(vec2 q){
 vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float caustic(vec2 p,float t){
 p*=vec2(1.38,1.9);
 vec2 g=p*2.3+vec2(-t*.38,t*.3);
 p+=.41*vec2(cos(g.y+1.34*sin(g.x+t)),sin(g.x+.89*cos(g.y-t)));
 float a=sin(p.y*3.7+1.7*cos(p.x*2.1-t*.57)+t*.44)+.69*sin(p.x*4.27-t*.65);
 float b=cos(p.x*4.7+1.31*sin(p.y*3.18-t*.42)+t*.35)+.57*cos(p.y*5.36+t*.32);
 float streak=.44/(1.+21.*a*a)+.36/(1.+13.*b*b);
 return .61*streak+.26*streak*streak+.03*(a+b);
}
vec3 grade(vec3 c,vec2 st){
 float grain=(hash(gl_FragCoord.xy+vec2(mod(floor(time*19.),98.),0.))-.5);
 vec2 q=st-.5;
 float edge=min(.54,dot(q,q));
 c*=vec3(.994,1.003,1.034)*(1.028-.35*edge);
 c+=grain*(.008+.014*sqrt(min(1.,c.g)));
 return max(c,vec3(.003,.005,.008));
}

${ambience}
${streetGLSL}
${district}
void main(){
 vec3 p=wp;
 vec3 ray=normalize(p-cameraPosition);
 vec3 n=normalize(nrm);
 vec3 light=exposure(undeformed,n,diffuse);
 float nearEnough=1.-smoothstep(2.,12.,travel);
 vec3 c=light;
 float t=time;
 int k=int(typeId+.5);
 if(k==1){
  if(travel<26.)c=pool(p,ray,t*.86,light);
 }else if(k==2){
  float side=.3+.7*abs(dot(n,vec3(.5,-.6,.61)));
  c=mix(light,vec3(.004,.007,.012)+min(light,.043)*.39+vec3(.009,.014,.019)*side,smoothstep(5.,9.,p.z));
 }else if(k==3){
  if(monitor<.86)c=mix(light,terminal(p,light,t,crtMap),1.-smoothstep(4.,22.,travel));
  if(monitor>.65)c=mix(c,profile(p,light,profileSeconds,profileMap),smoothstep(.65,.86,monitor));
 }else if(k==4||k==5){
  float sun=abs(dot(n,normalize(vec3(.1,-.44,.83))));
  float sway=clamp(dot(wp-undeformed,vec3(3.5,-2.2,4.1)),-.047,.047);
  c*=.948+.137*sun+sway;
  float fresnel=pow(1.-clamp(abs(dot(n,ray)),.0,1.),2.);
  float rim=pow(max(0.,dot(reflect(ray,n),normalize(vec3(-.63,-.33,.62)))),14.);
  float spill=smoothstep(.32,2.,p.z)*(1.-smoothstep(-.35,.12,p.x));
  c+=vec3(.006,.012,.008)*sun+vec3(.018,.022,.014)*spill*sun;
  c+=vec3(.032,.053,.059)*(rim+.22*fresnel)+diffuse*(.025+.076*spill)*(.36+.64*sun);
 }else if(k==6){
  float h=sin(p.z*3.9+.41*t)*.19+sin(t*1.94+21.*p.x)*.024;
  float glint=pow(abs(dot(n,normalize(vec3(-.116+h,-.804,.618)))),24.);
  c+=glint*vec3(.169,.214,.284);
 }else if(k==15){
  c*=.92+.08*smoothstep(.12,.25,fract(time*1.16+p.y*39.));
 }
 c=illumination(c,p,n,ray,t,k,nearEnough);
 float farFade=smoothstep(136.,440.,travel);
 vec3 haze=vec3(.043,.062,.079);
 if(travel>62.){
   c=mix(c,haze,.3*farFade);
   vec3 rooftops=vec3(.038,.056,.072)*(.6+.4*max(0.,n.z));
   c=mix(c,rooftops,smoothstep(275.,526.,travel));
 }
 if(travel>14.)c=streetExposure(c,p,n,time);
 if(travel>45.){
  float edge=smoothstep(218.,391.,max(abs(p.x),abs(p.y)));
  vec3 floorLight=districtFloor(p.xy,min(55.,length(fwidth(p.xy))),length(p.xy));
  c=mix(c,floorLight,edge);
 }
 gl_FragColor=vec4(grade(c,gl_FragCoord.xy/bakeSize),1.);
}
`

export async function createCourtyard(canvas,geo,shots,source,initial,peaks,checkpoint){
 const lite=initial.lite
 const renderer=new WebGLRenderer({canvas,powerPreference:'high-performance',antialias:!lite,alpha:false,stencil:false})
 renderer.debug.onShaderError=(gl,program,v,f)=>{throw new Error([gl.getProgramInfoLog(program),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f)].join('\n'))}
 renderer.setPixelRatio(1)
 const scene=new Scene(),camera=createCamera()
 const time={value:0}
 const crtMap=new CanvasTexture(terminalCanvas());crtMap.minFilter=LinearMipmapLinearFilter
 crtMap.onUpdate=releaseRaster
 const pane=textureFor(shots[2][1])
 renderer.initTexture(pane)
 // Culling and draw sorting use the same world bound in both lenses.
 // A standalone file can also compute it locally without the build step.
 if(typeof __COURT_BOUND__!=='undefined'){
  const [x,y,z,r]=__COURT_BOUND__
  geo.boundingSphere=new Sphere(new Vector3(x,y,z),r)
 }else geo.computeBoundingSphere()
 if(initial.restOnly)geo.attributes.surface.onUpload(function(){this.array=null})
 if(checkpoint)await checkpoint()
 const rail=await railVisibility(geo,initial.restOnly)
 const mirror=reflection(renderer,geo,textureFor(shots[2][0]),lite,rail.mirror())
 const uniforms={...projectedUniforms,mirrorTex:{value:mirror.texture},crtMap:{value:crtMap},time,reflectionMatrix:{value:mirror.matrix},glassLight:{value:pane},bakeSize:{value:new Vector2()},screenHeight:{value:720},
  monitor:{value:0},profileMap:{value:null},profileSeconds:{value:-1},
  depthCrop0:{value:[1,1]},depthCrop1:{value:[1,1]}}
 const mat=new ShaderMaterial({uniforms,side:DoubleSide,vertexShader:vert,fragmentShader:frag})
 // The compact indoor visibility mesh omits the distant albedo attribute.
 mat.defaultAttributeValues.surface=[.26,.23,.2]
 const structure=new Mesh(geo,[mat]);structure.frustumCulled=false
 const vapour=steam(time)
 const city=initial.restOnly?null:basin(uniforms)
 const vehicles=initial.restOnly?null:lateTraffic(uniforms)
 if(vehicles)scene.add(vehicles.fleet)
 const projected=projectors(renderer,geo,shots,lite,rail)
 const blur=initial.restOnly?null:shutter(renderer,source,lite,peaks,scene,uniforms.travel)
 scene.add(structure,vapour)
 if(city)scene.add(city)
 const sky=new Mesh(new SphereGeometry(1150,24,16),new ShaderMaterial({side:BackSide,depthWrite:false,uniforms,
  vertexShader:`varying vec3 direction;void main(){direction=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);gl_Position.z=min(gl_Position.z,gl_Position.w);}`,
  fragmentShader:`varying vec3 direction;uniform float travel,time;
   ${night}
   ${district}
   void main(){
   vec3 v=normalize(direction);
   vec3 color=nightSky(v,time,travel,fwidth(asin(clamp(v.z,-1.,1.))));
   if(travel>45.)color=outerCity(cameraPosition,v,color);
   float grain=n(gl_FragCoord.xy+mod(floor(time*13.),112.))-.5;
   gl_FragColor=vec4(color+grain*.009,1.);
  }`
 }))
 sky.renderOrder=-10;sky.frustumCulled=false
 scene.add(sky)
 let fit,screenHeight=720,rest,track=null,pending=null
 function beginMonitor(data,phone){
  phone=!!phone
  if(fit?.phone!==phone||!data?.ranges)throw Error('Monitor view changed')
  pending?.cancel()
  const next=monitorTrack(renderer,projected.prepare(phone)[0],data,phone,geo.boundingSphere)
  let raster=null,staged=false,added=0
  function prepareRaster(){
   if(!uniforms.profileMap.value&&!raster)raster=profileTexture(renderer)
  }
  function cancel(){
   if(pending!==batch)return
   pending=null
   raster?.dispose()
   next.dispose()
  }
  function add(i,bitmap){
   if(pending!==batch)throw Error('Monitor upload cancelled')
   try{
    next.add(i,bitmap)
    if(++added===3)prepareRaster()
   }catch(error){cancel();throw error}
  }
  function stage(){
   if(pending!==batch)return false
   if(staged)return true
   try{
    if(fit.phone!==phone||!next.finish()){cancel();return false}
    prepareRaster()
    staged=true
    return true
   }catch(error){cancel();throw error}
  }
  function finish(){
   if(!stage())return false
   if(raster)uniforms.profileMap.value=raster
   track?.dispose()
   track=next
   pending=null
   return true
  }
  const batch={add,stage,finish,cancel,phone}
  pending=batch
  return batch
 }
 function prepareMonitor(data,pictures,phone){
  if(!fit||fit.phone!==!!phone)return false
  if(pictures?.length!==8)throw Error('Incomplete monitor track')
  const batch=beginMonitor(data,phone)
  for(let i=0;i<8;i++)batch.add(i,pictures[i])
  return batch.finish()
 }
 function size(options){
  const {width,height}=options
  const [w,h]=screenSize(options)
  screenHeight=h
  renderer.setSize(w,h,false)
  blur?.size(w,h,width,height)
  uniforms.bakeSize.value.set(w,h)
  const next=frameFit(width,height)
  if(!shots[+next.phone])return
  if(pending&&pending.phone!==next.phone)pending.cancel()
  if(track&&track.phone!==next.phone){
   track.dispose()
   track=null
  }
  if(!rest||fit.phone!==next.phone){
   // Use the complete overscan frame for this lens, so this index buffer
   // remains valid when browser toolbars or a resize change the crop.
   const visible=rail.rest(next.phone)
   if(rest&&rail.valid){
    // Static attributes are shared with the moving camera.
    for(const key of Object.keys(rest.attributes))rest.deleteAttribute(key)
    rest.dispose()
   }
   rest=visible
  }
  fit=next
  projected.prepare(fit.phone)
 }
 function draw(seconds,d=0,travel=null){
  time.value=seconds
  const {a,phone,film}=fit
  const u=d===0&&track&&travel?.monitor>0?Math.min(1,travel.monitor):0
  // Once inside, most sky fragments can be skipped using the depth buffer.
  sky.renderOrder=d===0?10:-10
  if(u){
   structure.geometry=track.draw(camera,uniforms,a,u,travel.profileSeconds??-1)
   if(track.reflection)mirror.update(camera,u,true)
  }else{
   uniforms.monitor.value=0
   frameCamera(camera,d,phone,a,film)
   if(travel?.drift)aim(camera,travel.drift,d)
   structure.geometry=d===0?rest:rail.moving(d,phone)
   projected.update(d,phone,uniforms)
  }
  if(!u)mirror.update(camera,d)
  uniforms.screenHeight.value=Math.min(screenHeight,1160)
  if(city)city.visible=d>3.4
  vehicles?.update(seconds,d)
  structure.visible=d<2950
  vapour.visible=d<8.
  if(blur&&travel&&d>.205)blur.render(scene,camera,d,travel.motion,travel.zoom,travel.mark,travel.rect)
  else renderer.render(scene,camera)
 }
 // Keep shader compilation, projector uploads and the first full draw in
 // separate tasks on phones that lack offscreen WebGL.
 if(checkpoint){
  if(renderer.extensions.has('KHR_parallel_shader_compile'))await renderer.compileAsync(scene,camera)
  await checkpoint()
 }
 size(initial)
 if(checkpoint)await checkpoint()
 if(initial.restOnly&&fit)draw(0)
 if(!fit||initial.restOnly)return {draw,size,renderer,scene,camera,structure,beginMonitor,prepareMonitor}
 draw(0)
 const middle={x:initial.width/2,y:initial.height/2}
 draw(0,60,{motion:.04,zoom:13,mark:middle,rect:{left:0,top:0,width:initial.width,height:initial.height}})
 draw(0)
 return {draw,size,renderer,scene,camera,structure,beginMonitor,prepareMonitor}
}
