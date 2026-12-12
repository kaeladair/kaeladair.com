import {Points,BufferGeometry,BufferAttribute,AdditiveBlending,ShaderMaterial} from 'three'
// Sinuous boulevards over a rectilinear basin. Individual lamps live at
// heights and setbacks in metres, lit on the same projection as the roofs.
export function basin(shared) {
 let seed=43151
 const rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
 const points=[],colors=[],weight=[],style=[]
 const palette=[[1,.762,.492],[1,.839,.633],[.853,.918,1],[.954,.933,.869],[.527,.861,.83],[1,.57,.329],[1,.31,.102],[.88,.91,.78],[.44,.699,.951]]
 function point(x,y,z,e,c,k){
  if(x*x+y*y<54*54)return
  const far=Math.min(1,Math.max(0,(Math.hypot(x,y)-130)/470))
  if(far<.05 && z<5.5 && rand()<.82)return
  points.push(x+far*16*Math.sin(y*.004+x*.002),y+far*8.8*Math.sin(x*.005),z)
  colors.push(...palette[c]);weight.push(e);style.push(k)
 }
 for(let i=-23;i<=24;i++)for(let j=-16;j<=32;j++){
  const x=68*i-36,y=80*j-29
  const district=.57+.27*Math.sin(x*.009+y*.014)+.21*Math.cos(x*.031)+.23*rand()
  const col=[0,2,1,5,7,1][Math.floor(rand()*6)]
  const main=j%5===0||i%7===1
  let step=main?8.3:16.9
  for(let k=0;k<67;k+=step){
   if(rand()<.2)continue
   const side=rand()>.53?1:-1
   point(x+k+rand()*2.8,y+side*(5.7+rand()),5.7+1.7*rand(),(.293+rand()*.836)*district,rand()<.66?col:Math.floor(rand()*6),0)
   if(main||rand()<.22){
    const warm=rand()<.47
    point(x+k+2.27,y+side*.965,1.24,.5+rand()*.31,warm?6:3,1)
    point(x+k+2.27,y+side*.965+1.3,1.24,.44+rand()*.31,warm?6:3,1)
   }
  }
  if(i%4===0||rand()<.63)for(let k=0;k<80;k+=15){
   point(x+(rand()>.5?4:-4),y+k,5.9,.54+rand()*.61,palette.length>6&&rand()<.72?col:3,0)
  }
  const num=(12+rand()*26)*district
  for(let k=0;k<num;k++){
   const a=x+8+rand()*54,b=y+11+rand()*58
   if(Math.hypot(a,b)<120)continue
   let h=rand()*6.74+1.13
   if(rand()<.15)h+=12.83
   const c=rand()<.32?Math.floor(rand()*9):col
   point(a,b,h,.12+rand()**2*.74,c,2)
   if(rand()>.77)point(a+2.8,b,h,rand()*.48,c,2)
  }
 }
 const geo=new BufferGeometry()
 geo.setAttribute('position',new BufferAttribute(new Float32Array(points),3))
 geo.setAttribute('lightColor',new BufferAttribute(new Float32Array(colors),3))
 geo.setAttribute('strength',new BufferAttribute(new Float32Array(weight),1))
 geo.setAttribute('style',new BufferAttribute(new Float32Array(style),1))
 const mat=new ShaderMaterial({uniforms:shared,depthWrite:false,transparent:true,blending:AdditiveBlending,
 vertexShader:`
  uniform float screenHeight;
  uniform float travel,phone;
  attribute vec3 lightColor;
  attribute float strength,style;
  varying vec3 light;
  void main(){
   vec4 v=modelViewMatrix*vec4(position,1.);
   gl_Position=projectionMatrix*v;
   float z=-v.z;
   float spread=.64+.49*strength;
   float r=projectionMatrix[1][1]*screenHeight*.5*spread/max(.23,z);
   float opacity=smoothstep(.15,3.2,r)+.116;
   gl_PointSize=clamp(2.75+2.62*r,3.,14.);
   float depth=length(position.xy);
   // Air over the basin. Stop the lamps forming a bright, infinitely
   // thin horizon by accounting for both distance and local hills.
   float downrange=max(.0,z-travel*(1.+phone*.12));
   float valley=.79+.13*sin(position.x*.00437)+.164*cos(position.x*.0083+.65);
   float extinction=exp(-downrange*(.00174+.0022*(1.-smoothstep(26.,320.,travel))));
   extinction*=1.-smoothstep(875.,2060.,downrange/valley);
   float dim=(.38+.62*smoothstep(30.,261.,depth+travel*.31))*smoothstep(-.3,12.,z)*extinction;
   light=lightColor*strength*opacity*(1.44-.37*step(1.5,style))*dim;
   light*=.19+.81*smoothstep(4.6,66.,travel);
   if(z<1.)gl_Position=vec4(3.,3.,3.,1.);
  }`,
 fragmentShader:`
  varying vec3 light;
  void main(){vec2 r=(gl_PointCoord-.5)*vec2(1.57,2.18);float d=dot(r,r);
   float lum=exp(-36.*d)*.93+.168*exp(-5.*d)+.018*exp(-d*2.3);
   gl_FragColor=vec4(light*lum*.80,1.);
  }`})
 const lamps=new Points(geo,mat);lamps.frustumCulled=false;lamps.renderOrder=1
 return lamps
}
