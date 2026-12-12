import {connect,settings} from './bridge'
import {clamp,smooth,frameFit,findFrame,entry,door} from './rail'
import {framing} from './rail'
import {travelRenderer} from './dolly'
const get=id=>document.getElementById(id)
const room=get('room'),enter=get('mark'),exit=get('exitRoom'),scene=get('scene'),bake=get('transport')
const track=get('dolly')
const overlap=2.18
const keys=JSON.parse(get('lights').textContent),route=JSON.parse(get('route').textContent)
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const narrow=()=>frameFit(innerWidth,innerHeight).phone
const options=__TEST__?new URLSearchParams(location.search):null
const study=options?.get('at')??null
const measure=__TEST__&&options.has('metrics')
const report=measure?document.createElement('output'):null
const startTime=performance.now()
const capable=!!window.WebGL2RenderingContext&&!!window.DecompressionStream
function setTravel(active){
 traveling=active
 if(active)document.body.classList.add('riding')
 else document.body.classList.remove('riding')
 window.dispatchEvent(new Event('journey'))
}
if(measure){
 report.style.cssText='position:fixed;top:2px;left:8px;z-index:16;color:white;background:#1119;font:12px monospace;padding:4px'
 report.textContent='Preparing first view'
 document.body.append(report)
}
let pendingFlight=false
let view,traveller,loading,at=0,target=false,frame=0,last=0,elapsed=0,mark,rect,traveling=false,initialized=false,readyTime=''
function still(){
 const data=route[+narrow()][2]
 const url=data.startsWith('./')?data:'data:image/webp;base64,'+data
 if(bake.getAttribute('src')!==url)bake.src=url
}
function center(){
 const previous=scene.style.transform
 scene.style.transform=''
 const box=get('distance').getBoundingClientRect()
 rect={left:box.left,top:box.top,width:box.width,height:box.height}
 mark={x:rect.left+rect.width*975.5/2172,y:rect.top+rect.height*350.5/724}
 scene.style.transform=previous
 scene.style.transformOrigin=mark.x+'px '+mark.y+'px'
}
function hold(){
 cancelAnimationFrame(frame)
 last=performance.now()
 if(document.hidden||!view||at!==1||!target||reduced.matches)return
 const run=now=>{
  if(document.hidden||traveling||!target||!view)return
  if(!last||now-last>=31){
   elapsed+=last?Math.min(.08,.001*(now-last)):0;last=now
   view.draw(elapsed)
  }
  frame=requestAnimationFrame(run)
 }
 frame=requestAnimationFrame(run)
}
function shot(mode){
 if(room.dataset.shot!==mode)room.dataset.shot=mode
}
function expose(){
 const settleDetail=traveller&&room.dataset.shot==='dolly'&&!reduced.matches
 view.draw(elapsed)
 shot(settleDetail?'detail':'court')
}
room.addEventListener('transitionend',e=>{
 if(e.target.id==='court'&&room.dataset.shot==='detail')shot('court')
})
function skyline(zoom,drift){
 const x=(innerWidth*.5-mark.x)+drift.x*innerWidth,y=(innerHeight*.5-mark.y)-drift.y*innerHeight
 scene.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+zoom+')'
 scene.style.visibility='visible'
}
function paint(t){
 try{renderPose(t)}catch(error){
  if(__TEST__)console.warn('Camera',String(error).slice(0,240))
  traveller=null
  settle(target,false)
 }
}
function renderPose(t){
 const {zoom,city,d}=findFrame(t,narrow())
 const drift=framing(mark,innerWidth,innerHeight,t)
 const covered=traveller?zoom>=overlap:!city&&view&&!view.config.restOnly
 if(!covered){
  if(!traveller&&!city&&(!view||view.config.restOnly)&&(!pendingFlight||zoom>=15)){settle(target);return}
  skyline(zoom,drift)
  room.style.visibility='hidden'
  return
 }
 // The live skyline and the reprojected first streets are registered
 // at the same zoom, down to the half-pixel centre of the selected lamp.
 const crossing=traveller&&zoom<entry
 if(crossing)skyline(zoom,drift)
 room.style.opacity=crossing?String(smooth((zoom-overlap)/(entry-overlap))):''
 const motion=(.005+.012*smooth((d-.8)/16))*Math.pow(Math.sin(Math.PI*t),1.32)*smooth((door-d)/520)*smooth(d/.68)
 const pose={motion,zoom,d,rect,mark,drift,time:elapsed}
 if(traveller){
  traveller.draw(pose)
  shot('dolly')
 }else{
  view.draw(elapsed,d,t===1?null:pose)
  shot('court')
 }
 room.style.visibility='visible'
 if(!crossing&&scene.style.visibility!=='hidden'){
  scene.style.visibility='hidden'
  scene.style.transform=''
 }
}
function settle(inside,focus=true){
 cancelAnimationFrame(frame)
 at=+inside;target=inside
 scene.style.transform=''
 scene.style.willChange=''
 scene.style.visibility=inside?'hidden':'visible'
 room.style.opacity=''
 room.hidden=!inside
 window.inRoom=inside
 setTravel(false)
 room.style.visibility=inside?'visible':'hidden'
 enter.hidden=inside
 exit.hidden=!inside
 document.body.classList.toggle('entered',inside)
 document.body.classList.remove('riding')
 if(inside){
  if(view){
   expose()
  }else if(traveller){center();paint(1)}
  else{shot('still');still()}
  hold()
 }else if(view&&traveller)view.sample(elapsed)
 if(pendingDetail&&traveller)requestAnimationFrame(()=>{if(pendingDetail)prepareDetail(pendingDetail)})
 if(focus&&document.hasFocus())(inside?exit:enter).focus({preventScroll:true,focusVisible:false})
}
function ride(){
 cancelAnimationFrame(frame)
 const destination=target
 if(reduced.matches||at===+target||(!traveller&&!pendingFlight&&(!view||view.config.restOnly))){settle(target);return}
 setTravel(true)
 center()
 scene.style.willChange='transform'
 enter.hidden=exit.hidden=true
 room.hidden=false
 window.inRoom=true
 const duration=destination?2020:1640
 if(destination&&at<.25)view?.sample(elapsed+(1-at)*duration/1000)
 let prev=performance.now()
 const started=prev,deltas=[]
 // Keep touch displays within the GPU budget even on ProMotion screens.
 const rate=settings().lite?1000/60:0
 let next=prev
 const step=now=>{
  if(rate&&now+1.2<next){frame=requestAnimationFrame(step);return}
  if(rate)next=Math.max(now,next-1)+rate
  const gap=Math.max(0,now-prev)
  if(measure&&gap)deltas.push(gap)
  prev=now
  // Skip elapsed wall time on an interruption, never fast-forward the shot.
  const dt=Math.min(40,gap)
  elapsed+=dt*.001
  at=clamp(at+(destination?1:-1)*dt/duration)
  if(!destination&&at<.285)window.inRoom=false
  paint(at)
  if(!traveling)return
  if(at!==+target)frame=requestAnimationFrame(step)
  else{
   settle(destination)
   if(measure){
    deltas.sort((a,b)=>a-b)
    report.textContent=readyTime+' · '+Math.round(prev-started)+' ms · '+deltas.length+' frames · p95 '+Math.round(deltas[Math.floor(deltas.length*.95)])+' · max '+Math.round(deltas.at(-1))
   }
  }
 }
 if(at===0)room.style.visibility='hidden'
 if(traveling)frame=requestAnimationFrame(step)
}
function unavailable(error){
 if(__TEST__)console.warn('Static courtyard',String(error).slice(0,360))
 view=null
 loading=null
 const previous=get('court')
 previous.replaceWith(previous.cloneNode(false))
 room.dataset.renderer=traveller?'dolly':'still'
 if(!traveling&&target)settle(true,false)
}
let pendingDetail
function prepareDetail(mesh){
 pendingDetail=mesh
 if(!traveller)return
 // Geometry is transferred by the same worker as the stationary scene.
 // Never allocate another graphics pipeline in the middle of the approach.
 if(traveling&&(!target||at>.625))return
 pendingDetail=null
 try{
  traveller.detail(mesh)
  room.dataset.detail=mesh.phone?'portrait':'landscape'
  if(study!==null&&at<1){center();paint(at)}
 }catch(e){
  if(__TEST__)console.warn('Detailed lighting',String(e).slice(0,560))
 }
}
function useLight(img){
 try{
  if(!traveller||(traveling&&target&&at>.84))return
  if(traveller.project(img)){
   room.dataset.illumination='live'
   if(study!==null&&at<1){center();paint(at)}
  }
 }finally{img.close?.()}
}
let revision=0
async function lightDetail(){
 const active=++revision,phone=narrow()
 if(!traveller||navigator.connection?.saveData||options?.has('cold'))return
 const queue=[0,1,2,3,5,4,6,7,8,9,10,11,12]
 const work=async()=>{
  while(queue.length&&active===revision&&traveller&&narrow()===phone){
   const i=queue.shift(),path=keys[+phone][i],img=new Image()
   img.decoding='async';img.fetchPriority=i===0?'high':'low'
   img.src=path.startsWith('./')?path:'data:image/webp;base64,'+path
   try{await img.decode()}catch{continue}
   if(active!==revision||!traveller||narrow()!==phone)return
   // Do not change a projector that is already in shot.
   if(traveling&&(!target||at>(i<2?.87:i<=4?.814:i<=6?.739:.60))){
    await new Promise(resolve=>{
     const resume=()=>{if(!traveling){removeEventListener('journey',resume);resolve()}}
     addEventListener('journey',resume)
    })
   }
   if(!traveller||active!==revision)return
   traveller.improve(i,img,phone)
   if(study!==null&&at<1){center();paint(at)}
   await new Promise(requestAnimationFrame)
  }
 }
 await Promise.all([work(),work(),work()])
 if(active===revision)room.dataset.lighting='full'
}
function load(){
 if(!capable||reduced.matches||options?.has('cold'))return
 if(!loading)loading=(async()=>{
  const start=performance.now()
  view=await connect({keys,masks:route.map(entry=>entry[3]),onDetail:prepareDetail,onLight:useLight,onResize:()=>{if(!traveling&&target)view?.draw(elapsed)},onLost:unavailable,restOnly:!!traveller||pendingFlight||settings().lite})
  if(view.config.width!==innerWidth||view.config.height!==innerHeight)view.size()
  room.dataset.thread=view.thread
  room.dataset.renderer='webgl'
  if(measure&&!traveling&&at===0)report.textContent=readyTime+' · '+view.thread+' '+Math.round(performance.now()-start)+' ms'
  if(!traveling&&target&&at===1){expose();hold()}
  else if(study!==null&&!traveller){center();paint(at)}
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
 if(entering&&initialized)load()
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
 if(document.hidden){cancelAnimationFrame(frame);return}
 if(traveling)ride()
 else if(at===1&&target)settle(true,false)
})
addEventListener('pageshow',event=>{
 if(event.persisted&&!document.hidden){
  if(traveling)ride()
  else if(target)settle(true,false)
 }
})
reduced.addEventListener('change',()=>{
 if(traveling)settle(target)
 else hold()
 if(!reduced.matches&&!traveller)prepare()
})
let resizing=0,settleSize=0
async function resize(){
 if(!initialized)return
 if(traveller){
  try{await traveller.size(settings())}
  catch{traveller=null;if(traveling)settle(target,false)}
 }
 if(traveling){center();return}
 if(study!==null&&at<1){center();paint(at)}
 else if(at===1&&!view)settle(true,false)
 if(view)view.size()
}
addEventListener('resize',()=>{
 cancelAnimationFrame(resizing)
 clearTimeout(settleSize)
 resizing=requestAnimationFrame(()=>{
  const wideChange=traveller&&traveller.isPhone()!==narrow()
  if(traveling&&!wideChange){
   traveller?.fit(innerWidth,innerHeight)
   center()
  }
  if(wideChange){resize();lightDetail()}
  else settleSize=setTimeout(resize,130)
 })
})
async function prepare(){
 if(location.hash==='#about')go(true,true)
 // Never hold up the artwork indefinitely for an optional camera asset.
 pendingFlight=capable&&!reduced.matches&&!options?.has('full')
 const safety=setTimeout(()=>{
  initialized=true
  present('controls')
  if(target)load()
 },900)
 try{
  if(pendingFlight){
   traveller=await travelRenderer(track,route,get('city'),settings())
   if(traveller.config.width!==innerWidth||traveller.config.height!==innerHeight)await traveller.size(settings())
   center()
   // Prime both shaders on the unshown canvas, including depth on the near keys.
   if(!traveling){
    traveller.draw({d:17,zoom:100,motion:.02,rect,mark,drift:{x:0,y:0}})
    traveller.draw({d:1480,zoom:6,motion:0,rect,mark,drift:{x:0,y:0}})
   }
   room.dataset.motion='depth'
  }
 }catch(error){
  if(__TEST__)console.warn('Travel context',String(error).slice(0,480))
  traveller=null
 }
 pendingFlight=false
 readyTime=Math.round(performance.now()-startTime)+' ms'
 if(measure)report.textContent=readyTime+' · '+(traveller?'depth':'direct')
 initialized=true
 if(target&&at===1&&!view&&!traveling&&traveller){center();paint(1)}
 clearTimeout(safety)
 present('controls')
 if(study!==null){
  go(true,true)
  cancelAnimationFrame(frame);center();at=clamp(Number(study))
  exit.hidden=true
  if(traveller)paint(at)
 }
 if(pendingDetail)prepareDetail(pendingDetail)
 if(traveller&&!options?.has('cold'))requestAnimationFrame(lightDetail)
 if(options?.has('cold')){room.dataset.renderer=traveller?'dolly':'still';return}
 if(capable&&!reduced.matches&&(target||!navigator.connection?.saveData))requestAnimationFrame(load)
 else room.dataset.renderer='still'
}
track.addEventListener('webglcontextlost',event=>{
 event.preventDefault();traveller=null
 if(traveling||target)settle(target,false)
})
track.addEventListener('webglcontextrestored',()=>{if(!traveling)prepare()})
prepare().catch(error=>{present('controls');unavailable(error)})
