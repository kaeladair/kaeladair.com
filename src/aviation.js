// Straight tracks in kilometres from the courtyard, with velocities in km/s.
// Each pair of wing lights is unresolved at this distance. A short exposure
// separates the colours along the apparent course as in the overlook.
export const aviation = `
float airPulse(float offset,float width){
 float q=offset/width;
 return exp(-q*q);
}
float airOptics(vec2 point,float smear){
 vec2 d=point+vec2(.42*smear,0.);
 vec2 core=d/vec2(.89+.48*smear,.84);
 vec2 halo=d*vec2(.77,1.19);
 float r2=dot(halo,halo);
 return .90*exp(-1.28*dot(core,core))+.245*exp(-.49*r2)+.042*exp(-.102*r2);
}
vec3 airTrack(vec3 ray,float px,float age,float duration,vec3 origin,vec3 velocity,
              float radius,float power,float period,float phase,float twice){
 if(age<0.||age>duration)return vec3(0.);
 vec3 pos=origin+age*velocity;
 float invRange=inversesqrt(dot(pos,pos));
 vec3 bearing=pos*invRange;
 vec3 delta=ray-bearing;
 // Resolve the optical profile and strobes only inside a small cone.
 if(dot(delta,delta)>.0016)return vec3(0.);
 vec3 east=normalize(vec3(bearing.y,-bearing.x,0.));
 vec3 up=cross(east,bearing);
 vec2 speed=vec2(dot(velocity,east),dot(velocity,up))*invRange;
 vec2 along=normalize(speed);
 float angular=max(.86*px,radius);
 vec2 tangent=vec2(dot(delta,east),dot(delta,up))/angular;
 vec2 q=vec2(dot(tangent,along),dot(tangent,vec2(-along.y,along.x)));
 float trail=min(1.1,length(speed)/(.000001+40.*angular));
 float beat=mod(age+phase,period);
 float white=airPulse(beat-.2,.051)+twice*.68*airPulse(beat-.345,.046);
 float red=airPulse(beat-.73,.098);
 float opacity=smoothstep(0.,7.,age)*smoothstep(0.,9.,duration-age);
 opacity*=power*(.94+.045*sin(7.*bearing.x+age*.46)+.015*sin(2.*age+phase));
 float span=min(1.,radius/angular);
 // The steady approach light, the nearer wing and a red belly beacon.
 vec3 light=vec3(1.,.945,.831)*.62*airOptics(q,trail);
 vec3 nav=speed.x<0.?vec3(.933,.298,.192):vec3(.412,.769,.627);
 light+=nav*.32*airOptics((q-vec2(1.26,.24)*span)*1.14,trail);
 light+=vec3(.98,.251,.149)*(.60*red)*airOptics((q-vec2(.32,-.32)*span)*1.12,trail);
 vec2 wing=q+vec2(1.60,.12)*span;
 vec2 glint=wing*vec2(.25,2.24);
 float flash=airOptics(wing*.91,.22*trail)+.084*exp(-dot(glint,glint));
 light+=vec3(.89,.937,1.)*(.92*white*flash);
 return light*opacity;
}
vec3 arrivals(vec3 unitViewDirection,float elapsed,float travel,float pixelSize){
 vec3 ray=unitViewDirection;
 if(travel>=112.||ray.z<.19||ray.z>.94||ray.y<=0.)return vec3(0.);
 vec3 lights=vec3(0.);
 // Two paths through the sliver between the palms and the apartment roof.
 if(ray.z<.46&&ray.x<-.54){
  lights+=airTrack(ray,pixelSize,mod(elapsed+10.5,55.64),55.64,
   vec3(-12.89761,5.93590,4.79860),vec3(.090415,.012413,-.0027),
   .00095,.92,1.02,.0,1.);
  lights+=airTrack(ray,pixelSize,mod(elapsed+31.8,75.23),75.23,
   vec3(-11.56950,9.95883,5.63398),vec3(-.138298,.010656,.007),
   .00076,.59,1.105,.37,0.);
 }
 // The taller portrait frame also sees traffic crossing above the gallery.
 if(ray.z>.40&&ray.z<.74&&ray.x<-.10){
  lights+=airTrack(ray,pixelSize,mod(elapsed+66.5,97.61),97.61,
   vec3(-2.35207,10.73859,5.47893),vec3(-.030074,-.084879,-.005),
   .00204,.87,1.105,1.48,0.);
 }
 if(ray.z>.57){
  lights+=airTrack(ray,pixelSize,mod(elapsed+63.5,107.36),107.36,
   vec3(9.02047,-1.05836,7.23696),vec3(-.130871,.097790,.003),
   .00146,.67,1.19,1.85,0.);
  lights+=airTrack(ray,pixelSize,mod(elapsed+116.8,133.8),91.,
   vec3(-6.438,3.550,9.503),vec3(.123,.074,-.003),
   .00139,.61,1.02,2.22,1.);
 }
 return lights*(1.-smoothstep(11.,112.,travel));
}
`
