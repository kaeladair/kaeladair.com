// Everything here is in world coordinates, shared by both lens choices.
// A source passing outside the window is reflected in the floor and glass
// on the same clock, and only when it lies in the visible aperture.
export const ambience=`
uniform sampler2D glassLight;

float halo3(vec3 r,vec3 source,float size){
 vec3 v=source-cameraPosition;
 float d=dot(v,r);
 float offset=length(v-max(d,.0)*r);
 return size*size/(size*size+offset*offset)*smoothstep(0.,.15,d);
}
vec3 opal(vec3 ray,vec3 source,float radius){
 float core=halo3(ray,source,radius);
 float bloom=halo3(ray,source,radius*2.81);
 float outer=halo3(ray,source,radius*5.9);
 return vec3(1.,.492,.194)*(.231*core+.072*bloom+.011*outer);
}
float passing(float t){
 // A car briefly crosses the far gate at irregular intervals.
 float cycle=floor((t+14.)/19.);
 float k=mod(t+14.,19.)-.9-7.2*hash(vec2(cycle,4.643));
 return k;
}
float headlights(vec3 p,float t){
 float u=passing(t);
 float x=p.x+.264*p.y+.383*p.z;
 float q=(x+6.68-4.73*u);
 float r=q+1.43;
 float strip=.73/(1.+q*q*.91)+.56/(1.+r*r*.93);
 return strip*exp(-.13*p.y*p.y)*(.9+.1*sin(.91*p.x+1.19*p.y));
}
vec3 slidingDoor(vec3 c,vec3 p,vec3 ray,float t){
 if(cameraPosition.y>=-.069||p.y<.005||travel>13.||ray.y<.001)return c;
 vec3 glass=cameraPosition+ray*((-.069-cameraPosition.y)/ray.y);
 if(glass.x<.079||glass.x>1.523||glass.z<.106||glass.z>2.066)return c;
 float mu=1.-abs(ray.y);
 float reflectivity=.10+mu*mu*.49;
 vec3 across=reflect(ray,vec3(0,1,0));
 float toHouse=-11.94/across.y;
 vec3 rr=normalize(glass+across*toHouse-vec3(.762,-.205,1.08));
 vec2 env=.5+vec2(atan(-rr.x,-rr.y)*.15915494,asin(rr.z)*.31830989);
 float imperfections=softnoise(glass.xz*vec2(110.,4.23))*.48+.52*softnoise(glass.xz*vec2(24.,1.91));
 env.y=1.-env.y;
 vec3 image=texture2D(glassLight,env,1.13).rgb;
 vec3 twin=texture2D(glassLight,env+vec2(.0027,.00031),1.35).rgb;
 float curtain=1.-smoothstep(.14,.39,glass.x);
 vec3 ghost=(image*.81+twin*.37)*(reflectivity+.052*curtain);
 vec3 absorption=c*vec3(.866,.912,.95);
 float bluish=(.35+.65*imperfections)*(.47+curtain);
 float beam=headlights(glass,t);
 ghost+=vec3(.011,.033,.064)*bluish*(.55+.45*sin(1.347+glass.x*8.));
 ghost+=vec3(.074,.061,.043)*beam*bluish;
 return mix(absorption+ghost,c,smoothstep(4.,13.,travel));
}
// A narrow band of foliage blocks the spill from the gallery. Project the
// blades onto the actual deck and lintel with a penumbra increasing outward.
float shadowFan(vec2 pp,float t){
 vec2 q=pp-vec2(-1.35,-.55);
 q.y*=1.48;
 float d=length(q);
 float a=atan(q.y,q.x);
 float w=t*.51;
 float s=a*16.7+.96*sin(a*4.7+.08*w)+.46*sin(d*3.17+w*.37)+.14*sin(w+a*4.3);
 float rays=.5+.5*cos(s+.74*cos(s*1.36)+.41*sin(s*.75));
 float mask=softnoise(pp*vec2(2.71,2.22)+.027*vec2(sin(w),cos(w*.86)));
 return clamp(.35*rays+.71*mask+.13*softnoise(pp*5.41)-.13,0.,1.);
}
// Two spaced headlights rake the rough plaster in the same direction as
// their visible reflection. Frond shadows briefly sharpen at the jamb.
float movingFronds(vec2 p,float phase,float t){
 vec2 q=p-vec2(-.46-.81*phase,-.22);
 q.x+=.23*q.y;
 float a=atan(q.y,q.x);
 float r=length(q);
 float ripple=.032*sin(1.55*t+.8*r)+.024*sin(.73*t-2.9*r);
 float blade=sin(24.*(a+ripple)+.67*sin(10.7*a)+.94*r);
 float tips=smoothstep(.32,.77,r)*(1.-smoothstep(1.31,2.63,r));
 return tips*smoothstep(-.59,.89,blade)*(.67+.26*sin(a*6.3));
}
vec3 illumination(vec3 c,vec3 p,vec3 n,vec3 ray,float t,int k,float nearAmount){
 if(travel>23.)return c;
 vec3 warm=vec3(1.,.547,.249);
 float h=headlights(p,t);
 if(k==16&&h>.014&&p.y<1.87&&p.z<3.2){
   float phase=clamp(passing(t)-1.4,-2.2,1.91);
   vec2 plaster=p.xz-vec2(.38*p.y,-.14*p.y);
   float silhouette=.63*movingFronds(plaster,phase,t)+.37*movingFronds(plaster,phase-.42,t);
   float sweep=exp(-.77*pow(abs(p.z-1.36+.1*p.x),2.));
   float shade=h*sweep;
   c+=vec3(.081,.062,.037)*shade*(1.-.91*silhouette);
   c*=1.-.18*shade*silhouette;
 }
 float lampPower=.992+.004*sin(.72*t+2.2)+.002*sin(1.69*t)+.001*sin(t*3.13);
 float screenPower=.911+.056*sin(.81*t+.06*sin(3.7*t))+.03*sin(t*.31+.98);
 // Glowing screen, readings and the small warm pool under the task lamp.
 if(p.x>1.2&&p.y>.05&&p.y<3.42&&p.z<2.43){
  vec3 fromLamp=p-vec3(3.063,.71,1.23);
  vec3 fromTube=p-vec3(2.918,1.724,1.113);
  float task=exp(-1.88*dot(fromLamp,fromLamp));
  float crt=exp(-2.68*dot(fromTube,fromTube))*(1.-smoothstep(2.86,3.21,p.x));
  c*=1.+task*(lampPower-1.);
  c+=vec3(.006,.037,.066)*crt*screenPower*(.24+.76*abs(dot(normalize(fromTube),n)));
  if(k==0&&p.z<.751&&p.x<2.78)c+=task*vec3(.033,.013,.003)*abs(n.x);
 }
 if(k==11||k==16||k==12||k==7||k==8||k==9||k==10||k==19){
  vec2 floorXY=p.xy+vec2(.61,-.21)*p.z;
  vec2 wallXY=p.xz+vec2(.29,.83)*p.y;
  vec2 st=mix(wallXY,floorXY,smoothstep(.2,.89,abs(n.z)));
  float canopy=shadowFan(st,t);
  float ca=caustic(st*.87,t*.61);
  float waterDist=length((p.xy-vec2(-.12,.17))*vec2(.76,.67));
  float amount=1.-smoothstep(.40,5.81,waterDist);
  float broken=.14+1.32*canopy;
  float mask=(k==16?.74:k==8?.38:k==9?.75:k==10?.53:k==11?.49:k==12?.49:k==19?.20:1.);
  c+=vec3(.018,.087,.154)*(.07+ca*broken)*amount*mask;
  if(k==7){
   float shape=exp(-.48*pow(abs(p.x-1.15),2.)-.42*pow(abs(p.y-1.27),2.));
   c+=vec3(.001,.056,.102)*shape*(.064+max(0.,ca)*broken);
   c+=vec3(.009,.015,.024)*h;
  }
  if(k==11||k==16||k==12){
   c*=.891+.279*canopy;
   float mottled=max(.0,canopy-.39);
   c+=broken*mottled*vec3(.09,.056,.021)*exp(-.34*length(p.xy-vec2(-1.1,.386)));
   c+=vec3(.044,.035,.023)*h*broken;
   if(k==11){
    float v=exp(-.82*abs(p.x-1.89)-.62*abs(p.y+.42));
    c+=warm*.023*v;
    c*=1.-.22*smoothstep(1.84,3.24,-p.y);
   }
  }
  if(k==10||k==9){
   float streak=exp(-14.6*pow(abs(p.x-1.42-p.y*.205),2.));
   float warmBand=exp(-26.9*pow(abs(p.x-2.431-p.y*.277),2.));
   float grain=softnoise(p.xy*vec2(27.,4.))*.61+.29*softnoise(p.xy*69.);
   c+=streak*(.23+max(.0,ca))*vec3(.027,.122,.19)*amount;
   c+=warmBand*warm*(.056+.104*grain)*exp(-2.13*abs(p.y-.28));
   c+=h*vec3(.069,.054,.029)*(.43+.94*grain);
  }
 }
 c=slidingDoor(c,p,ray,t);
 if(travel<12.){
  vec3 glow=opal(ray,vec3(-8.388,6.545,4.695),.169)
   +opal(ray,vec3(-14.83,6.545,4.695),.181)
   +opal(ray,vec3(-14.83,6.545,1.935),.15);
  glow+=warm*(.119*halo3(ray,vec3(3.086,.703,1.293),.116)+.043*halo3(ray,vec3(3.067,.711,1.238),.255));
  glow+=vec3(.007,.065,.081)*halo3(ray,vec3(2.958,1.732,1.09),.135)*screenPower;
  glow+=vec3(1.,.44,.106)*halo3(ray,vec3(2.735,2.171,.929),.031)*.108;
  c+=glow*nearAmount;
 }
 return c;
}
`
