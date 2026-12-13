import {night} from './night.js'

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
uniform float d,aperture,zoom,entry,clock,grainGain;
uniform vec2 pixelSize;
${night}
uniform vec2 origin,scale;
uniform mat4 rayFrame,homeView;
uniform float ground;
uniform vec3 eye;
out vec4 pixel;
float rnd(vec2 q){return fract(52.982*fract(dot(q,vec2(.06711056,.00583715))));}
vec3 corridor(vec2 st){
 vec4 surface=vec4(0.);
 if(d<2260.)surface=textureLod(exactKey,st,0.);
 vec3 color=surface.rgb;
 if(surface.a<.999&&d<2260.){
  vec3 ray=(rayFrame*vec4(st*2.-1.,1.,0.)).xyz;
  float width=length(rayFrame[1].xyz)*2.*pixelSize.y/length(ray);
  vec3 dir=normalize(ray);
  // The roads continue beyond the edge of the last lighting view.
  // Their spacing, width and centre lines are those of the real mesh.
  vec3 sky=vec3(.018,.025,.036);
  if(d>70.&&dir.z<-.01){
   vec2 p=eye.xy+dir.xy*(eye.z+.068)/(-dir.z);
   vec2 w=vec2(68.,80.);
   vec2 g=abs(mod(p+vec2(2.,-11.),w)-w*.5)/vec2(4.5,6.);
   float a=min(g.x,g.y);
   float pool=band(p*.072);
   vec3 asphalt=vec3(.005,.008,.014)+vec3(.041,.029,.018)*
    (1.-smoothstep(.84,1.51,a))*(.14+pool*pool);
   sky=mix(sky,asphalt,smoothstep(70.,164.,d)*smoothstep(.027,.25,-dir.z));
  }
  if(dir.z>-.065)sky=mix(sky,nightSky(dir,clock,d,width),smoothstep(-.065,-.012,dir.z));
  vec2 q=st-.5;
  sky/=mix(vec3(.994,1.003,1.034)*(1.028-.35*dot(q,q)),vec3(1.),smoothstep(20.,400.,d));
  color+=sky*(1.-surface.a);
 }
 // Atmospheric perspective. The same night stock ties the light on
 // the facade to the slightly green-grey air over the basin.
 if(d>25.){
  float mist=smoothstep(25.,240.,d);
  float gain=smoothstep(24.,110.,d)*(1.-smoothstep(390.,1450.,d));
  vec3 held=mix(vec3(dot(color,vec3(.21,.72,.07))),color,.79);
  color=mix(color,vec3(.008,.014,.015)+held*vec3(1.056,1.106,1.08),mist);
  color*=1.+(.56-min(color,.56))*gain;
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
  // Limit the contribution of the broad optical glow continuously.
  // The streets and the pool stay on their own geometry beneath it.
  float arc=pow(aperture,1.65)*(1.-smoothstep(-.07,-.005,ray.z));
  vec3 peak=light+vec3(.007,.010,.016)*(1.-l);
  color=sqrt(peak*peak*arc*arc+color*color*(1.-arc*arc*arc));
 }
 return color;
}
void main(){
 vec2 q=xy-.5;
 float grain=rnd(gl_FragCoord.xy);
 vec3 c=corridor(xy);
 c*=mix(vec3(.994,1.003,1.034)*(1.028-.35*dot(q,q)),vec3(1.),smoothstep(20.,400.,d));
 pixel=vec4(max(vec3(.003,.005,.008),c+(grain-.5)*.011*grainGain),1.);
}`
