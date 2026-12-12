import {connect,settings} from './bridge'
import {clamp,smooth,frameFit,findFrame,entry,door} from './rail'
const get=id=>document.getElementById(id)
const room=get('room'),enter=get('mark'),exit=get('exitRoom'),scene=get('scene'),bake=get('transport')
const keys=JSON.parse(get('lights').textContent)
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const narrow=()=>frameFit(innerWidth,innerHeight).phone
present('controls')
const options=__TEST__?new URLSearchParams(location.search):null
const study=options?.get('at')??null
const measure=__TEST__&&options.has('metrics')
const report=measure?document.createElement('output'):null
if(measure){
 report.style.cssText='position:fixed;top:2px;left:8px;z-index:16;color:white;background:#1119;font:13px monospace;padding:4px'
 report.textContent='Preparing geometry'
 document.body.append(report)
}
let view,loading,failed=false,at=0,target=false,frame=0,last=0,elapsed=0,mark,rect,traveling=false
const still=()=>{
 const data=keys[+narrow()][0]
 const url=data.startsWith('./')?data:'data:image/webp;base64,'+data
 if(bake.getAttribute('src')!==url)bake.src=url
}
function center(){
 scene.style.transform=''
 const box=get('distance').getBoundingClientRect()
 rect={left:box.left,top:box.top,width:box.width,height:box.height}
 mark={x:parseFloat(enter.style.left)||innerWidth*.46,y:parseFloat(enter.style.top)||innerHeight*.545}
 scene.style.transformOrigin=mark.x+'px '+mark.y+'px'
}
function hold(){
 cancelAnimationFrame(frame)
 last=0
 if(document.hidden||!view||at!==1||!target||reduced.matches)return
 const run=now=>{
  if(document.hidden||traveling||!target||!view)return
  if(!last||now-last>=29){
   elapsed+=last?Math.min(.08,.001*(now-last)):0;last=now
   view.draw(elapsed)
  }
  frame=requestAnimationFrame(run)
 }
 frame=requestAnimationFrame(run)
}
function paint(t){
 const {zoom,city,d}=findFrame(t,narrow())
 const k=smooth(t/.51)
 const drift={x:(mark.x/innerWidth-.5)*(1-k),y:(.5-mark.y/innerHeight)*(1-k)}
 if(city||!view){
  const x=(innerWidth*.5-mark.x)*k,y=(innerHeight*.5-mark.y)*k
  scene.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+zoom+')'
  room.style.visibility='hidden'
  if(view&&t>.23)view.draw(elapsed,door,{motion:0,zoom:entry,rect,mark,drift})
 }else{
  const motion=.016*Math.pow(Math.sin(Math.PI*t),1.34)*smooth((entry*1.5-d/door*entry)/(entry*.66))
  view.draw(elapsed,d,t===1?null:{motion,zoom,rect,mark,drift})
  room.style.visibility='visible'
 }
}
function settle(inside,focus=true){
 cancelAnimationFrame(frame)
 traveling=false
 at=+inside;target=inside
 scene.style.transform=''
 scene.style.willChange=''
 room.hidden=!inside
 window.inRoom=inside
 room.style.visibility=inside?'visible':'hidden'
 enter.hidden=inside
 exit.hidden=!inside
 document.body.classList.toggle('entered',inside)
 document.body.classList.remove('riding')
 if(inside){
  if(!view)still()
  view?.draw(elapsed);hold()
 }
 if(focus&&document.hasFocus())(inside?exit:enter).focus({preventScroll:true,focusVisible:false})
}
function ride(){
 cancelAnimationFrame(frame)
 const destination=target
 if(reduced.matches||failed||at===+target||(!view&&!target&&at===1)){settle(target);return}
 traveling=true
 center()
 document.body.classList.add('riding')
 scene.style.willChange='transform'
 enter.hidden=exit.hidden=true
 room.hidden=false
 window.inRoom=true
 const light=settings().lite
 const duration=destination?(light?2030:2100):(light?1430:1590)
 let prev=performance.now()
 const started=prev,deltas=[]
 const step=now=>{
  const dt=Math.min(38,Math.max(0,now-prev))
  if(measure&&now>prev)deltas.push(now-prev)
  prev=now
  elapsed+=dt*.001
  // Move immediately under the tap. On a genuinely cold connection the
  // optical approach has extra runway while GPU resources arrive.
  const next=at+(destination?1:-1)*dt/duration
  if(!view&&destination&&next>.205){
   const limit=narrow()?.341:.332
   at=limit-(limit-Math.max(at,.205))*Math.exp(-dt/455)
  }else at=clamp(next)
  paint(at)
  if(at!==+target)frame=requestAnimationFrame(step)
  else{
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
function redraw(){
 if(!view)return
 if(traveling||(study!==null&&at<1)){center();paint(at)}
 else if(at===1)view.draw(elapsed)
}
function unavailable(error){
 console.warn('Static courtyard',String(error).slice(0,180))
 failed=true;view=null
 room.dataset.renderer='still'
 settle(target,false)
}
function load(){
 if(!loading)loading=(async()=>{
  if(!window.WebGL2RenderingContext||!window.DecompressionStream)throw new Error('WebGL 2 and gzip required for live view')
  const start=performance.now()
  view=await connect({keys,onResize:redraw,onLost:unavailable})
  if(view.config.width!==innerWidth||view.config.height!==innerHeight)view.size()
  room.dataset.thread=view.thread
  room.dataset.renderer='webgl'
  if(measure)report.textContent=view.thread+' · ready in '+Math.round(performance.now()-start)+' ms'
  if(study!==null){
   cancelAnimationFrame(frame);center();at=clamp(parseFloat(study));exit.hidden=true;paint(at)
  }else if(!traveling&&target){view.draw(elapsed);hold()}
 })().catch(unavailable)
 return loading
}
function go(entering,immediate=false){
 target=entering
 enter.setAttribute('aria-expanded',String(entering))
 room.setAttribute('aria-hidden',String(!entering))
 document.querySelector('main').inert=entering
 enter.inert=entering
 exit.inert=!entering
 if(entering||at>0)document.body.classList.add('entered')
 if(immediate)settle(entering,false)
 else ride()
 if(entering)load()
}
function change(inside){
 if(inside===target)return
 const hash=inside?'#about':''
 if(location.hash!==hash){
  try{history.pushState({courtyard:inside},'',location.pathname+location.search+hash)}catch{location.hash=hash}
 }
 go(inside)
}
enter.onclick=()=>change(true)
exit.onclick=()=>change(false)
addEventListener('keydown',e=>{if(e.key==='Escape'&&target){e.preventDefault();change(false)}})
function historyChanged(){
 const next=location.hash==='#about'
 if(next!==target)go(next)
}
addEventListener('popstate',historyChanged)
addEventListener('hashchange',historyChanged)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)return
 if(traveling)ride()
 else if(at===1&&target)hold()
})
reduced.addEventListener('change',()=>{if(traveling)settle(target);else hold()})
let resizing=0
addEventListener('resize',()=>{
 cancelAnimationFrame(resizing)
 resizing=requestAnimationFrame(()=>{
  if(!view){if(at===1)still();return}
  view.size()
 })
})
if(location.hash==='#about'||study!==null)go(true,true)
else if(!navigator.connection?.saveData)requestAnimationFrame(load)
