import {night} from './night.js'
import {district} from './district.js'

export const fullScreen=`#version 300 es
out vec2 xy;
void main(){
 xy=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 gl_Position=vec4(2.*xy-1.,0.,1.);
}`
export const composite=`#version 300 es
precision highp float;
in vec2 xy;
uniform sampler2D plate,exactKey;
uniform float d,aperture,zoom,entry,clock;
uniform vec2 pixelSize;
${night}
uniform vec2 origin,scale;
uniform mat4 rayFrame,homeView;
uniform float ground;
uniform vec3 eye;
out vec4 pixel;
${district}
float rnd(vec2 q){return fract(52.982*fract(dot(q,vec2(.06711056,.00583715))));}
vec3 directionalLights(vec3 v,vec3 ground){
 // Low pools of light between main avenues. Project a ground hit first to
 // keep every lamp stationary as the camera climbs above it.
 vec2 world=eye.xy+v.xy*((4.-eye.z)/min(-.0008,v.z));
 vec2 block=world/vec2(6.7,8.2);
 vec2 r=fract(block)-.5;
 vec2 b=floor(block);
 float sel=districtHash(b+85.17);
 float angle=districtHash(b.yx+.6);
 r+=.82*vec2(districtHash(b+.731)-.5,angle-.5);
 float dist=length(world);
 float footprint=clamp(length(fwidth(block)),.036,.6);
 float radiance=smoothstep(.64,.991,sel)*exp(-dot(r,r)/(.0033+footprint*.012));
 vec3 tint=mix(vec3(.93,.715,.499),vec3(.576,.764,.891),smoothstep(.5,.69,angle));
 float air=(1.-smoothstep(650.,2050.,dist))*(1.-smoothstep(-.055,-.018,v.z));
 return ground+tint*radiance*air*.78;
}
vec3 corridor(vec2 st){
 vec4 surface=vec4(0.);
 if(d<340.)surface=textureLod(exactKey,st,0.);
 vec3 color=surface.rgb;
 if(surface.a<.999&&d<340.){
  vec3 ray=(rayFrame*vec4(st*2.-1.,1.,0.)).xyz;
  float width=length(rayFrame[1].xyz)*2.*pixelSize.y/length(ray);
  vec3 dir=normalize(ray);
  // Tiny openings below the built horizon reveal unlit ground.
  vec3 sky=mix(vec3(.018,.025,.036),nightSky(dir,clock,d,width),smoothstep(-.065,-.012,dir.z));
  vec2 q=st-.5;
  sky/=mix(vec3(.994,1.003,1.034)*(1.028-.35*dot(q,q)),vec3(1.),smoothstep(20.,400.,d));
  color=mix(sky,color,surface.a);
 }
 // During the optical handoff the photographed lights cover every
 // fragment. The calibrated top ray remains well below the horizon.
 if(d>66.&&zoom>entry){
  vec3 dir=normalize((rayFrame*vec4(st*2.-1.,1.,0.)).xyz);
  float horizon=1.-smoothstep(-.092,-.012,dir.z);
  float reach=(eye.z+.122)/max(.0007,-dir.z);
  vec2 hit=eye.xy+dir.xy*reach;
  float radius=length(hit);
  vec3 sky=mix(vec3(.039,.057,.086),vec3(.017,.022,.037),smoothstep(.02,.58,dir.z));
  vec3 paving=outerCity(eye,dir,sky);
  float fill=1.-smoothstep(145.,340.,d);
  float districtAmount=smoothstep(116.,347.,radius);
  float local=fill*(1.-districtAmount);
  vec3 road=directionalLights(dir,paving);
  vec3 coverage=mix(road,color,local);
  coverage+=smoothstep(115.,515.,d)*local*.61*max(road-vec3(.035,.04,.044),0.);
  float actualSky=fill*(1.-horizon);
  coverage=mix(coverage,color,actualSky);
  color=mix(color,coverage,smoothstep(67.,123.,d));
 }
 if(aperture>.00001){
  vec3 ray=(rayFrame*vec4(st*2.-1.,1.,0.)).xyz;
  // Homogeneous ground-plane intersection, including finite and distant rays.
  vec4 projected=homeView*vec4((eye.z-ground)*ray-eye*ray.z,-ray.z);
  vec2 lookup=.5*projected.xy/max(.001,projected.w)*max(1.,entry/zoom);
  vec2 sampleAt=origin+scale*lookup;
  vec3 light=texture(plate,vec2(sampleAt.x,1.-sampleAt.y)).rgb;
  float l=dot(light,vec3(.213,.715,.072));
  light=.88*mix(vec3(l),light,.72);
  float arc=aperture*aperture*(1.-smoothstep(-.07,-.005,ray.z));
  // Retain the recorded glow as the emissive points become resolved.
  vec3 peak=light*mix(vec3(1.),.59*light+.27,1.-arc);
  peak+=vec3(.007,.010,.016)*(1.-l);
  color=sqrt(peak*peak*arc*arc+color*color*(1.-arc*arc)*(1.+.26*l*arc));
 }
 return color;
}
void main(){
 vec2 q=xy-.5;
 float grain=rnd(gl_FragCoord.xy);
 vec3 c=corridor(xy);
 c*=mix(vec3(.994,1.003,1.034)*(1.028-.35*dot(q,q)),vec3(1.),smoothstep(20.,400.,d));
 pixel=vec4(max(vec3(.003,.005,.008),c+(grain-.5)*.011),1.);
}`
