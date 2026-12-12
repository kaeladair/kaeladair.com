import {Scene,Camera,Mesh,PlaneGeometry,WebGLRenderTarget,ShaderMaterial,Vector2,Texture,LinearFilter} from 'three'
import {textureFor,smooth,clamp} from './flight'
// One short virtual exposure across the moving camera. The amount of streak
// is proportional to local image velocity and is zero once we reach the deck.
export function shutter(renderer,image,lite){
 const scene=new Scene(),cam=new Camera()
 let width,height
 const plate=textureFor(image)
 const target=new WebGLRenderTarget(1280,720,{minFilter:LinearFilter,magFilter:LinearFilter})
 const u={
  filmed:{value:target.texture},city:{value:plate},principal:{value:new Vector2()},rate:{value:0},
  origin:{value:new Vector2()},scale:{value:new Vector2()},distanceM:{value:0},anchor:{value:new Vector2()},
  bigPixel:{value:new Vector2()}
 }
 const material=new ShaderMaterial({uniforms:u,depthWrite:false,depthTest:false,
 vertexShader:`
  varying vec2 s;
  void main(){s=uv;gl_Position=vec4(position.xy,0.,1.);}
 `,
 fragmentShader:`
  varying vec2 s;
  uniform sampler2D filmed,city;
  uniform float distanceM,rate;
  uniform vec2 anchor,origin,scale,principal,bigPixel;
  float rnd(vec2 q){return fract(52.982*fract(dot(q,vec2(.06711056,.00583715))));}
  vec3 lightAt(vec2 uv){
   vec3 c=texture2D(filmed,uv).rgb;
   if(distanceM>670.){
    vec2 pixel=origin+(uv-anchor)*scale;
    vec3 phot=texture2D(city,vec2(pixel.x,1.-pixel.y),-.2).rgb;
    float l=dot(phot,vec3(.2126,.7152,.0722));
    phot=.88*mix(vec3(l),phot,.72);
    float resolve=smoothstep(690.,2410.,distanceM);
    // The original lights are the large scale emissive footprint.
    // Their individual elements become resolvable as magnification rises.
    c=c*(1.+l*5.1*resolve)*(1.-smoothstep(1180.,2410.,distanceM))+
      phot*resolve*(1.+.39*(1.-resolve));
   }
   return c;
  }
  void main(){
   float grain=rnd(gl_FragCoord.xy);
   vec2 axis=(s-principal)*rate;
   vec3 clr=vec3(0.);
   float total=0.;
   for(int j=0;j<${lite?5:13};j++){
    float q=(float(j)+grain)/${lite?5:13}.-.5;
    float w=1.14-q*q*2.88;
    vec3 L=lightAt(s+axis*q);
    clr+=L*L*w;
    total+=w;
   }
   clr=sqrt(clr/total);
   vec3 bloom=vec3(0.);
   for(int i=0;i<${lite?3:6};i++){
    float theta=6.2831853*(float(i)+grain)/${lite?3:6}.;
    vec2 r=vec2(cos(theta),sin(theta));
    vec3 high=lightAt(s+r*bigPixel*(1.4+1.7*grain));
    bloom+=max(vec3(.0),high-.325);
   }
   clr+=bloom*${lite?.228:.118}*smoothstep(0.,1.45,distanceM);
   gl_FragColor=vec4(clr+(grain-.5)*.009,1.);
  }
 `})
 scene.add(new Mesh(new PlaneGeometry(2,2),material))
 renderer.initTexture(plate)
 function size(w,h,cssW,cssH){
  width=cssW;height=cssH
  const g=Math.min(1,(lite?1096:1940)/Math.sqrt(w*h*1.74))
  target.setSize(Math.max(1,Math.round(w*g)),Math.max(1,Math.round(h*g)))
  u.bigPixel.value.set(1/target.width,1/target.height)
 }
 function render(world,view,d,blurring,zoom,mark,rect){
  const targetX=mark.x,targetY=mark.y
  u.rate.value=blurring
  u.distanceM.value=d
  u.principal.value.set(.5,.5)
  u.anchor.value.set(.5,.5)
  u.origin.value.set((targetX-rect.left)/rect.width,1.-(targetY-rect.top)/rect.height)
  u.scale.value.set(width/rect.width/zoom,height/rect.height/zoom)
  renderer.setRenderTarget(target)
  renderer.render(world,view)
  renderer.setRenderTarget(null)
  renderer.render(scene,cam)
 }
 return {render,size}
}
