import {Mesh,BoxGeometry,BackSide,ShaderMaterial,NormalBlending} from 'three'
// An optically thin, depth-tested volume directly above the liquid surface.
export function steam(time){
 const material=new ShaderMaterial({
  transparent:true,depthWrite:false,depthTest:true,side:BackSide,blending:NormalBlending,
  uniforms:{time},
  vertexShader:`
  varying vec3 wp;
  void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
  fragmentShader:`
  varying vec3 wp;uniform float time;
  void main(){
   vec3 ray=normalize(wp-cameraPosition);
   float dt=.008;
   vec3 center=vec3(2.858,.661,.852);
   vec3 p=wp-center;
   float depth=0.;
   for(int i=0;i<29;i++){
    p-=ray*dt;
    float h=p.z;
    float k=h/.277;
    float mixup=smoothstep(0.,.137,h);
    float t=1.71*time-h*28.;
    vec2 d=p.xy;
    d.x+=.012*sin(t+.88*sin(1.24*t+h*11.))*(.16+mixup)+(.028+.025*sin(time*.37))*k;
    d.y-=.012*sin(1.32*t+2.13*h)*(.23+mixup);
    float phi=t*1.2+.94*sin(h*45.-time*1.2);
    mat2 rot=mat2(cos(phi),sin(phi),-sin(phi),cos(phi));
    vec2 v=rot*d;
    v.x+=.008*sin(112.*v.y-2.5*t)*mixup;
    float r=.0096+.011*mixup;
    vec2 f=vec2(.76,1.27)*v/r;
    float density=exp(-dot(f,f))*1.14;
    density+=.79*exp(-abs(length(f+vec2(.88,-.44))-.85)*4.5);
    vec2 curl=f+vec2(1.13+.43*sin(t*.91+2.6),-.6+sin(h*41.+time*.70));
    density+=.48*exp(-dot(curl*vec2(1.43,.78),curl*vec2(1.43,.78)));
    density*=smoothstep(.0,.023,h)*(1.-smoothstep(.069,.269,h))*(.73+.27*sin(t*1.42));
    depth+=density*dt*8.75;
   }
   gl_FragColor=vec4(1.,.869,.715,1.-exp(-depth));
  }`})
 const obj=new Mesh(new BoxGeometry(.222,.176,.30),material)
 obj.position.set(2.858,.661,1.0)
 obj.renderOrder=2
 return obj
}
