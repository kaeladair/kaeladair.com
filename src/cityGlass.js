// The luminous centres from the skyline are the survey for the first
// stretch of streets. Project them once into the reference camera, not a
// second, similar-looking pattern. They turn into individual sodium and
// mercury lights before the modelled street lamps fill the same field.
export function readLamps(data){
 const raw=atob(data),out=new Float32Array(raw.length/6*5)
 let end=0
 for(let i=0;i<raw.length;i+=6){
  const addr=raw.charCodeAt(i)+(raw.charCodeAt(i+1)<<8)+(raw.charCodeAt(i+2)<<16)
  const x=(addr%2172+.5)/2172,y=1-(Math.floor(addr/2172)+.5)/724
  if(Math.abs(x-975.5/2172)>.32||Math.abs(y-(1-350.5/724))>.39)continue
  out[end++]=x;out[end++]=y
  for(let j=3;j<6;j++)out[end++]=raw.charCodeAt(i+j)/255
 }
 return out.subarray(0,end)
}
export const beaconVertex=`#version 300 es
precision highp float;
layout(location=0) in vec2 spot;
layout(location=1) in vec3 tint;
uniform mat4 reference,view;
uniform vec2 origin,scale,drift;
uniform float ground,diameter,pre,resolve,amount,altitude;
out vec3 luminous;
void main(){
 vec2 centered=(spot-origin)/scale;
 vec3 ray=(reference*vec4(centered*2.,1.,0.)).xyz;
 vec3 lamp=reference[3].xyz + ray*((ground-reference[3].z)/min(-.00001,ray.z));
 gl_Position=view*vec4(lamp,1.);
 float axial=gl_Position.w;
 gl_Position.xy=gl_Position.xy*pre+2.*drift*(1.-pre)*axial;
 float tone=dot(tint,vec3(.213,.715,.072));
 vec3 lampColor=mix(vec3(tone),tint,.78);
 float depth=length(lamp.xy);
 float air=1.-smoothstep(510.,2380.,depth);
 float strength=mix(.20+.045*air,.61,resolve);
 float footprint=diameter*mix(.77,.139,resolve)*pre;
 float radius=footprint*(.56+.52*tone)*pow(2420./max(1.,axial),.28);
 gl_PointSize=clamp(radius,3.,64.);
 luminous=smoothstep(.08,.2,altitude/max(1.,axial))*lampColor*amount*strength*mix(.76+.24*air,1.,resolve);
 if(axial<3.||ray.z>=0.)gl_Position=vec4(-4.,-4.,-2.,1.);
}`
export const beaconFragment=`#version 300 es
precision highp float;
in vec3 luminous;
out vec4 pixel;
void main(){
 vec2 p=(gl_PointCoord-.5)*vec2(.89,1.139);
 float r=dot(p,p);
 float falloff=.96*exp(-58.*r)+.16*exp(-17.*r);
 pixel=vec4(luminous*falloff,1.);
}`
export function createSurvey(gl,program,data){
 const spikes=readLamps(data)
 const dots=program(gl,beaconVertex,beaconFragment)
 const array=gl.createVertexArray(),buffer=gl.createBuffer()
 gl.bindVertexArray(array)
 gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
 gl.bufferData(gl.ARRAY_BUFFER,spikes,gl.STATIC_DRAW)
 gl.vertexAttribPointer(0,2,gl.FLOAT,false,20,0)
 gl.vertexAttribPointer(1,3,gl.FLOAT,false,20,8)
 gl.enableVertexAttribArray(0);gl.enableVertexAttribArray(1)
 gl.bindVertexArray(null)
 return (reference,view,origin,scale,drift,ground,altitude,pre,resolve,amount)=>{
  if(amount<=0)return
  dots.start()
  dots.matrix('reference',reference);dots.matrix('view',view)
  dots.pair('origin',...origin);dots.pair('scale',...scale)
  dots.pair('drift',drift.x,drift.y)
  dots.set('altitude',altitude);dots.set('ground',ground);dots.set('pre',pre)
  dots.set('amount',amount);dots.set('resolve',resolve)
  dots.set('diameter',Math.max(7,gl.drawingBufferWidth*6.9/(2172*scale[0])))
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE,gl.ONE)
  gl.bindVertexArray(array)
  gl.drawArrays(gl.POINTS,0,spikes.length/5)
  gl.bindVertexArray(null)
  gl.disable(gl.BLEND)
 }
}
