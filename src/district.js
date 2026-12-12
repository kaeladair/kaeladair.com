// Continuous street lighting beyond the individually modelled blocks.
// The roads follow the 68 x 80 m parcels used by the close geometry.
export const district=`
float districtHash(vec2 p){
 vec3 v=fract(p.xyx*vec3(.1096,.1121,.0947));
 v+=dot(v,v.yxz+24.36);
 return fract((v.x+v.y)*v.z);
}
vec3 districtFloor(vec2 p,float footprint,float range){
 float distant=smoothstep(155.,690.,range);
 p+=distant*vec2(11.*sin(.005*p.y+.009*p.x),8.1*sin(.0067*p.x));
 vec2 b=(p+vec2(36.,29.))/vec2(68.,80.);
 vec2 gap=abs(fract(b+.5)-.5)*vec2(68.,80.);
 float street=min(gap.x,gap.y);
 float axis=gap.x<gap.y?p.y:p.x;
 float n=gap.x<gap.y?floor(b.x+.5):floor(b.y+.5);
 float lane=axis/20.5+districtHash(vec2(n,87.14));
 float busy=smoothstep(.35,.58,districtHash(vec2(n,14.2)));
 float arterial=1.-smoothstep(.05,.19,abs(fract(n/6.+.5)-.5));
 float segment=districtHash(vec2(n,floor(lane)));
 float curb=street-(3.2+3.*segment);
 float delta=20.5*(fract(lane)-.5)+.84*segment;
 float spread=1.+footprint*.36;
 float pool=(curb*curb+.67*delta*delta)/spread;
 float heat=districtHash(vec2(n,11.))*.61+segment*.39;
 vec3 lamp=mix(vec3(.416,.216,.077),vec3(.156,.252,.336),smoothstep(.57,.78,heat+.24*segment));
 vec2 lot=p/vec2(13.,17.);
 vec2 e=abs(fract(lot)-.5)*vec2(13.,17.);
 float roof=1.-smoothstep(.1,1.4+footprint,max(e.x-4.6,e.y-5.7));
 float block=(.38+.68*districtHash(floor(lot)))*(.29+.71*roof);
 float window=districtHash(floor(p/vec2(4.8,8.34)));
 float road=1.-smoothstep(5.,10.+footprint,street);
 vec3 asphalt=vec3(.019,.029,.044)+vec3(.013,.016,.017)*block*(1.-road);
 float run=.33+.41*busy+.57*arterial;
 float change=abs(gap.x-gap.y);
 float channel=smoothstep(.0,2.7,change);
 float lights=run*(.17+.91*segment)*(.087*road+.74/(1.+.129*pool))/(1.+.071*footprint);
 lights*=channel*(1.-smoothstep(7.,14.,street));
 float filament=run*channel*exp(-pool*1.11)/(1.+.32*footprint);
 float night=smoothstep(.926,1.,window)*channel*block/(1.+footprint*.39);
 vec3 c=asphalt+lamp*(lights+night*.59+filament*2.);
 c*=.86+.23*districtHash(floor(b));
 c+=vec3(.048,.022,.008)*arterial*road/(1.+.5*street);
 return mix(c,vec3(.037,.049,.061),smoothstep(920.,3800.,range));
}
vec3 outerCity(vec3 origin,vec3 v,vec3 sky){
 float d=(-.122-origin.z)/min(-.0007,v.z);
 vec2 world=origin.xy+v.xy*d;
 float width=length(fwidth(world));
 float fog=smoothstep(2450.,4320.,d);
 vec3 c=districtFloor(world,min(55.,width),length(world));
 return mix(c,sky,max(fog,smoothstep(-.027,-.005,v.z)));
}
`
