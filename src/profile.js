// The close-up shares the physical glass and the clock of the workspace.
// The transcript is also suitable for a DOM live region, without line wraps.
const name = 'Kael Adair'
const role = ['Lead Vehicle', 'Software Engineer', '@ Rainmaker']
export const profileText = name + '\n\n' + role.join(' ')

// A small single-stroke character set for the CRT. Draw the beam paths once,
// so workers, the main thread, and phones use the same metrics and hinting.
// Each character occupies twelve units, with a twelve-unit cap height.
const pen = {
  K:'M2 0L2 12M10 0L2 7.8M5.5 4.65L10.25 12',
  A:'M1.25 12L5.65 0L6.35 0L10.75 12M2.9 7.8L9.1 7.8',
  L:'M2.6 0L2.6 12L10 12',
  V:'M1.25 0L5.65 12L6.35 12L10.75 0',
  S:'M9.45 1.05Q8.15 0 5.64 0Q2.3 0 2.3 2.85Q2.3 5 5 5.68L7.1 6.24Q9.75 6.89 9.75 9.04Q9.75 12 5.68 12Q3.12 12 1.84 10.65',
  E:'M10 0L2.45 0L2.45 12L10 12M2.45 5.8L9.34 5.8',
  R:'M2.29 12L2.29 0L5.86 0Q9.71 0 9.71 3.25Q9.71 6.5 5.86 6.5L2.29 6.5M6 6.5L10.22 12',
  a:'M2.55 4.37Q3.99 3.51 5.89 3.51Q9.42 3.51 9.42 6.39L9.42 12.23M9.39 6.99L6.57 6.99Q2.24 6.99 2.24 9.69Q2.24 12.03 5.33 12.03Q7.65 12.03 9.42 9.94',
  c:'M9.7 4.35Q8.61 3.5 6.96 3.5Q2.52 3.5 2.52 7.75Q2.52 12 6.96 12Q8.6 12 9.78 11.04',
  d:'M9.47 -0.57L9.47 12.19M9.47 5.34Q8.13 3.49 5.99 3.49Q2.36 3.49 2.36 7.74Q2.36 12 5.99 12Q8.13 12 9.47 10.12',
  e:'M2.39 7.71L9.71 7.71Q9.71 3.5 6.2 3.5Q2.29 3.5 2.29 7.82Q2.29 12 6.63 12Q8.45 12 9.73 11.13',
  f:'M4.85 12L4.85 2.74Q4.85 -0.11 7.82 -0.11L10.05 -0.11M1.95 3.83L9.66 3.83',
  g:'M9.43 3.44L9.43 11.71Q9.43 15.71 5.69 15.71Q3.91 15.71 2.57 14.93M9.43 5.32Q8.03 3.49 5.88 3.49Q2.28 3.49 2.28 7.59Q2.28 11.7 5.88 11.7Q8.03 11.7 9.43 9.97',
  h:'M2.55 -0.57L2.55 12M2.55 5.84Q4.07 3.5 6.48 3.5Q9.49 3.5 9.49 6.81L9.49 12',
  i:'M2.81 3.75L6.29 3.75L6.29 12M2.65 12L9.94 12M6.29 -0.6L6.29 1.01',
  k:'M2.59 -0.57L2.59 12M9.77 3.42L2.59 9.48M5.6 6.87L10 12.05',
  l:'M2.76 -0.08L6.13 -0.08L6.13 9.08Q6.13 12 8.49 12L10.02 12',
  m:'M1.44 12L1.44 3.46M1.44 5.48Q2.38 3.49 4 3.49Q5.99 3.49 5.99 5.89L5.99 12M5.99 5.48Q6.97 3.49 8.54 3.49Q10.56 3.49 10.56 5.89L10.56 12',
  n:'M2.55 12L2.55 3.46M2.55 5.84Q4.07 3.5 6.48 3.5Q9.49 3.5 9.49 6.81L9.49 12',
  o:'M6 3.49Q2.21 3.49 2.21 7.75Q2.21 12 6 12Q9.79 12 9.79 7.75Q9.79 3.49 6 3.49',
  r:'M3.01 12L3.01 3.5M3.01 6.56Q4.48 3.54 7.29 3.54Q8.73 3.54 9.92 4.13',
  t:'M4.64 0.92L4.64 9.28Q4.64 12 7.69 12L9.83 12M1.77 3.78L9.55 3.78',
  w:'M1 3.44L3.25 12L3.63 12L6 5.41L8.37 12L8.75 12L11 3.44',
  '@':'M8.13 9.49Q6.87 11.08 5.39 11.08Q3.38 11.08 3.38 8.17Q3.38 4.6 6.15 4.6Q7.21 4.6 8.13 5.45M8.13 4.4L8.13 9.49Q8.13 10.92 9.27 10.92Q11.25 10.92 11.25 6.08Q11.25 0.35 6.62 0.35Q0.76 0.35 0.76 7.97Q0.76 14.95 6.53 14.95Q8.69 14.95 10.13 14.14'
}


// Generated once at build time for reduced motion and slow networks. Use
// the same pen paths, trunnion, convex glass and final eye as in WebGL.
export function stillProfileCSS(){
 const xy=(x,y)=>{
  const a=x/512-1,b=y/384-1
  const k=.48/(.48+.014*(.63*a*a+.37*b*b))
  return [512+512*a*(1-.039*b*b)*k,384+384*b*(1-.035*a*a)*k]
    .map(v=>Math.round(v*10)/10).join(' ')
 }
 function line(text,y,sx,sy,r){
  let path='',x=98
  for(const c of text){
   if(c!==' ')for(const [,op,coords] of pen[c].matchAll(/([MLQ])([^MLQ]+)/g)){
    const [a,b,u,v]=coords.split(' ').map(Number)
    path+=op+xy(x+a*sx,y+b*sy)
    if(op==='Q')path+=' '+xy(x+u*sx,y+v*sy)
   }
   x+=sx*12
  }
  return '<path d="'+path+'" stroke-width="'+r+'"/>'
 }
 const title=line(name,118,5.24,5.92,9.16)
 const post=role.map((s,i)=>line(s,282+95*i,4.04,4.46,6.64)).join('')
 const image='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1024 768">'+
  '<defs><radialGradient id="glass"><stop stop-color="#08202a"/><stop offset="1" stop-color="#06101a"/></radialGradient>'+
  '<filter id="bloom" x="-25%" y="-40%" width="150%" height="180%"><feGaussianBlur stdDeviation="10"/></filter>'+
  '<g id="ink" fill="none" stroke="#c0ecf1" stroke-linejoin="round">'+title+post+
  '<path d="M'+xy(102,597)+'L'+xy(138,597)+'L'+xy(138,653)+'L'+xy(102,653)+'Z" fill="#83cbcd"/></g></defs>'+
  '<path d="M68 15Q512 -6 956 15Q1003 17 1006 63Q1032 384 1006 705Q1003 751 956 753Q512 774 68 753Q21 751 18 705Q-8 384 18 63Q21 17 68 15Z" fill="url(#glass)"/>'+
  '<use xlink:href="#ink" opacity=".65" filter="url(#bloom)"/><use xlink:href="#ink"/></svg>'
 const src=encodeURIComponent(image).replaceAll('%20',' ')
 return '#room[data-shot=paper] #profile{color:transparent;text-shadow:none;border-radius:0;background:center/100% 100% no-repeat url("data:image/svg+xml,'+src+'")}'
}

export function profileCanvas() {
  const canvas = typeof OffscreenCanvas === 'function'
    ? new OffscreenCanvas(1024,768) : document.createElement('canvas')
  canvas.width=1024
  canvas.height=768
  const ctx=canvas.getContext('2d',{alpha:false})
  ctx.fillStyle='#000'
  ctx.fillRect(0,0,1024,768)
  ctx.lineJoin='round'

  // Store beam, near scatter, and diffuse glass bloom in separate channels.
  // Only the phosphor gates and the cursor change during the reveal.
  function row(line,y,sx,sy,stroke) {
    ctx.beginPath()
    let x=98
    for (const c of line) {
      if (c!==' ') {
        for (const [,op,coords] of pen[c].matchAll(/([MLQ])([^MLQ]+)/g)) {
          const [a,b,u,v]=coords.split(' ').map(Number)
          if (op==='M') ctx.moveTo(x+a*sx,y+b*sy)
          else if (op==='L') ctx.lineTo(x+a*sx,y+b*sy)
          else ctx.quadraticCurveTo(x+a*sx,y+b*sy,x+u*sx,y+v*sy)
        }
      }
      x+=sx*12
    }
    ctx.lineWidth=stroke
    ctx.shadowColor=ctx.strokeStyle='#0000ff'
    ctx.shadowBlur=28
    ctx.stroke()
    ctx.shadowColor=ctx.strokeStyle='#00ff00'
    ctx.shadowBlur=6.5
    ctx.stroke()
    ctx.shadowBlur=0
    ctx.strokeStyle='#ff0000'
    ctx.stroke()
  }
  row(name,118,5.24,5.92,9.16)
  role.forEach((line,i)=>row(line,282+95*i,4.04,4.46,6.64))
  return canvas
}

// seconds starts when the close-up begins. A negative value draws a
// fully legible still, including a non-blinking cursor for reduced motion.
export const profileGLSL = /* glsl */ `
vec3 profile(vec3 p, vec3 base, float seconds, sampler2D profileMap) {
  vec3 d=p-vec3(3.111,1.884,1.094);
  vec2 q=vec2(dot(d,vec3(0.67487576,-0.73793137,0.0)),
              dot(d,vec3(0.05014067,0.04585619,0.99768889))) / vec2(0.1375,0.103);
  vec2 ab=q;
  for(int i=0;i<3;i++) ab=q/(1.0-vec2(.039,.035)*ab.yx*ab.yx);
  vec2 uv=clamp(.5+.5*ab,0.,1.);
  vec2 px=vec2(uv.x,1.-uv.y)*vec2(1024.,768.);
  vec3 mask=texture2D(profileMap,uv).rgb;

  // Each complete line settles into the phosphor in a short burst.
  float clockTime=seconds<0.?2.:seconds;
  float row=clamp(floor((px.y-268.)/95.),-1.,2.);
  float delay=row<0.?-.09:.17+.082*row;
  float ink=smoothstep(delay,delay+.074,clockTime);
  float beam=dot(mask,vec3(1.,.48,.29))*ink*(row<0.?1.:.905);

  vec2 dist=abs(px-vec2(120.,625.))-vec2(18.,28.);
  float sd=max(dist.x,dist.y);
  float aa=max(.7,.56*fwidth(sd));
  float pulse=seconds<0.?.86:smoothstep(-.33,.33,cos(5.8*(seconds-.59)));
  float cursor=(1.-smoothstep(-aa,aa,sd)+.14*exp(-.15*abs(sd)));
  beam+=.74*cursor*pulse*smoothstep(.45,.52,clockTime);

  float lines=216.*uv.y;
  float resolved=1.-smoothstep(.23,.52,fwidth(lines));
  beam*=1.+.126*resolved*cos(6.2831853*lines);

  float edge=dot(ab,ab);
  float falloff=max(0.,1.-.32*edge-.13*edge*edge);
  vec3 tube=vec3(.003,.009,.012)+vec3(.006,.025,.036)*falloff;
  vec3 glass=tube+min(base,vec3(.13,.26,.32))*.093;
  vec3 phosphor=vec3(.634,.907,.872)*beam*(1.-.107*edge);
  return clamp(glass+phosphor,0.,1.);
}
`
