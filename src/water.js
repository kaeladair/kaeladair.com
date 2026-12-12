import {WebGLRenderTarget,LinearMipmapLinearFilter,Scene,Mesh,DoubleSide,ShaderMaterial,HalfFloatType,UnsignedByteType,Vector3,Matrix4,PerspectiveCamera} from 'three'
import {region} from './geometry.js'

// The incident radiance comes from a Cycles capture just above the pool.
// Draw the architecture again from the reflected camera. This keeps occlusion
// and parallax at the coping, palms, handrail and steps as the camera drops.
export function reflection(renderer,geo,light,lite=false,stationary=null){
 const fp=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
 const target=new WebGLRenderTarget(lite?896:1536,lite?688:1024,{type:fp?HalfFloatType:UnsignedByteType,generateMipmaps:true,minFilter:LinearMipmapLinearFilter})
 const camera=new PerspectiveCamera(),forward=new Vector3(),matrix=new Matrix4()
 const scene=new Scene()
 const mat=new ShaderMaterial({
  side:DoubleSide,uniforms:{incident:{value:light}},
  vertexShader:`
  varying vec3 p,albedo;varying float k;
  attribute float kind;attribute vec3 surface;
  void main(){p=position;albedo=surface;k=kind;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
  varying vec3 p,albedo;varying float k;
  uniform sampler2D incident;
  void main(){
   if(p.z<-.174)discard;
   vec3 r=normalize(p-vec3(-4.151,-1.062,-.133));
   vec2 uv=vec2(.5+atan(r.x,r.y)*.15915494,.5+asin(r.z)*.31830989);
   vec3 light=texture2D(incident,vec2(uv.x,1.-uv.y),-.62).rgb;
   // Values above display white keep the tiny area sources luminous after
   // a narrow reflection has passed through several levels of filtering.
   vec3 c=light*(1.+smoothstep(.46,.96,light.r)*1.73);
   if(abs(k-14.)<.25)c=vec3(3.52,2.02,1.016);
   if(abs(k-2.)<.25)c*=.37;
   if(abs(k-6.)<.25)c=.94*light+.33*vec3(.16,.24,.37);
   gl_FragColor=vec4(c,1.);
  }`})
 let moving
 const full=()=>moving??(moving=region(geo,[-33,-18,-.18],[12,23,31],true))
 const model=new Mesh(stationary||full(),mat)
 model.frustumCulled=false
 scene.add(model)
 let previous,zoom,rise
 const prior=new Vector3()
 function update(main,d,monitor=false){
  if(d>24.2)return
  main.getWorldDirection(forward)
  const projection=main.projectionMatrix.elements
  // The mirror has optical overscan. Reuse it for small changes of view.
  // Rays sample the previous projection matrix, never the new lens.
  if(d===0&&previous===0&&main.aspect===camera.aspect&&zoom===projection[0]&&
     Math.abs(projection[9]-rise)<.11&&prior.dot(forward)>.9976&&
     Math.abs(main.position.x-camera.position.x)<.001)return
  previous=d;prior.copy(forward);zoom=projection[0];rise=projection[9]
  camera.position.copy(main.position);camera.position.z=-.356-main.position.z
  camera.aspect=main.aspect
  forward.z*=-1
  camera.up.set(0,0,1)
  camera.lookAt(forward.add(camera.position))
  camera.updateMatrixWorld(true)
  camera.projectionMatrix.copy(main.projectionMatrix)
  const m=camera.projectionMatrix.elements
  m[0]/=1.25;m[5]/=1.29;m[9]/=-1.29
  // The offline proof uses the deck as an occluder. Keep every near-plane
  // corner below it. Any other eye, or extreme projection, uses full geometry.
  const reach=main.near*Math.hypot(1,(1+Math.abs(m[8]))/m[0],(1+Math.abs(m[9]))/m[5])
  model.geometry=stationary&&(d===0||monitor&&d<.125)&&reach<1?stationary:full()
  matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  renderer.setRenderTarget(target)
  renderer.setClearColor(0x0c1424)
  renderer.render(scene,camera)
  renderer.setRenderTarget(null)
 }
 return {texture:target.texture,matrix,update}
}

// Short capillary ripples travel across long, lower-frequency swells. Waves
// turn and disperse after hitting the curved lip. Unit of length is a metre.
export const waves=`
float waveHeight(vec2 x,float t){
 vec2 a=vec2(x.x*.93-x.y*.37,x.x*.37+x.y*.93);
 float longA=sin(dot(a,vec2(3.27,2.18))-.99*t);
 float longB=cos(dot(a,vec2(-2.93,5.84))+1.69*t+.41*longA);
 a+=vec2(longB,longA)*.055;
 float h=.0031*longA+.0024*longB;
 h+=.00216*sin(dot(a,vec2(6.76,-4.514))-1.99*t+.61*longB);
 h+=.00137*cos(dot(a,vec2(13.27,6.4))+2.63*t+.51*longA);
 float chop=sin(dot(a,vec2(-7.48,19.2))-3.04*t+longA);
 float crossWave=cos(dot(a,vec2(16.88,15.1))+3.39*t-.59*chop);
 float backwash=sin(dot(a,vec2(-30.46,4.18))+4.01*t+longA+.33*crossWave);
 h+=.00088*chop+.00058*crossWave+.000411*backwash;
 h+=.00018*sin(dot(a,vec2(14.018,49.521))-5.65*t+crossWave+chop);
 h+=.000164*cos(dot(a,vec2(-53.,-23.))-5.87*t+backwash+chop);
 return h;
}
`
export const waterGLSL=`
uniform mat4 reflectionMatrix;
float lampOnWater(vec3 p,vec3 r,vec3 source,float angle){
 vec3 l=normalize(source-p);
 float a=max(0.,1.-dot(l,r));
 return exp(-a*angle)+.119*exp(-a*angle*.14);
}
// Follow a refracted ray past the waterline. Coordinates are the same
// stainless tube centres and pressed steps as the full above-water model.
vec3 underLadder(vec3 tileLight,vec2 start,vec3 ray,float dist,float t){
 mat2 local=mat2(.756342,-.654177,.654177,.756342);
 vec2 p=local*(start-vec2(-1.711085,-.571106));
 if(abs(p.x)>.67||abs(p.y)>1.69)return tileLight;
 vec2 slope=local*ray.xy;
 vec3 c=tileLight;
 float nearest=dist;
 for(int j=0;j<2;j++){
  vec2 delta=p-vec2(0.,.27*(float(j)*2.-1.));
  float at=clamp(-dot(delta,slope)/max(.0001,dot(slope,slope)),.0,nearest);
  vec2 v=delta+slope*at;
  float radial=length(v);
  float depth=-at*ray.z;
  if(radial<.028&&depth<.938){
   float glint=exp(-abs(radial-.013)*230.);
   vec3 rail=vec3(.052,.179,.283)+glint*vec3(.18,.258,.291);
   c=mix(c,rail,(1.-smoothstep(.017,.026,radial))*exp(-depth*1.6));
   nearest=at;
  }
 }
 for(int j=0;j<4;j++){
  float height=.083+.254*float(j);
  float at=-height/ray.z;
  vec2 v=abs(p+slope*at);
  if(v.x<.059&&v.y<.255&&at<nearest){
   float edge=smoothstep(.036,.049,v.x)+smoothstep(.227,.252,v.y);
   float lamp=.82+.18*cos(23.*v.y+3.8*t+sin(145.*v.x));
   vec3 tread=vec3(.021,.088,.133)+.011*cos(598.*v.x)+edge*vec3(.119,.22,.264);
   c=mix(c,tread*lamp,(1.-smoothstep(.049,.059,v.x))*exp(-height*1.75));
   break;
  }
 }
 float ripple=abs(length(vec2(p.x,abs(p.y)-.27))-.029);
 return c+vec3(.127,.206,.287)*exp(-ripple*294.);
}
vec3 pool(vec3 position,vec3 ray,float t,vec3 baked){
 vec2 pt=position.xy;
 float h=waveHeight(pt,t);
 float sx=(waveHeight(pt+vec2(.011,0),t)-h)/.011;
 float sy=(waveHeight(pt+vec2(0,.011),t)-h)/.011;
 vec3 n=normalize(vec3(-sx,-sy,1.));
 vec3 r=reflect(ray,n);
 float facing=clamp(dot(n,-ray),0.,1.);
 float fresnel=.0204+.9796*pow(1.-facing,5.);
 vec3 flatDirection=vec3(ray.xy,-ray.z);
 vec4 proj=reflectionMatrix*vec4(mix(flatDirection,r,.821),0.);
 vec2 uv=.5+.5*proj.xy/max(.006,proj.w);
 float bound=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
 float fade=smoothstep(0.,.048,bound);
 vec3 reflected=mix(vec3(.021,.047,.085),texture2D(mirrorTex,clamp(uv,.0,1.),-1.41).rgb,fade);
 // Trace the refracted ray to the first contact with the oval wall or floor.
 vec3 sub=refract(ray,n,.749);
 vec2 center=pt-vec2(-7.1,.31);
 mat2 local=mat2(.93,.37,-.37,.93);
 vec2 axes=vec2(6.835,2.223);
 vec2 start=local*center/axes;
 vec2 dir=local*sub.xy/axes;
 float q=dot(dir,dir),b=dot(start,dir);
 float sideHit=(sqrt(max(.0,b*b-q*(dot(start,start)-1.)))-b)/max(.000001,q);
 float dist=min(sideHit,1.362/max(.001,-sub.z));
 vec3 tile=position+dist*sub;
 float shelf=1.-smoothstep(.08,.15,dist);
 float deep=1.-exp(-dist*1.56);
 float lt=distance(tile,vec3(-1.64,-1.531,-.54));
 float farLight=distance(tile,vec3(-8.712,3.162,-.779));
 float haloA=.38/(.48+.63*lt*lt)+.29/(.52+farLight*farLight);
 float dim=1.-.26*smoothstep(.85,1.06,length(start));
 float flicker=.926+.069*sin(11.*tile.y+sin(tile.x*6.+11.*sy)+t*.84)+.055*sin(tile.y*5.3+7.*tile.x-t*.51);
 vec3 base=vec3(.009,.075,.159)+vec3(.005,.055,.108)*deep;
 base+=vec3(.011,.192,.352)*haloA;
 vec3 tileLight=base*dim*flicker+vec3(.013,.03,.036)*shelf;
 if(travel<14.)tileLight=underLadder(tileLight,pt,sub,dist,t);
 // Bright glints occupy a tiny fraction of the surface. Decrease their
 // peak with distance so they integrate to a soft reflection from above.
 float spec=lampOnWater(position,r,vec3(-14.83,6.545,1.935),7400.)
           +lampOnWater(position,r,vec3(-14.83,6.545,4.695),5600.)
           +.83*lampOnWater(position,r,vec3(-8.388,6.545,4.695),6400.);
 float sheen=pow(max(.0,1.-abs(r.z-.473)),11.)*(.3+min(.53,lt*.28));
 vec3 water=sqrt(max(vec3(.0),tileLight*tileLight*(1.-fresnel)+reflected*reflected*(.067+.805*fresnel)));
 water+=vec3(.006,.037,.09)*sheen+spec*vec3(.84,.458,.201)*(.41+fresnel);
 water+=vec3(.0,.018,.047)*smoothstep(-.031,.042,-sy);
 vec3 distant=mix(clamp(baked,vec3(.006,.018,.068),vec3(.223,.377,.566)),tileLight,.26);
 return mix(water,distant,.055+.945*smoothstep(1.3,24.,travel));
}
`
