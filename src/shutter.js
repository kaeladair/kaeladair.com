import {Scene,Camera,Mesh,PlaneGeometry,WebGLRenderTarget,ShaderMaterial,Vector2,Matrix4,LinearFilter} from 'three'
import {textureFor} from './flight'
import {entry} from './rail'
import {entranceCamera,groundProjection,landmarks} from './landmarks'
// One short virtual exposure across the moving camera. The amount of streak
// is proportional to local image velocity and is zero once we reach the deck.
export function shutter(renderer,image,lite,peaks,world,travel){
 const scene=new Scene(),cam=new Camera()
 let width,height,home
 const feature=landmarks(peaks,travel)
 world.add(feature.lamps)
 const plate=textureFor(image)
 const target=new WebGLRenderTarget(1280,720,{minFilter:LinearFilter,magFilter:LinearFilter})
 const u={
  filmed:{value:target.texture},city:{value:plate},principal:{value:new Vector2()},rate:{value:0},
  origin:{value:new Vector2()},scale:{value:new Vector2()},distanceM:{value:0},anchor:{value:new Vector2()},
  bigPixel:{value:new Vector2()},retrace:{value:new Matrix4()}
 }
 const material=new ShaderMaterial({uniforms:u,depthWrite:false,depthTest:false,
 vertexShader:`
  varying vec2 s;
  void main(){s=uv;gl_Position=vec4(position.xy,0.,1.);}
 `,
 fragmentShader:`
  varying vec2 s;
  uniform sampler2D filmed,city;
  uniform mat4 retrace;
  uniform float distanceM,rate;
  uniform vec2 anchor,origin,scale,principal,bigPixel;
  float rnd(vec2 q){return fract(52.982*fract(dot(q,vec2(.06711056,.00583715))));}
  vec3 lightAt(vec2 uv){
   vec3 c=texture2D(filmed,uv).rgb;
   if(distanceM>574.){
    vec4 projected=retrace*vec4(uv*2.-1.,0.,1.);
    vec2 registered=.5+.5*projected.xy/max(.000001,projected.w);
    vec2 pixel=origin+(registered-anchor)*scale;
    float edge=1.-smoothstep(.53,.91,max(abs(registered.x-.5),abs(registered.y-.5)));
    vec3 phot=texture2D(city,clamp(vec2(pixel.x,1.-pixel.y),.001,.999),-.2).rgb;
    float l=dot(phot,vec3(.2126,.7152,.0722));
    phot=.88*mix(vec3(l),phot,.72);
    float aperture=smoothstep(762.,2370.,distanceM)*edge*step(.0,projected.w);
    float compact=1.-aperture;
    vec3 core=phot*(.985+.21*l);
    core*=mix(vec3(1.),phot*(1.4-.3*l),.86*compact);
    // Subdivide the aperture without introducing a second set of lights.
    vec3 spectrum=vec3(1.)+smoothstep(.0,.84,l)*vec3(.38,.33,.22);
    c=sqrt(max(vec3(0.),core*core*aperture*aperture+c*c*spectrum*(1.-aperture*aperture)));
    c+=vec3(.005,.008,.01)*aperture;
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
   clr+=bloom*${lite?.228:.118}*smoothstep(0.,1.45,distanceM)*(1.-smoothstep(666.,2315.,distanceM));
   gl_FragColor=vec4(clr+(grain-.5)*.009,1.);
  }
 `})
 scene.add(new Mesh(new PlaneGeometry(2,2),material))
 renderer.initTexture(plate)
 function size(w,h,cssW,cssH){
  width=cssW;height=cssH;home=entranceCamera(width,height)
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
  u.scale.value.set(width/rect.width/entry,height/rect.height/entry)
  feature.lamps.visible=d>240
  if(d>240){
   groundProjection(u.retrace.value,home,view,home.aspect<1.24?1.59:1.145)
   feature.update(home,u.origin.value,u.scale.value,target.width)
  }
  if(d<2380){
   renderer.setRenderTarget(target)
   renderer.render(world,view)
   renderer.setRenderTarget(null)
  }
  renderer.render(scene,cam)
 }
 return {render,size}
}
