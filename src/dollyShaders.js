import {night} from './night.js'
import {district} from './district.js'

// Project a grid of measured XYZ surface points from a Cycles light bake.
// The same triangles run in either direction, including during a reversal.
export const terrainVertex=`#version 300 es
precision highp float;
uniform mat4 projector;
uniform vec2 grid;
layout(location=0) in float depthCode;
out vec2 uvZ;
out float z0;
void main(){
 float i=float(gl_VertexID);
 vec2 pos=vec2(mod(i,grid.x),floor(i/grid.x))/(grid-1.);
 z0=depthCode>65534.?1600.:exp2(depthCode/4096.-4.);
 uvZ=pos*z0;
 gl_Position=projector*vec4(vec3(2.*pos-1.,1.)*z0,1.);
 gl_Position.z=min(gl_Position.z,.999969*gl_Position.w);
}`
export const terrainFragment=`#version 300 es
precision highp float;
uniform sampler2D sheet;
uniform vec2 corner,span,texel,grid;
uniform float influence,clock,d;
uniform vec2 pixelSize;
uniform mat4 skyRays;
${night}
in vec2 uvZ;
in float z0;
out vec4 outColor;
void main(){
 vec2 pos=uvZ/z0;
 vec2 uv=vec2(pos.x,1.-pos.y);
 vec2 tile=corner+clamp(uv*span,.52*texel,span-.52*texel);
 vec2 edge=min(uv,1.-uv);
 float stretch=fwidth(z0)/max(z0,.04);
 vec2 dx=dFdx(pos),dy=dFdy(pos);
 float det=dx.x*dy.y-dx.y*dy.x;
 float folded=1.-step(.0,det);
 float ok=1.-influence*max(folded,smoothstep(.018,.21,stretch));
 // Recover depth change in the source image at disocclusions, where
 // the projected motion can disguise the true slope of an edge.
 float badEdge=0.;
 if(grid.x>=150.){
  float invZ=1./max(.035,z0);
  vec2 dq=vec2(dFdx(invZ),dFdy(invZ));
  vec2 jump=abs(vec2(dq.x*dy.y-dq.y*dx.y,dq.y*dx.x-dq.x*dy.x));
  jump*=z0/(max(1e-12,abs(det))*(grid-1.));
  badEdge=smoothstep(.045,.135,max(jump.x,jump.y));
 }
 float confidence=max(.004,(.015+.985*ok)*(1.-.97*influence*badEdge));
 float margin=smoothstep(0.,.026,min(edge.x,edge.y));
 vec4 capture=texture(sheet,tile);
 vec3 light=capture.rgb;
 // Restore fine texture softly as the shutter time shortens. Limit the
 // correction at high-contrast edges (lamps, window frames and palm tips).
 if(d<13.&&capture.a>.98){
  vec3 around=texture(sheet,tile+vec2(texel.x,0.)).rgb+texture(sheet,tile-vec2(texel.x,0.)).rgb+
              texture(sheet,tile+vec2(0.,texel.y)).rgb+texture(sheet,tile-vec2(0.,texel.y)).rgb;
  float acutance=mix(.1,.36,smoothstep(0.,.22,d))*(1.-smoothstep(2.,13.,d));
  light+=acutance*clamp(light-around*.25,vec3(-.093),vec3(.13));
 }
 if(capture.a<.999){
  vec2 xy=gl_FragCoord.xy*pixelSize;
  vec3 ray=(skyRays*vec4(xy*2.-1.,1.,0.)).xyz;
  float width=length(skyRays[1].xyz)*2.*pixelSize.y/length(ray);
  vec3 sky=nightSky(normalize(ray),clock,d,width);
  vec2 q=xy-.5;
  sky/=mix(vec3(.994,1.003,1.034)*(1.028-.35*dot(q,q)),vec3(1.),smoothstep(20.,400.,d));
  light=mix(sky,light,capture.a);
 }
 // Give the adjacent key more weight at grazing angles or a depth edge.
 outColor=vec4(light,(.01+.99*margin)*confidence);
}`
export const fullScreen=`#version 300 es
out vec2 xy;
void main(){
 xy=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 gl_Position=vec4(2.*xy-1.,0.,1.);
}`
export const composite=`#version 300 es
precision highp float;
in vec2 xy;
uniform sampler2D firstKey,nextKey,plate,exactKey;
uniform float exactAmount;
uniform float d,between,exposure,aperture,zoom,entry;
uniform vec2 origin,scale,drift;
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
vec3 pairedLight(vec2 st,out float weight){
 vec4 a=textureLod(firstKey,st,0.),b=textureLod(nextKey,st,0.);
 float left=a.a*(1.-between),right=b.a*between;
 weight=left+right;
 if(weight<.002&&d<=66.)return vec3(.02,.03,.045);
 return sqrt((a.rgb*a.rgb*left+b.rgb*b.rgb*right)/max(.00001,weight));
}
vec3 corridor(vec2 st){
 float weight=0.;
 vec3 color=vec3(0.);
 if(d<673.)color=pairedLight(st,weight);
 if(d>66.){
  vec3 dir=normalize((rayFrame*vec4(st*2.-1.,1.,0.)).xyz);
  float horizon=1.-smoothstep(-.092,-.012,dir.z);
  float reach=(eye.z+.122)/max(.0007,-dir.z);
  vec2 hit=eye.xy+dir.xy*reach;
  float radius=length(hit);
  vec3 sky=mix(vec3(.039,.057,.086),vec3(.017,.022,.037),smoothstep(.02,.58,dir.z));
  vec3 paving=outerCity(eye,dir,sky);
  float fill=smoothstep(.005,.8,weight)*(1.-smoothstep(315.,673.,d));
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
 vec4 detail=vec4(0.);
 if(exactAmount>0.)detail=texture(exactKey,xy);
 float coverage=detail.a*exactAmount;
 vec3 c=detail.rgb;
 // An opaque full-resolution fragment completely replaces the radial
 // exposure. Still integrate all five samples at holes and soft edges.
 if(coverage<1.){
  c=corridor(xy);
  if(exposure>.001&&d<66.){
   vec2 slope=(q-drift)*exposure*(1.-smoothstep(44.,66.,d));
   vec3 sum=c*c;
   for(int j=0;j<4;j++){
    vec2 p=xy+slope*((float(j)+grain)*.25-.5);
    float weight;
    vec3 side=pairedLight(p,weight);
    sum+=side*side;
   }
   c=sqrt(sum*.2);
  }
  c=mix(c,detail.rgb,coverage);
 }
 c*=mix(vec3(.994,1.003,1.034)*(1.028-.35*dot(q,q)),vec3(1.),smoothstep(20.,400.,d));
 pixel=vec4(max(vec3(.003,.005,.008),c+(grain-.5)*.011),1.);
}`
