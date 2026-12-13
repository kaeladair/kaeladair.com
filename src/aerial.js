// The long shot shares the apartment depth buffer and camera. Extend the
// modeled blocks with repeated roofs, lamps and windows. A parapet can
// occlude a porch light even while the entire building is a few pixels wide.
const vert=`#version 300 es
precision highp float;
layout(location=0) in vec4 place;
layout(location=1) in vec4 data;
uniform mat4 camera;
uniform float lights,d,pixel,focal;
out vec3 light;
out vec2 v;
flat out float top;
const int faces[30]=int[30](
 4,5,6,6,5,7, 0,1,4,4,1,5, 1,3,5,5,3,7,
 2,0,6,6,0,4, 3,2,7,7,2,6
);
void main(){
 if(lights>0.){
  gl_Position=camera*vec4(place.xyz,1.);
  float w=max(1.,gl_Position.w);
  float size=focal*place.w/w;
  float power=1.065*clamp(size/(pixel*.77),.81,1.);
  // Attenuate the rows near grazing incidence. They should disappear
  // into the same air as the rooftops before the far plane.
  float haze=(1.-.43*smoothstep(810.,2800.,w))*smoothstep(.031,.375,d*.54/w);
  haze*=1.-smoothstep(1230.,2520.,length(place.xy));
  float fade=smoothstep(38.,166.,d);
  gl_PointSize=clamp(9.3*pixel+size*1.43,6.,21.*pixel);
  light=data.rgb*(data.w*power*haze*fade);
  v=vec2(0.);top=0.;
 }else{
  int id=faces[gl_VertexID];
  vec3 p=vec3(id&1,(id>>1)&1,id>>2);
  top=gl_VertexID<6?1.:0.;
  v=top>.5?p.xy:vec2(gl_VertexID<12?p.x:p.y,p.z);
  gl_Position=camera*vec4(place.xy+place.zw*(p.xy-.5),p.z*data.x,1.);
  float r=data.w;
  vec3 roof=mix(vec3(.049,.044,.041),vec3(.039,.054,.074),.39+.61*r);
  vec3 wall=mix(vec3(.031,.035,.048),vec3(.054,.044,.039),data.z);
  light=mix(wall,roof,top)*data.y*(.67+.33*p.z);
  gl_PointSize=1.;
 }
}`
const frag=`#version 300 es
precision highp float;
uniform float lights,d;
in vec3 light;
in vec2 v;
flat in float top;
out vec4 pixel;
void main(){
 if(lights>0.){
  vec2 p=(gl_PointCoord-.5)*vec2(.94,1.06);
  float r=dot(p,p);
  pixel=vec4(light*(1.08*exp(-68.*r)+.29*exp(-20.*r)+.084*exp(-9.*r)),0.);
 }else{
  vec2 edge=min(v,1.-v);
  float rim=1.-smoothstep(.002,.037,min(edge.x,edge.y));
  float cover=smoothstep(34.,112.,d);
  // Shadow under the parapet and low ambient light along the gallery.
  float border=smoothstep(.01,.16,min(edge.x,edge.y));
  vec2 q=fract(v*vec2(5.,3.))-.5;
  float pane=1.-smoothstep(.19,.32,max(abs(q.x),abs(q.y)));
  float value=mix(1.-.54*pane+rim*.19,.64+.43*border+.47*rim,top);
  pixel=vec4(light*value,1.)*cover;
 }
}`
export function aerial(gl,link){
 const paint=link(gl,vert,frag),sets=[]
 function setup(blocks){
  if(!blocks||sets.length)return
  for(const [i,array] of blocks.entries()){
   const shape=gl.createVertexArray()
   gl.bindVertexArray(shape)
   gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
   gl.bufferData(gl.ARRAY_BUFFER,array,gl.STATIC_DRAW)
   for(let j=0;j<2;j++){
    gl.vertexAttribPointer(j,4,gl.FLOAT,false,32,j*16)
    gl.enableVertexAttribArray(j)
    gl.vertexAttribDivisor(j,1-i)
   }
   sets.push({shape,n:array.length/8})
  }
  gl.bindVertexArray(null)
 }
 function draw(camera,d,fx){
  if(!sets.length||d<=34)return
  const w=gl.drawingBufferWidth
  paint.start()
  paint.matrix('camera',camera)
  paint.set('d',d)
  paint.set('pixel',Math.max(1,Math.sqrt(w*gl.drawingBufferHeight/1200000)))
  paint.set('focal',fx*w/2)
  paint.set('lights',0)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  gl.bindVertexArray(sets[0].shape)
  gl.drawArraysInstanced(gl.TRIANGLES,0,30,sets[0].n)
  gl.bindVertexArray(sets[1].shape)
  paint.set('lights',1)
  gl.depthMask(false)
  gl.blendFunc(gl.ONE,gl.ONE)
  gl.drawArrays(gl.POINTS,0,sets[1].n)
  gl.disable(gl.BLEND)
  gl.depthMask(true)
 }
 return {setup,draw}
}
