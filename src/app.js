import {createCourtyard} from './courtyard'
import {smooth,frameFit,clamp} from './flight'
const get=s=>document.getElementById(s)
const room=get('room'),can=get('court'),exit=get('exitRoom'),enter=get('mark'),bake=get('transport'),scene=get('scene')
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const keys=JSON.parse(get('lights').textContent)
const mesh=get('geometry')
const narrow=()=>+frameFit(innerWidth,innerHeight).phone
const url=image=>image.startsWith('./')?image:'data:image/webp;base64,'+image
function still(){
 const fallback=url(keys[narrow()][0])
 if(bake.getAttribute('src')!==fallback)bake.src=fallback
}
let view,at=0,target=0,frame=0,last=0,elapsed=0,loading,request=0,prepared=false,mark,rect
const options=__TEST__?new URLSearchParams(location.search):null
const study=options?.get('at')??null
const measure=__TEST__&&options.has('metrics')
let report
if(measure){
 report=document.createElement('output')
 report.style.cssText='position:fixed;top:2px;left:8px;z-index:16;color:white;background:#1119;font:13px monospace;padding:4px'
 report.textContent='Preparing geometry'
 document.body.append(report)
}
const door=2410,entry=5.74
function perspectiveSpan(d,phone){
 const s=phone?1.12*d:d
 const h=d*(.164+.488/(1+(d/126)**1.29))*(1-Math.exp(-d/4.6))
 const lens=(phone?21.62:36*920/1672)*Math.pow(1+d/(44+.032*d),.48)*(phone?1+.55*d/(24+d):1)
 return Math.hypot(s+3.8,h)*36/lens
}
function findFrame(t){
 const phone=frameFit(innerWidth,innerHeight).phone
 const span=perspectiveSpan(door,phone),end=perspectiveSpan(0,phone)
 const stops=Math.log(span*entry/end)
 const zoom=Math.exp(stops*smooth(t))
 const want=span*entry/zoom
 if(zoom<entry)return {zoom,city:true,d:door}
 let lo=0,hi=door
 for(let i=0;i<25;i++){
  const mid=(hi+lo)/2
  if(perspectiveSpan(mid,phone)<want)lo=mid;else hi=mid
 }
 const d=t>=1?0:(lo+hi)*.5
 return {zoom,city:false,d}
}
function center(){
 scene.style.transform=''
 const p=get('distance')
 rect=p.getBoundingClientRect()
 mark={x:parseFloat(enter.style.left)||innerWidth*.46,y:parseFloat(enter.style.top)||innerHeight*.545}
 scene.style.transformOrigin=mark.x+'px '+mark.y+'px'
}
function hold(){
 cancelAnimationFrame(frame)
 if(document.hidden||!view||at<1||reduced.matches)return
 const run=now=>{
  if(document.hidden||at<1||target===0)return
  if(!last||now-last>=28){
   elapsed+=last?Math.min(.08,.001*(now-last)):0;last=now
   view.draw(elapsed)
  }
  frame=requestAnimationFrame(run)
 }
 frame=requestAnimationFrame(run)
}
function paint(t){
 const {zoom,city,d}=findFrame(t)
 if(city){
  const k=smooth((zoom-1)/(entry-1))
  const x=(innerWidth*.5-mark.x)*k,y=(innerHeight*.5-mark.y)*k
  scene.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+zoom+')'
  room.style.visibility='hidden'
  window.inRoom=false
 }else{
  window.inRoom=true
  const motion=.016*Math.pow(Math.sin(Math.PI*t),1.34)*smooth((entry*1.5-d/door*entry)/(entry*.66))
  view?.draw(elapsed,d,t===1?null:{motion,zoom,rect,mark})
  room.style.visibility='visible'
 }
}
function settle(inside,focus=true){
 at=target=inside?1:0
 scene.style.transform=''
 scene.style.willChange=''
 room.hidden=!inside
 window.inRoom=inside
 room.style.visibility=inside?'visible':'hidden'
 enter.hidden=inside
 exit.hidden=!inside
 document.body.classList.toggle('entered',inside)
 document.body.classList.remove('riding')
 enter.removeAttribute('aria-busy')
 if(inside&&!view)still()
 if(inside){view?.draw(elapsed);hold()}
 if(focus&&document.hasFocus())(inside?exit:enter).focus({preventScroll:true,focusVisible:false})
}
function ride(){
 cancelAnimationFrame(frame)
 const destination=target>0
 if(!view||reduced.matches||Math.abs(at-target)<.0001){settle(destination);return}
 center()
 document.body.classList.add('riding')
 scene.style.willChange='transform'
 enter.hidden=exit.hidden=true
 room.hidden=false
 const duration=destination?2310:1750
 let prev=performance.now()
 const started=prev,deltas=[]
 const step=now=>{
  const dt=Math.min(Math.max(0,now-prev),54)
  if(measure&&now>prev)deltas.push(now-prev)
  prev=now
  elapsed+=dt*.001
  at=clamp(at+(destination?1:-1)*dt/duration)
  paint(at)
  if(Math.abs(at-target)>.00001)frame=requestAnimationFrame(step)
  else {
   settle(destination)
   if(measure){
    deltas.sort((a,b)=>a-b)
    report.textContent=Math.round(prev-started)+' ms · '+deltas.length+' frames · p95 '+Math.round(deltas[Math.floor(deltas.length*.95)])+' ms · max '+Math.round(deltas.at(-1))+' ms'
   }
  }
 }
 paint(at)
 frame=requestAnimationFrame(step)
}
const pictures=[],pending=[]
async function photographs(which){
 if(!pending[which])pending[which]=Promise.all(keys[which].map(async (data,i)=>{
  const img=new Image()
  img.decoding='async'
  img.fetchPriority=i===0&&target?'high':'low'
  img.src=url(data)
  await img.decode()
  return img
 })).then(images=>pictures[which]=images)
 return pending[which]
}
async function model(){
 if(mesh.dataset.src){
  const response=await fetch(mesh.dataset.src,{priority:target?'high':'low'})
  if(!response.ok)throw new Error('Model unavailable ('+response.status+')')
  return new Uint8Array(await response.arrayBuffer())
 }
 const raw=atob(mesh.textContent)
 const bytes=new Uint8Array(raw.length)
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
 return bytes
}
async function load(){
 if(!loading)loading=(async()=>{
  const [bytes]=await Promise.all([model(),photographs(narrow()),photographs(2),get('city').decode()])
  while(!pictures[narrow()])await photographs(narrow())
  view=await createCourtyard(can,bytes,pictures)
  while(!pictures[narrow()])await photographs(narrow())
  view.size()
  if(at===1)view.draw(elapsed)
  room.dataset.renderer='webgl'
  if(measure)report.textContent='Ready · '+can.width+' × '+can.height
 })().catch(error=>{console.error('Courtyard',error);room.dataset.renderer='still'}).finally(()=>{prepared=true})
 return loading
}
function go(entering,immediate=false){
 const stamp=++request
 target=+entering
 enter.setAttribute('aria-expanded',String(entering))
 room.setAttribute('aria-hidden',String(!entering))
 document.querySelector('main').inert=entering
 enter.inert=entering
 exit.inert=!entering
 if(!entering)enter.removeAttribute('aria-busy')
 if((entering&&(prepared||immediate))||at>0)document.body.classList.add('entered')
 if(immediate){
  settle(entering,false)
  load().then(()=>{
   if(stamp!==request)return
   if(study!==null&&view){
    cancelAnimationFrame(frame);center();at=clamp(parseFloat(study));exit.hidden=true;paint(at)
   }else if(entering){view?.draw(elapsed);hold()}
  })
  return
 }
 if(prepared||(!entering&&!at))ride()
 else {
  enter.setAttribute('aria-busy','true')
  load().then(()=>{
   if(request!==stamp)return
   enter.removeAttribute('aria-busy')
   document.body.classList.add('entered')
   ride()
  })
 }
}
function change(inside){
 if(inside===Boolean(target))return
 const hash=inside?'#about':''
 if(location.hash!==hash){
  try{history.pushState({courtyard:inside},'',location.pathname+location.search+hash)}catch{location.hash=hash}
 }
 go(inside)
}
enter.onclick=()=>change(true);exit.onclick=()=>change(false)
addEventListener('keydown',e=>{if(e.key==='Escape'&&target){e.preventDefault();change(false)}})
function historyChanged(){
 const next=location.hash==='#about'
 if(next!==!!target)go(next)
}
addEventListener('popstate',historyChanged)
addEventListener('hashchange',historyChanged)
document.addEventListener('visibilitychange',()=>{last=0;if(at===1&&target===1)hold()})
reduced.addEventListener('change',()=>{if(at>0&&at<1){cancelAnimationFrame(frame);settle(!!target)}else hold()})
let resizing=0
addEventListener('resize',()=>{
 cancelAnimationFrame(resizing)
 resizing=requestAnimationFrame(async ()=>{
  if(!view){if(at===1)still();return}
  if(!pictures[narrow()]){
   const next=narrow()
   try{await photographs(next)}catch{return}
   if(next!==narrow()||!view)return
  }
  view.size()
  if(at>0&&at<1){center();paint(at)}else if(at===1)view?.draw(elapsed)
 })
})
can.addEventListener('webglcontextlost',e=>{e.preventDefault();cancelAnimationFrame(frame);room.dataset.renderer='still';view=null;settle(!!target,false)})
can.addEventListener('webglcontextrestored',()=>{loading=null;prepared=false;load().then(hold)})
if(location.hash==='#about'||study!==null)go(true,true)
else if(!navigator.connection?.saveData){
 const schedule=()=>{if('requestIdleCallback' in window)requestIdleCallback(load,{timeout:640});else setTimeout(load,126)}
 if(document.readyState==='complete')schedule()
 else addEventListener('load',schedule,{once:true})
}
