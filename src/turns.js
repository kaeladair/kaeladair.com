import {monitorCamera,glass} from './monitorCamera'
import {turn,cabinet} from './gaze'

const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const limit=(a,cap)=>Math.min(cap,Math.max(-cap,a))
const smooth=t=>t*t*(3-2*t)

export function lookControls({room,computer,canTurn,focused,reduced,render,pause,resume}){
 let x=0,y=0,toX=0,toY=0,vx=0,vy=0,handle=0,t0=0
 let drag=null,lastTap=0,centering=null,suppress=0
 const keys=new Set()
 const off=()=>Math.abs(wrap(x))+Math.abs(y)>.0001
 const view=()=>monitorCamera(+focused(),innerWidth/innerHeight<1.24,innerWidth/innerHeight)
 function place(){
  const desk=focused(),box=cabinet(turn(view(),x,y),glass,innerWidth,innerHeight)
  const visible=box&&(!desk||off())&&!centering
  computer.hidden=!visible
  if(!visible)return
  const [cx,cy,w,h]=box
  computer.setAttribute('aria-label',desk?'Recenter on the computer':'Open the computer')
  computer.style.cssText='left:'+cx+'px;top:'+cy+'px;width:'+Math.max(w,desk?0:h*1.2)+'px;height:'+h+'px;--glass:'+(desk?0:w*.72)+'px'
 }
 function loop(now){
  handle=0
  const dt=Math.max(.001,Math.min(.048,(now-t0)*.001))
  t0=now
  if(centering){
   const {time,duration,ox,oy,then}=centering
   const a=Math.max(0,Math.min(1,(now-time)/duration))
   x=toX=ox*(1-smooth(a));y=toY=oy*(1-smooth(a))
   if(a>=1){
    centering=null
    render();place()
    if(then)then()
    else resume()
    return
   }
  }else{
   if(keys.size){
    toX+=1.65*dt*(keys.has('ArrowRight')-keys.has('ArrowLeft'))
    toY+=1.35*dt*(keys.has('ArrowUp')-keys.has('ArrowDown'))
   }else if(!drag){
    const dec=Math.exp(-dt/.124)
    toX+=vx*.124*(1-dec);toY+=vy*.124*(1-dec)
    vx*=dec;vy*=dec
   }
   toY=limit(toY,1.375)
   const follow=reduced()?1:1-Math.exp(-dt/(drag ? .023 : .035))
   x+=(toX-x)*follow;y+=(toY-y)*follow
   if(!drag&&!keys.size&&Math.abs(x-toX)+Math.abs(y-toY)+.1*(Math.abs(vx)+Math.abs(vy))<.0003){
    x=toX=wrap(toX);y=toY
    render();place();resume()
    return
   }
   if(drag&&Math.abs(x-toX)+Math.abs(y-toY)<.0001){render();place();resume();return}
  }
  render()
  if(!centering)place()
  handle=requestAnimationFrame(loop)
 }
 function start(){
  if(handle||document.hidden)return
  pause()
  t0=performance.now()
  handle=requestAnimationFrame(loop)
 }
 function release(e){
  if(!drag||drag.id!==e.pointerId)return
  const moved=drag.moved
  if(!moved||performance.now()-drag.time>74||reduced()||e.type!=='pointerup')vx=vy=0
  drag=null;delete room.dataset.drag
  if(moved){
   suppress=performance.now()+350
   start()
  }else if(e.type==='pointerup'&&!e.target.closest('button')){
   const t=performance.now()
   if(t-lastTap<320){lastTap=0;center()}else lastTap=t
  }
 }
 function center(then){
  if(centering){if(then)centering.then=then;return}
  drag=null;keys.clear();delete room.dataset.drag
  vx=vy=0
  if(!off()||reduced()){reset();place();render();if(then)then();else resume();return}
  const ox=wrap(x),oy=y
  centering={ox,oy,time:performance.now(),duration:Math.min(570,190+160*Math.hypot(ox,oy)),then}
  computer.hidden=true
  start()
 }
 function reset(){
  cancelAnimationFrame(handle)
  x=y=vx=vy=toX=toY=handle=0
  centering=drag=null;keys.clear();delete room.dataset.drag
 }
 room.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||centering||!canTurn()||e.target.closest('#exitRoom'))return
  suppress=vx=vy=0
  const lens=view()
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,time:performance.now(),moved:false,k:lens.film/innerWidth}
 })
 room.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId||centering)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(!drag.moved){
   if(Math.abs(dx)+Math.abs(dy)<(e.pointerType==='touch'?7:4))return
   drag.moved=true
   try{room.setPointerCapture(e.pointerId)}catch{}
   room.dataset.drag='true'
  }
  const t=performance.now(),dt=Math.min(.052,Math.max(.008,(t-drag.time)*.001))
  const a=-dx*drag.k,b=dy*drag.k
  toX+=a;toY=limit(toY+b,1.375)
  const f=1-Math.exp(-dt/.042)
  vx+=f*(limit(a/dt,4.7)-vx);vy+=f*(limit(b/dt,3.3)-vy)
  drag.x=e.clientX;drag.y=e.clientY;drag.time=t
  start()
 })
 for(const event of ['pointerup','pointercancel','lostpointercapture'])addEventListener(event,release)
 room.addEventListener('click',e=>{
  if(e.detail&&performance.now()<suppress&&!e.target.closest('#exitRoom')){e.preventDefault();e.stopPropagation()}
 },true)
 addEventListener('keydown',e=>{
  if(!canTurn()||e.ctrlKey||e.metaKey||e.altKey)return
  if(e.key.startsWith('Arrow')&&!centering){
   e.preventDefault()
   keys.add(e.key);vx=vy=0;start()
  }else if((e.key==='r'||e.key==='R'||e.key==='Home')&&!e.repeat){e.preventDefault();center()}
 })
 addEventListener('keyup',e=>keys.delete(e.key))
 function interrupt(){
  const cb=centering?.then
  keys.clear();drag=null;delete room.dataset.drag
  vx=vy=0
  cancelAnimationFrame(handle);handle=0
  if(centering){reset();cb?.()}
  else{x=toX=wrap(x);toY=y}
 }
 addEventListener('blur',()=>{if(handle||drag){interrupt();if(canTurn())resume()}})
 return {place,off,center,reset,interrupt,active:()=>!!handle,pose:()=>off()?[wrap(x),y]:null}
}
