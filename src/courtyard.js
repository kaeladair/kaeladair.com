import {
 WebGLRenderer,Scene,Mesh,ShaderMaterial,DoubleSide,Matrix4,Vector2,Texture,CanvasTexture,
 LinearFilter,LinearMipmapLinearFilter,SRGBColorSpace,NoColorSpace,SphereGeometry,BackSide,
} from 'three'
import {readGeometry,createCamera,region} from './geometry'
import {reflection,waterGLSL,waves} from './water'
import {textureFor} from './flight'
import {ambience} from './atmosphere'
import {terminalGLSL,terminalCanvas} from './terminal'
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
void main(){
 vec3 pos=position;
 typeId=kind;

 if(abs(kind-2.)<.25){
  float t=time*.57;
  float flex=smoothstep(5.,16.,pos.z);
  float breeze=.069*sin(t+pos.x*.59)+.026*sin(2.1*t+pos.y*2.6+pos.z*1.3)+.023*sin(.37*t+pos.y*.3);
  pos.x+=breeze*flex;
  pos.y+=.052*flex*cos(t*.79-pos.x*.6);
  pos.z+=.026*flex*sin(t*2.47+pos.y*1.27+pos.z*1.36);
 }
 if(abs(kind-4.)<.25){
  float f=smoothstep(.13,1.58,pos.z);
  pos.x+=f*(.008*sin(time*1.54+pos.y*4.+pos.x)+.004*sin(time*2.64+pos.x*4.1));
  pos.z+=f*.006*sin(time*.71+pos.y*3.5);
 }
 undeformed=position;wp=pos;diffuse=surface;nrm=normal;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
}
`
const frag=`
varying vec3 undeformed;
${projectorFrag}
uniform sampler2D crtMap;
uniform sampler2D mirrorTex;
uniform float time;
uniform vec2 bakeSize;
varying vec3 wp,nrm,diffuse;
varying float typeId;
${waves}
${waterGLSL}
${terminalGLSL}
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
void main(){
 if(abs(typeId-17.)<.25)discard;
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
  c=mix(light,terminal(p,light,t,crtMap),1.-smoothstep(4.,22.,travel));
 }else if(k==4||k==5){
  float sun=abs(dot(n,normalize(vec3(.1,-.44,.83))));
  c*=.916+.147*sun+.041*sin(4.4*p.x+3.18*p.y+t*1.17);
  c+=vec3(.012,.026,.017)*sun;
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
 gl_FragColor=vec4(grade(c,gl_FragCoord.xy/bakeSize),1.);
}
`

export async function createCourtyard(canvas,bytes,shots,source,initial){
 const geo=await readGeometry(bytes)
 const lite=initial.lite
 const renderer=new WebGLRenderer({canvas,powerPreference:'high-performance',antialias:!lite,alpha:false,stencil:false})
 renderer.debug.onShaderError=(gl,program,v,f)=>{throw new Error([gl.getProgramInfoLog(program),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f)].join('\n'))}
 renderer.setPixelRatio(1)
 const scene=new Scene(),camera=createCamera()
 const time={value:0}
 const crtMap=new CanvasTexture(terminalCanvas());crtMap.minFilter=LinearMipmapLinearFilter
 const mirror=reflection(renderer,geo,textureFor(shots[2][0]),lite)
 const pane=textureFor(shots[2][1])
 renderer.initTexture(pane)
 const closeGeo=region(geo,[-42,-11,-1.64],[8,28,33])
 const midGeo=region(geo,[-56,-24,-1.64],[41,58,36])
 for(const geometry of [geo,midGeo,closeGeo])geometry.computeBoundingSphere()
 const uniforms={...projectedUniforms,mirrorTex:{value:mirror.texture},crtMap:{value:crtMap},time,reflectionMatrix:{value:mirror.matrix},glassLight:{value:pane},bakeSize:{value:new Vector2()},screenHeight:{value:720}}
 const mat=new ShaderMaterial({uniforms,side:DoubleSide,vertexShader:vert,fragmentShader:frag})
 const structure=new Mesh(geo,mat);structure.frustumCulled=false
 const vapour=steam(time)
 const city=basin(uniforms)
 const vehicles=lateTraffic(uniforms)
 scene.add(vehicles.fleet)
 const projected=projectors(renderer,geo,shots,lite)
 const blur=shutter(renderer,source,lite)
 scene.add(structure,vapour,city)
 const sky=new Mesh(new SphereGeometry(1150,24,16),new ShaderMaterial({side:BackSide,depthWrite:false,uniforms,
  vertexShader:`varying vec3 direction;void main(){direction=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`,
  fragmentShader:`varying vec3 direction;uniform float travel,time;
   float n(vec2 p){vec3 v=fract(p.xyx*.1367);v+=dot(v,v.zxy+19.173);return fract((v.x+v.z)*v.y);}
   float band(vec2 p){
    vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
    return mix(mix(n(a),n(a+vec2(1,0)),b.x),mix(n(a+vec2(0,1)),n(a+1.),b.x),b.y);
   }
   void main(){
   vec3 v=normalize(direction);
   float az=atan(v.x,v.y);
   float el=asin(clamp(v.z,-1.,1.));
   float h=smoothstep(.028,.91,el);
   vec2 layer=vec2(az*3.81-time*.005,el*12.4+.19*sin(az*9.7));
   float clouds=.54*band(layer)+.265*band(layer*2.4)+.12*band(layer*5.87)+.075*band(layer*14.);
   vec3 color=mix(vec3(.059,.095,.162),vec3(.011,.022,.057),h);
   color+=vec3(.076,.067,.042)*(clouds-.436)*exp(-2.3*abs(el-.221));
   color+=vec3(.027,.011,.006)*exp(-14.*abs(.04-el))*(.25+clouds);
   color=mix(color,vec3(.029,.041,.052)+(.003+clouds*.006)*smoothstep(-.16,.03,el),smoothstep(34.,283.,travel));
   // A long, nearly level approach. Unresolved point with a faint optical
   // halo, intermittent strobe and a warmer landing light.
   float path=fract(time/203.+.258);
   vec2 angle=vec2(mix(-1.34,.87,path),.341-.132*path);
   vec2 offset=vec2(az,el)-angle;
   float radius=max(.00108,fwidth(el)*.89);
   vec2 uv=offset*vec2(.81,1.23)/radius;
   float flash=pow(max(0.,cos(time*5.37+.84)),56.);
   float detail=exp(-dot(uv,uv)*1.74)+.049*exp(-.134*dot(uv,uv));
   color+=detail*(vec3(.54,.418,.293)+flash*vec3(.299,.374,.53))*(1.-smoothstep(11.,112.,travel));
   float grain=n(gl_FragCoord.xy+mod(floor(time*13.),112.))-.5;
   gl_FragColor=vec4(color+grain*.009,1.);
  }`
 }))
 sky.renderOrder=-10;sky.frustumCulled=false
 scene.add(sky)
 let fit,screenHeight=720,rest
 function size(options){
  const {width,height,dpr:devicePixelRatio}=options
  const dpr=Math.min(Math.max(1,devicePixelRatio),Math.sqrt((lite?3030000:8310000)/(width*height)))
  const w=Math.round(width*dpr),h=Math.round(height*dpr)
  screenHeight=h
  renderer.setSize(w,h,false)
  blur.size(w,h,width,height)
  uniforms.bakeSize.value.set(w,h)
  const next=frameFit(width,height)
  if(!shots[+next.phone])return
  if(!rest||fit.phone!==next.phone){
   // Use the complete overscan frame for this lens, so this index buffer
   // remains valid when browser toolbars or a resize change the crop.
   const cam=frameCamera(createCamera(),0,next.phone,next.phone?1360/2946:4/3)
   const visible=region(geo,[-42,-11,-1.64],[8,28,33],false,viewMatrix(cam))
   if(rest){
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
  frameCamera(camera,d,phone,a,film)
  structure.geometry=d===0?rest:d<4.2?closeGeo:d<12?midGeo:geo
  mirror.update(camera,d)
  projected.update(d,phone,uniforms)
  uniforms.screenHeight.value=Math.min(screenHeight,1160)
  city.visible=d>3.4
  vehicles.update(seconds,d)
  structure.visible=d<2950
  vapour.visible=d<8.
  if(travel&&d>.205)blur.render(scene,camera,d,travel.motion,travel.zoom,travel.mark,travel.rect)
  else renderer.render(scene,camera)
 }
 size(initial)
 if(!fit)return {draw,size,renderer,scene,camera,structure}
 draw(0)
 const middle={x:initial.width/2,y:initial.height/2}
 draw(0,60,{motion:.04,zoom:13,mark:middle,rect:{left:0,top:0,width:initial.width,height:initial.height}})
 draw(0)
 return {draw,size,renderer,scene,camera,structure}
}
