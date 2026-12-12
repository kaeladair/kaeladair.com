import {BufferAttribute,BufferGeometry,Mesh,ShaderMaterial,DoubleSide,Group,AdditiveBlending,Points} from 'three'

// Only the two through lanes are animated. The vehicles at the curb stay put.
const cars=[
 [11.36,-31.25,-3.2,0x293141],
 [-9.44,-26.74,3.6,0x70675a],
 [11.36,-31.25,58.7,0x54352e],
 [-9.44,-26.74,-58.6,0x24323b],
 [11.36,-31.25,-65.2,0x63625c],
 [-9.44,-26.74,67.2,0x2b3336]
]
function carShape(tint){
 const vertices=[],colors=[],indices=[]
 function color(c) {return [c>>16,(c>>8)&255,c&255]}
 function face(ps,rgb){
  const n=vertices.length/3
  for(const p of ps){vertices.push(...p);colors.push(...rgb)}
  for(let i=2;i<ps.length;i++)indices.push(n,n+i-1,n+i)
 }
 function v(x,width,z){
  return [[x,-width*.83,z-.036],[x,-width*.671,z-.012],[x,-.32*width,z],[x,.32*width,z],[x,.671*width,z-.012],[x,width*.83,z-.036]]
 }
 const body=color(tint).map(c=>c*.536)
 const glass=[12,18,25]
 const rows=[
  [-2.244,.692,.732],[-2.163,.924,.823],[-1.69,.978,.862],[-1.541,.966,.862],[-.892,.889,1.332],[-.723,.88,1.363],
  [.355,.83,1.364],[.545,.84,1.313],[1.20,.957,.828],[1.511,.958,.799],[1.989,.914,.714],[2.152,.846,.663]]
 for(let j=1;j<rows.length;j++){
  const a=rows[j-1],b=rows[j]
  const l=v(...a),r=v(...b)
  for(let i=1;i<l.length;i++)
   face([l[i-1],l[i],r[i],r[i-1]],j===4||j===8?glass:body)
  for(const s of [-1,1]){
   const i=s===1?5:0
   const u=[a[0],s*a[1],Math.min(a[2]-.079,.822)]
   const w=[b[0],s*b[1],Math.min(b[2]-.079,.822)]
   face([l[i],r[i],w,u],j>3&&j<9?glass:body)
   face([u,w,[b[0],s*b[1]*.94,.197],[a[0],s*a[1]*.94,.197]],body)
   face([[a[0],s*a[1],.38],[b[0],s*b[1],.38],[b[0],s*b[1],.43],[a[0],s*a[1],.43]],[11,12,13])
  }
 }
 for(const s of [-1,1]){
  const x=s<0?-2.244:2.152
  face([[x,-.75,.184],[x,.75,.184],[x,.75,.664],[x,-.75,.664]],body)
  for(const q of [-1,1]){
   face([[x+.01*s,.413*q,.49],[x+.01*s,.718*q,.49],[x+.01*s,.718*q,.647],[x+.01*s,.413*q,.647]],s>0?[255,232,187]:[247,44,10])
   const tire=Array.from({length:16},(_,i)=>[s*1.45+.315*Math.sin(i*.392699),q*.963,.247+.315*Math.cos(i*.392699)])
   face(tire,[6,6,7])
   face(tire.map(([a,b,c])=>[(a+s*1.45)*.5,q*.973,(c+.247)*.5]),[51,50,49])
  }
 }
 const geometry=new BufferGeometry()
 geometry.setIndex(indices)
 geometry.setAttribute('position',new BufferAttribute(new Float32Array(vertices),3))
 geometry.setAttribute('paint',new BufferAttribute(new Uint8Array(colors),3,true))
 return geometry
}
export function lateTraffic(u){
 const fleet=new Group()
 const carMat=new ShaderMaterial({side:DoubleSide,uniforms:u,
 vertexShader:`
  attribute vec3 paint;
  varying vec3 p,colour;
  void main(){p=(modelMatrix*vec4(position,1.)).xyz;colour=paint;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
 fragmentShader:`
  varying vec3 p,colour;
  void main(){
    vec3 n=normalize(cross(dFdx(p),dFdy(p)));
    vec3 r=reflect(normalize(p-cameraPosition),n);
    float intensity=.54+.39*max(0.,n.z)+.27*cos(p.x*.303);
    vec3 c=colour*intensity;
    c+=vec3(.032,.036,.042)*max(0.,r.z);
    c+=vec3(.152,.108,.062)*pow(max(0.,dot(r,normalize(vec3(sin(p.x*.31),.31,.8)))),13.);
    gl_FragColor=vec4(c,1.);
  }`})
 const lights=new BufferGeometry()
 lights.setAttribute('position',new BufferAttribute(new Float32Array([2.172,.598,.568,2.172,-.598,.568,-2.27,.548,.57,-2.27,-.548,.57]),3))
 const bulbs=new ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,blending:AdditiveBlending,
  vertexShader:`
   uniform float screenHeight;
   varying vec3 tint;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    tint=position.x>0.?vec3(.99,.872,.689):vec3(.89,.146,.049);
    gl_Position=projectionMatrix*p;
    gl_Position.z-=.00054*gl_Position.w;
    gl_PointSize=clamp(screenHeight*projectionMatrix[1][1]*.92/max(.1,-p.z),3.,47.);
   }`,
  fragmentShader:`
    varying vec3 tint;
    void main(){
     vec2 q=gl_PointCoord-.5;
     q.y*=1.22;
     float r=dot(q,q);
     gl_FragColor=vec4(tint*(exp(-r*185.)+.186*exp(-r*22.)),1.);
    }`})
 for(const [v,y,x,c] of cars){
  const vehicle=new Mesh(carShape(c),carMat)
  vehicle.rotation.z=v<0?Math.PI:0
  vehicle.add(new Points(lights,bulbs))
  vehicle.position.set(x,y,0)
  fleet.add(vehicle)
 }
 function update(t,d){
  fleet.visible=d>24&&d<680
  if(!fleet.visible)return
  fleet.children.forEach((body,i)=>{
   const [v,y,x]=cars[i]
   body.position.x=((v*(t%94176)+x+96)%192+192)%192-96
  })
 }
 return {fleet,update}
}
export const streetGLSL=`
vec3 streetExposure(vec3 c,vec3 p,vec3 n,float t){
 vec2 block=(p.xy+vec2(36.,29.))/vec2(68.,80.);
 vec2 avenue=abs(fract(block+.5)-.5)*vec2(68.,80.);
 float road=min(avenue.x,avenue.y);
 vec2 grid=vec2(floor((p.x+4.)/21.),floor((p.y+4.)/21.));
 float poolA=fract((p.x+4.)/21.)-.5;
 float poolB=fract((p.y+4.)/21.)-.5;
 float pulse=avenue.x<avenue.y?poolB:poolA;
 vec2 row=avenue.x<avenue.y?vec2(floor(block.x+.5)+29.,grid.y):vec2(grid.x,floor(block.y+.5)+48.);
 float heat=hash(row);
 vec3 sodium=mix(vec3(.36,.204,.083),vec3(.124,.207,.249),smoothstep(.67,.84,heat));
 float a=1./(1.+17.*pulse*pulse+.071*road*road+.041*p.z*p.z);
 float distanceToPool=length(p.xy);
 float coverage=smoothstep(20.,64.,distanceToPool+travel*.069);
 float glow=smoothstep(16.,178.,travel);
 float aim=.56+.44*abs(n.z);
 float blvd=1.-smoothstep(5.,16.3,road);
 c+=sodium*(.34+.79*heat)*coverage*(.23+.77*glow)*aim*(a+.146*blvd);
 if(p.z<.42&&abs(p.y+29.)<8.4&&travel<650.){
  for(int i=0;i<6;i++){
   float dir=mod(float(i),2.)<1.?1.:-1.;
   float speed=dir>0.?11.36:-9.44;
   float start=i==0?-3.2:i==1?3.6:i==2?58.7:i==3?-58.6:i==4?-65.2:67.2;
   float dx=dir*(p.x-mod(speed*mod(t,94176.)+start+96.,192.)+96.);
   float dy=p.y+(dir>0.?31.25:26.74);
   float beam=clamp(dx-1.9,.0,50.);
   float line=abs(dy)-.576;
   float head=exp(-.125*beam-line*line/(.53+.097*beam*beam))*smoothstep(1.88,2.42,dx);
   float tail=exp(-.72*abs(dx+2.37)-.95*line*line);
   float shade=exp(-.89*dy*dy-.146*dx*dx);
   c=c*(1.-.79*shade)+head*vec3(.45,.371,.247)+tail*vec3(.103,.019,.003);
  }
 }
 return c;
}
`
