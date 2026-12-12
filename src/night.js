import {aviation} from './aviation.js'

// Both renderers see one vault in world coordinates. An alpha holdout in
// the baked light field leaves a clear line of sight to the moving sky.
export const night=`
   ${aviation}
   float n(vec2 p){vec3 v=fract(p.xyx*.1367);v+=dot(v,v.zxy+19.173);return fract((v.x+v.z)*v.y);}
   float band(vec2 p){
    vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
    return mix(mix(n(a),n(a+vec2(1,0)),b.x),mix(n(a+vec2(0,1)),n(a+1.),b.x),b.y);
   }
   vec3 nightSky(vec3 v,float time,float travel,float pixel){
   float az=atan(v.x,v.y);
   float el=asin(clamp(v.z,-1.,1.));
   float h=smoothstep(.028,.91,el);
   vec2 layer=vec2(az*3.81-time*.005,el*12.4+.19*sin(az*9.7));
   float clouds=.54*band(layer)+.265*band(layer*2.4)+.12*band(layer*5.87)+.075*band(layer*14.);
   vec3 color=mix(vec3(.059,.095,.162),vec3(.011,.022,.057),h);
   color+=vec3(.076,.067,.042)*(clouds-.436)*exp(-2.3*abs(el-.221));
   color+=vec3(.027,.011,.006)*exp(-14.*abs(.04-el))*(.25+clouds);
   color=mix(color,vec3(.029,.041,.052)+(.003+clouds*.006)*smoothstep(-.16,.03,el),smoothstep(34.,283.,travel));
   color+=arrivals(v,time,travel,max(.00015,pixel));
   return color;
   }
`
