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
uniform vec2 corner,span;
uniform float influence;
in vec2 uvZ;
in float z0;
out vec4 outColor;
void main(){
 vec2 pos=uvZ/z0;
 vec2 uv=vec2(pos.x,1.-pos.y);
 vec2 tile=corner+uv*span;
 vec2 edge=min(uv,1.-uv);
 float stretch=fwidth(z0)/max(z0,.04);
 vec2 dx=dFdx(pos),dy=dFdy(pos);
 float folded=1.-step(.0,dx.x*dy.y-dx.y*dy.x);
 float ok=1.-influence*max(folded,smoothstep(.018,.21,stretch));
 float margin=smoothstep(0.,.026,min(edge.x,edge.y));
 vec3 light=texture(sheet,tile).rgb;
 // Give the adjacent key more weight at grazing angles or a depth edge.
 outColor=vec4(light,(.01+.99*margin)*(.015+.985*ok));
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
uniform sampler2D firstKey,nextKey,plate;
uniform float d,between,exposure,aperture,zoom,entry;
uniform vec2 origin,scale,drift;
uniform mat4 rayFrame;
uniform vec3 eye;
out vec4 pixel;
${district}
float rnd(vec2 q){return fract(52.982*fract(dot(q,vec2(.06711056,.00583715))));}
vec3 corridor(vec2 st){
 vec4 a=texture(firstKey,st),b=texture(nextKey,st);
 float left=a.a*(1.-between),right=b.a*between;
 float weight=left+right;
 vec3 color=sqrt((a.rgb*a.rgb*left+b.rgb*b.rgb*right)/max(.00001,weight));
 if(d>66.){
  vec3 dir=normalize((rayFrame*vec4(st*2.-1.,1.,0.)).xyz);
  vec3 skyline=mix(vec3(.037,.053,.076),vec3(.015,.021,.035),smoothstep(.02,.58,dir.z));
  vec3 paving=outerCity(eye,dir,skyline);
  float detail=(1.-smoothstep(315.,677.,d))*smoothstep(.0,.22,weight);
  vec3 road=directionalLights(dir,paving);
  vec3 adjusted=max(color,road*(.89+.11*smoothstep(180.,350.,d)));
  vec3 districtColor=mix(road,adjusted,detail);
  color=mix(color,districtColor,smoothstep(79.,274.,d));
 }else if(weight<.002){
  color=vec3(.02,.03,.045);
 }
 if(d>670.){
  vec2 direct=(st-.5-drift)*entry/zoom;
  vec2 sampleAt=origin+scale*direct;
  vec3 light=texture(plate,vec2(sampleAt.x,1.-sampleAt.y)).rgb;
  float l=dot(light,vec3(.213,.715,.072));
  light=.88*mix(vec3(l),light,.72);
  float arc=aperture;
  vec3 peak=light*(1.+.16*l);
  peak*=mix(vec3(1.),light*(1.52-.27*l),.83*(1.-arc));
  color=sqrt(peak*peak*arc*arc+color*color*(1.-arc*arc)*vec3(1.+.39*l,1.+.32*l,1.+.21*l));
  color+=arc*vec3(.003,.005,.007);
 }
 return color;
}
void main(){
 vec2 q=xy-.5;
 float grain=rnd(gl_FragCoord.xy);
 vec2 slope=(q-drift)*exposure*(1.-smoothstep(44.,66.,d));
 vec3 c=corridor(xy);
 // Integrate a short radial exposure using the actual direction of travel.
 // Never blur the settled frame or sample the city shader repeatedly.
 if(exposure>.001&&d<66.){
  vec3 sum=c*c;
  for(int j=0;j<4;j++){
   vec2 p=xy+slope*((float(j)+grain)*.25-.5);
   vec3 side=corridor(p);
   sum+=side*side;
  }
  c=sqrt(sum*.2);
 }
 c*=mix(vec3(.994,1.003,1.034)*(1.028-.35*dot(q,q)),vec3(1.),smoothstep(20.,400.,d));
 pixel=vec4(max(vec3(.003,.005,.008),c+(grain-.5)*.011),1.);
}`.replace('vec3 corridor',`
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
vec3 corridor`)
