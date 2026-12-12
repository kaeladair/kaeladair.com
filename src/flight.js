import {PerspectiveCamera,Vector3,Matrix4,WebGLRenderTarget,DepthTexture,UnsignedShortType,RedFormat,
  Texture,LinearFilter,LinearMipmapLinearFilter,NearestFilter,NoColorSpace,ShaderMaterial,DoubleSide,Mesh,Scene} from 'three'
import {eye} from './geometry.js'
const R=Math.PI/180
const temp=new Vector3()
import {distances} from './rail.js'
export {distances}
import {optics,clamp} from './rail.js'
export {clamp,smooth,frameFit} from './rail.js'
export function frameCamera(cam,d,phone,ratio,film=1){
 const start=phone?[2.02,-3.57,1.59]:eye
 const angle=phone?15.4*R:Math.asin(.38)
 const x=Math.sin(angle),y=Math.cos(angle)
 const {h,s,lens,rise}=optics(d,phone)
 cam.up.set(0,0,1)
 cam.position.set(start[0]+x*s,start[1]-y*s,start[2]+h)
 cam.lookAt(temp.set(start[0]-x*3.8,start[1]+y*3.8,start[2]+h))
 cam.aspect=ratio
 cam.near=Math.max(.035,Math.min(80,d*.006))
 cam.far=Math.max(1280,2200+d*4)
 cam.fov=Math.atan(18*film/ratio/lens)*360/Math.PI
 cam.clearViewOffset()
 cam.updateProjectionMatrix()
 cam.projectionMatrix.elements[9]=rise*2*ratio/film
 cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
 cam.updateMatrixWorld(true)
 return cam
}
export function viewMatrix(cam){
 return new Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
}
export function textureFor(source,mip=true){
 const tex=new Texture(source)
 tex.flipY=false
 tex.colorSpace=NoColorSpace;tex.magFilter=LinearFilter;tex.minFilter=mip?LinearMipmapLinearFilter:LinearFilter
 tex.generateMipmaps=mip;tex.needsUpdate=true
 return tex
}
// A depth-only shader needs no full colour attachment. R8 is a complete
// WebGL 2 framebuffer and costs one byte per pixel. A tighter near plane
// keeps 16-bit depth accurate at the working distance of each projector.
export function projectorSize(phone,index,ratio){
 const w=phone?(index<3?752:454):(index<3?1408:768)
 return [w,Math.round(w/ratio)]
}
const maskVertex=`
attribute float kind;
void main(){
 gl_Position= (kind>16.9&&kind<17.1) ? vec4(0.,0.,-2.,1.) : projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const maskFragment=`
void main(){ gl_FragColor=vec4(0.); }
`
export function depthMaterial(){
 return new ShaderMaterial({side:DoubleSide,vertexShader:maskVertex,fragmentShader:maskFragment,colorWrite:false})
}
// A sampled light field. A depth test in each projector keeps a surface
// from picking up the light assigned to a nearer wall, leaf or baluster.
export function projectors(renderer,geometry,photographs,lite=false,rail){
 const material=depthMaterial()
 const caster=new Mesh(geometry,[material])
 const refs=[null,null]
 const dummies=new Scene()
 dummies.add(caster)
 function prepare(phone){
  if(refs[+phone])return refs[+phone]
  const inactive=1-Number(phone)
  if(refs[inactive]){
   for(const shot of refs[inactive]){
    shot.target?.dispose()
    shot.tex.dispose()
   }
   refs[inactive]=null
  }
  const shots=photographs[+phone]
  const set=shots.map((img,i)=>{
   const d=distances[i]
   const r=img.width/img.height
   const cam=frameCamera(new PerspectiveCamera(),d,phone,r,d===0?1:(phone?1.25:1.22))
   const shift=cam.projectionMatrix.elements[9]
   cam.near=Math.max(.16,d*.023)
   cam.updateProjectionMatrix()
   cam.projectionMatrix.elements[9]=shift
   if(shots.length===1){
    const light=textureFor(img,true)
    renderer.initTexture(light)
    return {camera:cam,matrix:viewMatrix(cam),tex:light,occlusion:null,target:null,nf:[cam.near,cam.far]}
   }
   const [wt,ht]=projectorSize(phone,i,r)
   const w=lite?Math.round(wt*.81):wt,h=lite?Math.round(ht*.81):ht
   const depth=new DepthTexture(w,h,UnsignedShortType)
   const target=new WebGLRenderTarget(w,h,{format:RedFormat,minFilter:NearestFilter,magFilter:NearestFilter,depthTexture:depth})
   renderer.setRenderTarget(target)
   caster.geometry=rail.moving(d,phone)
   renderer.render(dummies,cam)
   const light=textureFor(img,i===0)
   renderer.initTexture(light)
   return {camera:cam,matrix:viewMatrix(cam),tex:light,occlusion:depth,target,nf:[cam.near,cam.far]}
  })
  renderer.setRenderTarget(null);refs[+phone]=set
  return set
 }
 function put(set,idx,j,u){
  const shot=set[idx]
  u['key'+j].value=shot.matrix
  u['light'+j].value=shot.tex
  u['depth'+j].value=shot.occlusion
  u['range'+j].value=shot.nf
 }
 return {
  prepare,
  update(d,phone,u){
   const set=prepare(phone)
   let i=0
   while(i<set.length-2&&distances[i+1]<d)i++
   put(set,i,0,u)
   put(set,set.length>1?i+1:i,1,u)
   const t=clamp((d-distances[i])/(distances[i+1]-distances[i]))
   u.fraction.value=t
   u.travel.value=d
   u.phone.value=phone?1.:0.
  }
 }
}
export const projectedUniforms={key0:{},key1:{},light0:{},light1:{},depth0:{},depth1:{},range0:{},range1:{},fraction:{value:0},travel:{value:0},phone:{value:0}}
export const projectorFrag=`
uniform sampler2D lookMap;
uniform float look;
uniform sampler2D light0;
uniform sampler2D light1;
uniform sampler2D depth0;
uniform sampler2D depth1;
uniform vec2 depthCrop0,depthCrop1;
uniform vec2 range0,range1;
uniform mat4 key0,key1;
uniform float fraction,travel,phone,monitor;
vec4 shine(vec3 q,mat4 projector,sampler2D radiant,sampler2D shadow,vec2 limits,vec2 crop){
 vec4 a=projector*vec4(q,1.);
 vec2 uv=a.xy/a.w*.5+.5;
 vec2 m=min(uv,1.-uv);
 float ok=smoothstep(.0,.014,min(m.x,m.y))*step(.02,a.w);
 vec2 st=monitor>0.?uv*crop:uv;
 float depth=texture2D(shadow,st).r;
 float z=limits.x*limits.y/((1.-depth)*limits.y+depth*limits.x);
 float err=abs(a.w-z);
 float allowance=monitor>0. ? .0018+.003*max(0.,a.w) : .005+.00395*max(0.,a.w);
 float quality=1.-smoothstep(.63,2.23,err/allowance);
 // A texture footprint touching a closer object can borrow a narrow
 // bright rim. Prefer the other projector at those occluding edges.
 if(monitor>0.&&quality>0.){
  vec2 t=.85/vec2(textureSize(shadow,0));
  float h=min(min(texture2D(shadow,st+t).r,texture2D(shadow,st-t).r),
              min(texture2D(shadow,st+vec2(t.x,-t.y)).r,texture2D(shadow,st+vec2(-t.x,t.y)).r));
  float adjacent=limits.x*limits.y/((1.-h)*limits.y+h*limits.x);
  quality*=1.-.995*smoothstep(1.6,4.9,(a.w-adjacent)/allowance);
 }
 return vec4(texture2D(radiant,vec2(uv.x,1.-uv.y),-.15).rgb,ok*quality);
}
vec3 stationaryLight(vec3 p,mat4 projector,sampler2D radiant){
 vec4 st=projector*vec4(p,1.);
 vec2 uv=vec2(.5)+vec2(.5,-.5)*st.xy/max(.00002,st.w);
 vec3 c=texture2D(radiant,uv,-.15).rgb;
 if(look<=0.)return c;
 vec2 edge=min(uv,1.-uv);
 float margin=min(edge.x,edge.y);
 float w=smoothstep(.002,.064,margin)*step(.01,st.w);
 if(w>=1.)return c;
 vec3 v=normalize(p-cameraPosition);
 vec2 globe=vec2(.5+atan(v.x,v.y)*.159154943,.5-asin(clamp(v.z,-1.,1.))*.318309886);
 vec3 around=texture2D(lookMap,globe).rgb;
 return mix(around,c,w);
}
vec3 exposure(vec3 pos,vec3 n,vec3 albedo){
 // At the desk the eye and final projector coincide. Skip both depth
 // lookups and preserve the full contrast of the printed legends.
 if(monitor>=1.)return stationaryLight(pos,key1,light1);
 if(travel<.001&&monitor<=0.)return stationaryLight(pos,key0,light0);
 vec4 a=shine(pos,key0,light0,depth0,range0,depthCrop0);
 vec4 b=shine(pos,key1,light1,depth1,range1,depthCrop1);
 // View-dependent reflections and edge disocclusions move continuously.
 float x=(1.-fraction)*a.a,y=fraction*b.a;
 float keep=smoothstep(.0,.099,x+y);
 vec3 lit=(x*a.rgb+y*b.rgb)/max(.0001,x+y);
 vec3 base=albedo*vec3(.075,.092,.122)*(.74+.51*max(0.,n.z));
 vec3 missing=mix(a.rgb,b.rgb,fraction);
 vec3 soft=mix(min(missing,vec3(.34,.295,.26)),base,smoothstep(.009,.339,travel)*.91);
 return mix(soft,lit,keep);
}
`
