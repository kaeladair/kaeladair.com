// Positions are world metres. Sample at rest so joined vertices move together.
// Static depth and colour projectors must still use the original position.
export const wind = `
vec3 bendPlant(vec3 pos,float kind,float time){
  // These attributes are unnormalised unsigned bytes.
  if(kind!=2. && kind!=4. && kind!=5.) return pos;
  float flex;
  if(kind==2.){
    // The trunk hardly moves below the eaves. Shorter palms are sheltered.
    flex=smoothstep(4.1,14.4,pos.z);
  }else if(kind==4.){
    if(pos.x>1.){
      // The long, low tips of the potted flax can hang below its rim.
      vec2 d=pos.xy-vec2(3.381,-1.115);
      flex=.52*max(smoothstep(.35,.91,pos.z),smoothstep(.09,.44,dot(d,d)));
    }else{
      flex=smoothstep(.09,.97,pos.z);
    }
  }else{
    if(pos.x>1.) return pos; // sheltered indoor shelf
    if(pos.y>0.){
      // The cascading gallery vines rest on the guard rail.
      flex=.84*smoothstep(.0,.28,5.315-pos.y);
    }else{
      // Pin the soil line, three wall ties and the lip above the slider.
      float freeEnd=.43*smoothstep(.32,.54,-pos.x)*smoothstep(-.024,.102,pos.z);
      flex=.71*max(smoothstep(.276,.471,pos.z),freeEnd)*smoothstep(.255,.353,-pos.y);
    }
  }
  if(flex<=0.) return pos;
  // A passing breeze, with a long lull between the stronger pulses. Mass
  // delays the crowns. Smaller leaves catch a little of the trailing gust.
  float front=dot(pos,vec3(.31,.17,.051));
  float swell=.5+.5*sin(.397*time-.57*front);
  flex*=.31+.69*swell*swell;
  if(kind==2.){
    float arc=sin(.713*time-front+.76*swell);
    float tip=sin(1.584*time-dot(pos,vec3(.67,.35,.52))-.41*arc);
    float fan=sin(2.397*time-dot(pos,vec3(1.37,-.32,1.71))-.54*tip);
    return pos+flex*(arc*vec3(.079,.029,0.)+tip*vec3(.023,-.019,-.011)+fan*vec3(.01,.007,.01));
  }
  float arc=sin(1.087*time-front-.41*pos.z+.83*swell);
  float tip=sin(2.261*time-dot(pos,vec3(2.59,1.37,3.46))-.57*arc);
  float flutter=sin(3.715*time-dot(pos,vec3(7.84,-4.26,8.88))-.48*tip);
  return pos+flex*(arc*vec3(.0105,.0037,-.0012)+tip*vec3(.004,-.0021,.0039)+flutter*vec3(.0012,.0009,.0018));
}
`
