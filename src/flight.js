import {PerspectiveCamera,Vector3,Matrix4,WebGLRenderTarget,DepthTexture,UnsignedIntType,
  Texture,LinearFilter,LinearMipmapLinearFilter,NearestFilter,NoColorSpace,ShaderMaterial,DoubleSide,Mesh,PlaneGeometry,Scene,Camera,Color,CanvasTexture} from 'three'
import {eye} from './geometry.js'
const R=Math.PI/180
const temp=new Vector3()
export const distances=[0,.22,.62,1,1.45,2.9,5,8,12,17,23,32,45,65,97,146,224,340]
export const clamp=t=>Math.min(1,Math.max(0,t))
export const smooth=t=>clamp(t)**2*(3-2*clamp(t))
export function frameCamera(cam,d,phone,ratio,film=1){
 const start=phone?[2.02,-3.57,1.59]:eye
 const angle=phone?15.4*R:Math.asin(.38)
 const x=Math.sin(angle),y=Math.cos(angle)
 const h=d*(.164+.488/(1+(d/126)**1.29))*(1-Math.exp(-d/4.6))
 const s=phone?d*1.12:d
 const lens=(phone?21.62:36*920/1672)*Math.pow(1+d/(44+.032*d),.48)*(phone?1+.55*d/(24+d):1)
 const rise=phone?.155/(1+d/4.7):0
 cam.up.set(0,0,1)
 cam.position.set(start[0]+x*s,start[1]-y*s,start[2]+h)
 cam.lookAt(temp.set(start[0]-x*3.8,start[1]+y*3.8,start[2]))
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
export function frameFit(width,height){
 const a=width/height
 const phone=a<1.24
 const film=phone?Math.min(1,a*2946/1360):Math.min(1,a*.75)
 return {a,phone,film}
}
export function viewMatrix(cam){
 return new Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
}
export function textureFor(source){
 const tex=new Texture(source)
 tex.colorSpace=NoColorSpace;tex.magFilter=LinearFilter;tex.minFilter=LinearMipmapLinearFilter;tex.needsUpdate=true
 return tex
}
const maskVertex=`
attribute float kind;
void main(){
 gl_Position= (kind>16.9&&kind<17.1) ? vec4(0.,0.,-2.,1.) : projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const maskFragment=`
void main(){ gl_FragColor=vec4(0.); }
`
// A sampled light field. A depth test in each projector keeps a surface
// from picking up the light assigned to a nearer wall, leaf or baluster.
export function projectors(renderer,geometry,photographs){
 const material=new ShaderMaterial({side:DoubleSide,vertexShader:maskVertex,fragmentShader:maskFragment,colorWrite:false})
 const caster=new Mesh(geometry,material)
 const refs=[null,null]
 const dummies=new Scene()
 dummies.add(caster)
 function prepare(phone){
  if(refs[+phone])return refs[+phone]
  const shots=photographs[+phone]
  const set=shots.map((img,i)=>{
   const d=distances[i]
   const r=img.width/img.height
   const cam=frameCamera(new PerspectiveCamera(),d,phone,r,d===0?1:(phone?1.25:1.22))
   const w=phone?(i<3?752:454):(i<3?1408:768),h=Math.round(w/r)
   const depth=new DepthTexture(w,h,UnsignedIntType)
   const target=new WebGLRenderTarget(w,h,{minFilter:NearestFilter,magFilter:NearestFilter,depthTexture:depth})
   renderer.setRenderTarget(target)
   renderer.render(dummies,cam)
   const light=textureFor(img)
   renderer.initTexture(light)
   return {matrix:viewMatrix(cam),tex:light,occlusion:depth,target,nf:[cam.near,cam.far]}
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
   put(set,i+1,1,u)
   const t=clamp((d-distances[i])/(distances[i+1]-distances[i]))
   u.fraction.value=t
   u.travel.value=d
   u.phone.value=phone?1.:0.
  }
 }
}
export const projectedUniforms={key0:{},key1:{},light0:{},light1:{},depth0:{},depth1:{},range0:{},range1:{},fraction:{value:0},travel:{value:0},phone:{value:0}}
export const projectorFrag=`
uniform sampler2D light0;
uniform sampler2D light1;
uniform sampler2D depth0;
uniform sampler2D depth1;
uniform vec2 range0,range1;
uniform mat4 key0,key1;
uniform float fraction,travel,phone;
vec4 shine(vec3 q,mat4 projector,sampler2D radiant,sampler2D shadow,vec2 limits){
 vec4 a=projector*vec4(q,1.);
 vec2 uv=a.xy/a.w*.5+.5;
 vec2 m=min(uv,1.-uv);
 float ok=smoothstep(.0,.014,min(m.x,m.y))*step(.02,a.w);
 float depth=texture2D(shadow,uv).r;
 float z=limits.x*limits.y/((1.-depth)*limits.y+depth*limits.x);
 float err=abs(a.w-z);
 float allowance=.005+.00395*max(0.,a.w);
 float quality=1.-smoothstep(.63,2.23,err/allowance);
 return vec4(texture2D(radiant,uv,-.15).rgb,ok*quality);
}
vec3 exposure(vec3 pos,vec3 n,vec3 albedo){
 vec4 a=shine(pos,key0,light0,depth0,range0);
 if(travel<.001)return a.rgb;
 vec4 b=shine(pos,key1,light1,depth1,range1);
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
