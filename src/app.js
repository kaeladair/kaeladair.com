import {profileText} from './profile'
import {monitorCamera,displayView,glass} from './monitorCamera'
import {connect,settings} from './bridge'
import {clamp,smooth,frameFit,findFrame,entry,door} from './rail'
import {framing,openingPace,screenSize,travelPhase} from './rail'
import {travelRenderer,exposure} from './dolly'
const get=id=>document.getElementById(id)
const room=get('room'),enter=get('mark'),exit=get('exitRoom'),scene=get('scene')
const state=room.dataset
let bake=get('transport'),ticket=0,deadline=0,shownPhone
const track=get('dolly')
const overlap=2.18
const keys=JSON.parse(get('lights').textContent),route=JSON.parse(get('route').textContent)
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const narrow=()=>frameFit(innerWidth,innerHeight).phone
const options=__TEST__?new URLSearchParams(location.search):null
const study=__TEST__?options.get('at'):null
const measure=__TEST__&&options.has('metrics')
const report=__TEST__&&measure?document.createElement('output'):null
const startTime=__TEST__?performance.now():0
const saving=()=>navigator.connection?.saveData
const capable=!!window.WebGL2RenderingContext&&!!window.DecompressionStream
function setTravel(active){
 traveling=active
 if(active)document.body.classList.add('riding')
 else document.body.classList.remove('riding')
 window.dispatchEvent(new Event('journey'))
}
if(__TEST__&&measure){
 report.style.cssText='position:fixed;top:2px;left:8px;z-index:16;color:white;background:#1119;font:12px monospace;padding:4px'
 report.textContent='Preparing first view'
 document.body.append(report)
}
let pendingFlight=false,skyTrack
let view,traveller,loading,at=0,target=false,frame=0,last=0,elapsed=0,mark,rect,traveling=false,initialized=false,readyTime=''
const computer=get('computer'),profile=get('profile')
const desk=JSON.parse(get('monitor').textContent)
const mobile=settings().lite&&JSON.parse(get('geometry')?.dataset.mobile||'null')
let focusDesk=location.hash==='#computer',progress=0,started=null,readyLens=null,missing=false,waitDesk
const onComputer=(phone,ok,reason)=>{
 if(narrow()!==phone)return
 readyLens=ok?phone:null;missing=!ok
 state.computer=ok?'ready':'fallback'
 if(!ok&&__TEST__)console.warn('Monitor',reason)
 if(focusDesk&&target&&at===1&&!traveling&&(progress!==1||state.shot==='paper'))inspect()
 else if(!traveling&&target&&at===1)controls()
}
function locate(){
 const lens=monitorCamera(0,narrow(),innerWidth/innerHeight)
 const rel=glass.map((v,i)=>v-lens.eye[i])
 const project=axis=>rel.reduce((d,x,i)=>d+x*axis[i],0)
 const scale=innerWidth/(lens.film*project(lens.forward))
 const x=innerWidth/2+scale*project(lens.right)
 const y=(1+lens.sy)*innerHeight/2-scale*project(lens.up)
 computer.style.cssText='left:'+x+'px;top:'+y+'px;width:'+(.455*scale)+'px;height:'+(.424*scale)+'px;--glass:'+(.256*scale)+'px'
}
function controls(){
 const label=focusDesk?'Back':'Home'
 exit.textContent=label;exit.setAttribute('aria-label',label)
 const waiting=focusDesk&&computer.getAttribute('aria-busy')==='true'
 computer.hidden=!target||traveling||!!progress||focusDesk&&!waiting
 computer.setAttribute('aria-expanded',String(focusDesk))
 if(!computer.hidden)locate()
 if(!focusDesk)profile.textContent=''
}
function here(){
 return [elapsed,0,progress?{monitor:smooth(progress),profileSeconds:reduced.matches?-1:Math.max(0,elapsed-(started??elapsed))}:null]
}
// Commit the fallback as a whole. A pending, rejected or obsolete
// photograph must never hide a good animation or leave an orphan screen.
async function paper(){
 if(!target||!focusDesk)return
 const id=++ticket,phone=narrow()
 const current=()=>id===ticket&&target&&focusDesk&&phone===narrow()
 for(const url of new Set([mobile?.[4+Number(phone)],desk[+phone][7]])){
  if(!url)continue
  const next=new Image()
  next.alt='';next.id='transport'
  try{
   const src=url.startsWith('./')?url:'data:image/webp;base64,'+url
   let expiry
   const timeout=new Promise((_,reject)=>{expiry=setTimeout(reject,4500)})
   try{
    let decoded
    if(next.decode){next.src=src;decoded=next.decode()}
    else decoded=new Promise((ok,fail)=>{next.onload=ok;next.onerror=fail;next.src=src})
    await Promise.race([decoded,timeout])
   }finally{clearTimeout(expiry)}
   if(!next.naturalWidth)throw Error()
  }catch{if(!current())return;continue}
  if(!current())return
  bake.replaceWith(next);bake=next
  display(phone)
  return
 }
 // Even loss of both images leaves the last complete room on screen.
 if(current()){
  computer.removeAttribute('aria-busy')
  if(state.shot==='paper')return
  profile.removeAttribute('style')
  computer.hidden=true;state.focus='transcript'
  profile.textContent=profileText
 }
}
function display(phone){
 shownPhone=phone
 clearTimeout(waitDesk);cancelAnimationFrame(frame)
 computer.removeAttribute('aria-busy')
 const f=displayView(1,phone,innerWidth/innerHeight)
 const source=monitorCamera(1,phone,phone?.57:1.8,true)
 const pad=phone?1.48:1.42,y=innerHeight*.4695
 const w=Math.max(innerWidth,innerWidth*source.film*pad*f.fx/2,innerHeight*.5305*source.ratio/(.5+.0305/pad))
 const h=w/source.ratio
 const size=w*.275/(.48*source.film*pad)
 bake.style.cssText='width:'+w+'px;height:'+h+'px;left:50%;top:'+(y+.0305*h/(phone?1.48:1.42))+'px'
 profile.style.cssText='left:50%;top:'+y+'px;width:'+size+'px;height:'+(size*.75)+'px;font-size:'+size*.061+'px;padding:'+size*.074+'px'
 state.focus='screen'
 profile.textContent=profileText;shot('paper')
 progress=1;started=elapsed-1
 controls()
}
function inspect(){
 const intent=++ticket
 clearTimeout(waitDesk)
 if(!target||traveling||at!==1)return
 controls()
 if(!focusDesk){
  deadline=0
  if(state.focus==='transcript')state.focus='room'
  bake.removeAttribute('style');profile.removeAttribute('style')
  computer.removeAttribute('aria-busy')
  if(state.shot==='paper'){progress=0;started=null;settle(true,false);return}
 }
 if(reduced.matches||missing||!capable||(__TEST__&&options.has('cold'))){
  if(focusDesk)paper()
  else{progress=0;started=null;settle(true,false)}
  return
 }
 const waiting=!view||readyLens!==narrow()
 const leading=mobile&&traveller&&state.shot==='dolly'
 if(waiting){
  if(!focusDesk&&!leading){progress=0;started=null;state.focus='room';settle(true,false);return}
  // Keep animating the room for a slow download. The click is latched
  // and the actual move starts as soon as its first frame is ready.
  if(!leading&&!progress){
   computer.hidden=false
   computer.setAttribute('aria-busy','true')
  }
  if(focusDesk){
   view?.warm()
   deadline||=performance.now()+8500
   waitDesk=setTimeout(paper,Math.max(0,deadline-performance.now()))
  }
  if(!leading)return
 }else deadline=0
 computer.removeAttribute('aria-busy');computer.hidden=true
 cancelAnimationFrame(frame)
 if(state.shot==='paper'){
  // Do not remove the fallback until the matching lens has actually drawn
  // the profile. A worker submission may trail the click by several frames.
  const active=view,phone=narrow()
  active.draw(...here(),()=>{
   if(ticket!==intent||active!==view||phone!==narrow()||readyLens!==phone||state.shot!=='paper')return
   bake.removeAttribute('style');profile.removeAttribute('style')
   shot('court');state.focus='screen'
   hold()
  })
  return
 }
 if(!leading)shot('court')
 if(document.hasFocus())exit.focus({preventScroll:true,focusVisible:false})
 const into=focusDesk
 // Do not race ahead of a backlogged GPU in an embedded WebView.
 let prev=performance.now(),painted=progress
 let pace=leading&&into?clamp(1-progress/.135)**2:1
 const tick=now=>{
  if(document.hidden||into!==focusDesk||traveling)return
  if(Math.abs(progress-painted)>.052||leading&&state.shot==='dolly'&&progress!==painted){frame=requestAnimationFrame(tick);return}
  const dt=Math.max(0,Math.min(55,now-prev))
  prev=now
  elapsed+=dt*.001
  // Start the real desk move on the travel mesh, using its resident
  // courtyard exposure. Blend speed back in after the renderer catches up.
  pace=waiting&&into?clamp(1-progress/.135)**2:Math.min(1,pace+dt/220)
  progress=clamp(progress+dt*pace*(into?1/1360:-1/1120))
  if(started===null&&progress>=.66)started=elapsed
  if(!progress)started=null
  const sent=progress
  if(waiting){
   traveller.draw({monitor:smooth(progress),d:0,zoom:80,mark,rect,time:elapsed})
   painted=sent
   if(!progress&&!into){state.focus='room';settle(true,false,true);return}
  }else view.draw(...here(),()=>{
   painted=sent
   if(leading&&state.shot==='dolly'&&ticket===intent&&!traveling)shot('court')
  })
  if(progress!==+into){frame=requestAnimationFrame(tick);return}
  state.focus=into?'screen':'room'
  if(into)profile.textContent=profileText
  controls()
  if(!into&&!state.illumination&&traveller)view.sample(elapsed)
  if(!into&&document.hasFocus())computer.focus({preventScroll:true,focusVisible:false})
  hold()
 }
 if(__TEST__&&options.has('pose')&&focusDesk){
  const u=clamp(Number(options.get('pose')))
  view.draw(elapsed,0,{monitor:u,profileSeconds:-1})
  state.focus='paused'
  return
 }
 state.focus='moving'
 frame=requestAnimationFrame(tick)
}
function still(){
 bake.removeAttribute('style')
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
// Keep the registered travel frame on screen until the matching WebGL
// frame has actually cleared its GPU fence. A slow resize may supersede a
// queued draw, so a normal idle draw can complete the same handoff.
function showRoom(){
 const active=view
 if(state.shot!=='dolly'){active.draw(...here());return}
 active.draw(...here(),()=>{
  if(active===view&&target&&at===1&&!traveling&&state.shot==='dolly')shot('court')
 })
}
function hold(){
 cancelAnimationFrame(frame)
 last=performance.now()
 if(document.hidden||!view||at!==1||!target||reduced.matches||traveling)return
 const run=now=>{
  if(document.hidden||traveling||!target||!view)return
  if(!last||now-last>=31){
   elapsed+=last?Math.min(.08,.001*(now-last)):0;last=now
   showRoom()
  }
  frame=requestAnimationFrame(run)
 }
 frame=requestAnimationFrame(run)
}
function shot(mode){
 if(state.shot!==mode){
  state.shot=mode
  if(mode==='court'&&!traveling)traveller?.trim?.()
  if(mode!=='detail'&&!traveling&&deferredResize)requestResize()
 }
}
function expose(){
 if(focusDesk&&state.shot==='paper'||state.shot==='dolly'&&(focusDesk||progress))return
 const settleDetail=traveller&&state.shot==='dolly'&&!reduced.matches
 if(settleDetail&&!progress&&matched===undefined)elapsed=0
 if(settleDetail&&matched!==undefined&&matched===traveller.referenceTime()&&!progress){
  // Start the simulation on the same instant used by the moving projector.
  elapsed=matched
  matched=undefined
  showRoom()
  return
 }
 matched=undefined
 view.draw(...here())
 shot(settleDetail?'detail':'court')
}
room.addEventListener('transitionend',e=>{
 if(e.target.id==='court'&&state.shot==='detail')shot('court')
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
 t=travelPhase(t)
 const {zoom,city,d}=findFrame(t,narrow())
 const drift=framing(mark,innerWidth,innerHeight,t)
 const camera=traveller||(d>=2260&&skyTrack)
 const covered=camera?zoom>=overlap:!city&&view&&!view.config.restOnly
 if(!covered){
  if(!pendingFlight&&!city&&(!view||view.config.restOnly)){settle(target);return}
  skyline(zoom,drift)
  room.style.visibility='hidden'
  return
 }
 // The live skyline and the reprojected first streets are registered
 // at the same zoom, down to the half-pixel centre of the selected lamp.
 const crossing=camera&&zoom<entry
 if(crossing)skyline(zoom,drift)
 room.style.opacity=crossing?String(smooth((zoom-overlap)/(entry-overlap))):''
 const pose={zoom,d,rect,mark,drift,time:elapsed}
 if(camera){
  const epoch=camera.referenceTime?.()
  // Both full-film arrival exposures record t=0, including the water.
  if(camera.referenceTime)pose.time=(epoch??0)+(1-t)*phase
  if(t===1)matched=epoch
  camera.draw(pose)
  shot('dolly')
 }else{
  pose.motion=(.005+.012*smooth((d-.8)/16))*Math.pow(Math.sin(Math.PI*t),1.32)*smooth((door-d)/520)*smooth(d/.68)
  view.draw(elapsed,d,t===1?null:pose)
  shot('court')
 }
 room.style.visibility='visible'
 if(!crossing&&scene.style.visibility!=='hidden'){
  scene.style.visibility='hidden'
  scene.style.transform=''
 }
}
function settle(inside,focus=true,painted=false){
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
   if(!saving()||focusDesk)view.warm()
   expose()
  }else if(!focusDesk||state.shot!=='paper'){
   if(traveller){if(!painted&&(!progress||state.shot!=='dolly')){center();paint(1)}}
   else{shot('still');still()}
  }
  controls()
  if(focusDesk||progress)inspect()
  else hold()
 }
 if(deferredResize)requestResize()
 if(pendingDetail||pendingLight||(!focusDesk&&view&&traveller&&!state.illumination))requestAnimationFrame(flushPending)
 if(focus&&document.hasFocus())(inside?exit:enter).focus({preventScroll:true,focusVisible:false})
}
// Anchor both directions at the captured courtyard time. Keep the same
// phase when a visitor reverses the move in the middle of the rail.
let phase=-2.02,matched
function ride(){
 cancelAnimationFrame(frame)
 const destination=target
 if(reduced.matches||at===+target||(!traveller&&!pendingFlight&&(!view||view.config.restOnly))){settle(target);return}
 setTravel(true)
 center()
 scene.style.willChange='transform'
 computer.hidden=enter.hidden=exit.hidden=true
 room.hidden=false
 window.inRoom=true
 const duration=destination?2020:1640
 if(at===0||at===1)phase=(destination?-1:1)*duration*.001
 matched=undefined
 let prev=performance.now()
 const started=prev,deltas=[]
 // Keep touch displays within the GPU budget even on ProMotion screens.
 const rate=settings().lite?1000/60:0
 let next=prev,pace=1
 const step=now=>{
  if(rate&&now+4<next){frame=requestAnimationFrame(step);return}
  if(rate)next=Math.max(now-4,next)+rate
  const gap=Math.max(0,now-prev)
  if(__TEST__&&measure&&gap)deltas.push(gap)
  prev=now
  // Skip elapsed wall time on an interruption, never fast-forward the shot.
  const dt=Math.min(55,gap)
  elapsed+=dt*.001
  // Preserve the normal edit. Only a missing travel set stretches the
  // opening optical move. Never skip streets to catch up with a download.
  pace=openingPace(at,dt,pace,destination&&pendingFlight&&!traveller,skyTrack)
  at=clamp(at+(destination?1:-1)*dt*pace/duration)
  // Resume independent grass, aircraft and light canvases once the
  // moving WebGL streets have left the frame. Their pose is continuous.
  if(!destination&&travelPhase(at)<.188&&window.inRoom){window.inRoom=false;window.dispatchEvent(new Event('journey'))}
  paint(at)
  if(!traveling)return
  if(at!==+target)frame=requestAnimationFrame(step)
  else{
   settle(destination,true,true)
   if(__TEST__&&measure){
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
 missing=true;readyLens=null
 loading=null
 const previous=get('court')
 previous.replaceWith(previous.cloneNode(false))
 state.renderer=traveller?'dolly':'still'
 if(!traveling&&target)settle(true,false)
}
let pendingDetail,pendingLight,pendingSeconds
function flushPending(){
 if(traveling||!traveller)return
 if(pendingDetail&&traveller.isPhone()===pendingDetail.phone){
  prepareDetail(pendingDetail)
  requestAnimationFrame(flushPending)
 }else if(pendingLight){
  const light=pendingLight;pendingLight=null
  useLight(light,pendingSeconds)
 }else if(!focusDesk&&view&&!state.illumination)view.sample(elapsed)
}
function prepareDetail(mesh){
 pendingDetail=mesh
 if(!traveller||traveller.isPhone()!==mesh.phone)return
 // Geometry is transferred by the same worker as the stationary scene.
 // Never allocate another graphics pipeline in the middle of the approach.
 if(traveling&&(!target||travelPhase(at)>.29))return
 pendingDetail=null
 try{
  traveller.detail(mesh)
  state.detail=mesh.phone?'portrait':'landscape'
  // Commit the first projector pair away from the visible approach.
  if(!traveling)requestAnimationFrame(()=>{if(!traveling)traveller?.prime(target)})
  if(__TEST__&&study!==null&&at<1){center();paint(at)}
 }catch(e){
  if(__TEST__)console.warn('Detailed lighting',String(e).slice(0,560))
 }
}
function useLight(img,seconds=0){
 pendingLight?.close?.()
 pendingLight=null
 // A fresh frame may replace its predecessor before the first Home draw.
 // Once movement starts, hold any late result for the next journey.
 const launch=!target&&at===1&&seconds===requestedTime
 if(traveling&&!launch&&(!target||travelPhase(at)>.294)){
  pendingLight=img;pendingSeconds=seconds
  return
 }
 try{
  if(!traveller)return
  if(traveller.project(img,seconds)){
   state.illumination='live'
   if(__TEST__&&study!==null&&at<1){center();paint(at)}
  }
 }finally{img.close?.()}
}
let revision=0
async function lightDetail(){
 const active=++revision,phone=narrow()
 if(!traveller||saving()||(__TEST__&&options.has('cold')))return
 // Keep the phone's complete, resident travel sheet. Uploading 17 more
 // copies of those views competes with the desk for memory and bandwidth.
 if(settings().lite){state.lighting='atlas';return}
 const queue=[1,2,3,5,4,6,7,8,9,10,11,12,17,16,15,14,13]
 const current=()=>active===revision&&traveller&&phone===narrow()
 const work=async()=>{
  while(queue.length&&current()){
   const i=queue.shift()
   let img
   try{img=await exposure(keys[+phone][i])}catch{continue}
   try{
    if(!current())return
    // Let the camera finish before uploading a late desktop texture.
    await new Promise(requestAnimationFrame)
    if(traveling&&(!target||travelPhase(at)>.29))await new Promise(resolve=>{
     const resume=()=>{if(!traveling){removeEventListener('journey',resume);resolve()}}
     addEventListener('journey',resume)
    })
    if(!current())return
    traveller.improve(i,img,phone)
    if(__TEST__&&study!==null&&at<1){center();paint(at)}
   }finally{img.close?.()}
  }
 }
 await Promise.all([work(),work(),work()])
 if(current())state.lighting='full'
}
function load(){
 if(!capable||reduced.matches||(__TEST__&&options.has('cold')))return
 if(!loading)loading=(async()=>{
  const start=__TEST__?performance.now():0
  view=await connect({keys,desk,mobile,onComputer,masks:route.map(entry=>entry[3]),onDetail:prepareDetail,onLight:useLight,onResize:()=>{if(!traveling&&target&&state.shot!=='paper')controls()},onLost:unavailable,restOnly:!!traveller||pendingFlight||settings().lite})
  if(view.config.width!==innerWidth||view.config.height!==innerHeight)view.size(here())
  if(target&&(!saving()||focusDesk)){
   if(traveling)view.preload()
   else view.warm()
  }
  state.thread=view.thread
  state.renderer='webgl'
  if(__TEST__&&measure&&!traveling&&at===0)report.textContent=readyTime+' · '+view.thread+' '+Math.round(performance.now()-start)+' ms'
  if(!traveling&&target&&at===1){expose();if(focusDesk||progress)inspect();else hold()}
  else if(__TEST__&&study!==null&&!traveller){center();paint(at)}
 })().catch(unavailable)
 return loading
}
// Use pointer intent to refresh water, steam and plant positions before
// Home. History and keyboard activation can request the worker in parallel.
// This never waits for a sample and never changes the pace of the move.
let requestedTime,lastPreview=-Infinity
function previewHome(){
 if(!target||at!==1||traveling||!view||!traveller||progress||focusDesk||
    reduced.matches||state.shot!=='court')return
 const now=performance.now()
 if(now-lastPreview<180)return
 lastPreview=now
 requestedTime=elapsed
 view.sample(requestedTime)
}
exit.addEventListener('pointerdown',previewHome,{passive:true})
function go(entering,immediate=false){
 if(!entering&&view?.thread==='worker')previewHome()
 target=entering
 enter.setAttribute('aria-expanded',String(entering))
 room.setAttribute('aria-hidden',String(!entering))
 document.querySelector('main').inert=entering
 enter.inert=entering
 exit.inert=!entering
 if(entering||at>0)document.body.classList.add('entered')
 if(immediate)settle(entering,false)
 else ride()
 if(entering&&initialized){
  if(traveling&&!saving())view?.preload()
  load()
 }
}
function navigate(hash,replace=false){
 if(location.hash!==hash){
  try{history[replace?'replaceState':'pushState']({fromDesk:hash==='#computer'},'',location.pathname+location.search+hash)}catch{location.hash=hash}
 }
 historyChanged()
}
function back(){
 if(!focusDesk)navigate('')
 else if(history.state?.fromDesk)history.back()
 else navigate('#about',true)
}
computer.onclick=()=>navigate('#computer')
enter.onclick=()=>navigate('#about')
exit.onclick=back
addEventListener('keydown',e=>{if(e.key==='Escape'&&target){e.preventDefault();back()}})
function historyChanged(){
 const next=location.hash==='#about'||location.hash==='#computer'
 const before=focusDesk
 focusDesk=location.hash==='#computer'
 if(next!==target){
  if(!next){deadline=0;ticket++;clearTimeout(waitDesk);progress=0;started=null;profile.textContent='';computer.removeAttribute('aria-busy')}
  go(next)
 }else if(before!==focusDesk&&next)inspect()
}
addEventListener('popstate',historyChanged)
addEventListener('hashchange',historyChanged)
// Browsers can report a single restoration via both visibility and pageshow.
let suspended=document.hidden
function pauseView(){
 suspended=true
 cancelAnimationFrame(frame)
}
function resumeView(){
 if(!suspended||document.hidden)return
 suspended=false
 if(initialized)requestResize()
 if(traveling)ride()
 else if(at===1&&target)settle(true,false)
}
document.addEventListener('visibilitychange',()=>document.hidden?pauseView():resumeView())
addEventListener('pagehide',pauseView)
addEventListener('pageshow',event=>{if(event.persisted)resumeView()})
reduced.addEventListener('change',()=>{
 if(traveling)settle(target)
 else if(focusDesk||progress)inspect()
 else hold()
 if(!reduced.matches&&!traveller)prepare()
})
let resizing=0,settleSize=0,resizeToken=0,lens
let layout=settings(),deferredResize=false,refitted=false
async function resize(afterFade=false){
 if(!initialized||document.hidden||innerWidth<2||innerHeight<2)return
 const next=settings()
 deferredResize=false
 const change=lens!==undefined&&lens!==narrow()
 if(!change&&layout.width===next.width&&layout.height===next.height&&layout.dpr===next.dpr&&layout.lite===next.lite){
  if(refitted)traveller?.fit(next.width,next.height)
  refitted=false
  return
 }
 // fit() already follows the toolbar in CSS pixels. Avoid clearing the
 // visible travel canvas or reallocating GPU targets until the shot ends.
 const fading=target&&state.shot==='detail'&&!afterFade
 const awaitingFrame=target&&view&&state.shot==='dolly'
 if(!change&&traveller&&traveller.isPhone()===narrow()&&(traveling||fading||awaitingFrame)){
  deferredResize=true
  // Only the CSS fade can lack its completion event. The visible dolly
  // stays intact until the submitted room frame replaces it.
  if(!traveling&&fading)settleSize=setTimeout(()=>resize(true),400)
  return
 }
 const version=++resizeToken
 refitted=false
 layout=next
 lens=narrow()
 const [w,h]=screenSize(next)
 if(change||traveller&&(track.width!==w||track.height!==h)){
  pendingLight?.close?.();pendingLight=null
  delete state.illumination
 }
 if(change){
  revision++
  delete state.detail
  delete state.computer
  delete state.lighting
  readyLens=null
 }
 // Size the visible lens and controls first. A separate travel atlas can
 // arrive later, and a second browser-toolbar resize can supersede it.
 if(view)view.size(here())
 if(target&&at===1&&!traveling){
  if(!focusDesk)controls()
  else if(state.shot==='paper'){
   display(shownPhone)
   if(shownPhone!==lens)paper()
  }
  else if(readyLens!==narrow()){
   cancelAnimationFrame(frame)
   readyLens=null
   delete state.computer
   if(progress||missing||reduced.matches||!capable)paper()
   else if(change)inspect()
  }
 }
 if(traveller){
  const swap=traveller.isPhone()!==lens
  try{await traveller.size(next)}
  catch{if(version===resizeToken){traveller=null;if(traveling)settle(target,false)}}
  if(version!==resizeToken)return
  if(target&&at===1&&!traveling&&state.shot==='court')traveller?.trim?.()
  if(swap&&traveller){
   lightDetail()
   if(pendingDetail)prepareDetail(pendingDetail)
   if(!focusDesk&&!traveling)view?.sample(elapsed)
  }
 }
 if(traveling){center();if(traveller)paint(at);return}
 if(__TEST__&&study!==null&&at<1){center();paint(at)}
 else if(at===1&&!view)settle(true,false)
}
function requestResize(){
 cancelAnimationFrame(resizing)
 clearTimeout(settleSize)
 resizing=requestAnimationFrame(()=>{
  const wideChange=traveller&&traveller.isPhone()!==narrow()
  if(traveling&&!wideChange){
   refitted=true
   traveller?.fit(innerWidth,innerHeight)
   center()
  }
  settleSize=setTimeout(resize,wideChange?75:130)
 })
}
addEventListener('resize',requestResize)
async function prepare(){
 lens=narrow()
 if(location.hash==='#about'||focusDesk)go(true,true)
 // Never hold up the artwork indefinitely for an optional camera asset.
 pendingFlight=capable&&!reduced.matches&&!(__TEST__&&options.has('full'))
 // Start the small mobile renderer as soon as the artwork has priority.
 // This overlaps shader delivery with the end of the skyline download.
 if(mobile&&pendingFlight&&!saving())get('city').decode?.().then(load,()=>{})
 const safety=setTimeout(()=>{
  initialized=true
  present('controls')
  if(target||mobile&&!saving())load()
 },900)
 try{
  if(pendingFlight){
   traveller=await travelRenderer(track,route,get('city'),settings(),camera=>{skyTrack=camera})
   const initial=settings()
   if(traveller.config.width!==initial.width||traveller.config.height!==initial.height||traveller.config.dpr!==initial.dpr)await traveller.size(initial)
   if(!initialized){layout=initial;lens=traveller.isPhone()}
   center()
   // Prime both shaders on the unshown canvas, including depth on the near keys.
   if(!traveling){
    traveller.draw({d:310,zoom:18,rect,mark,drift:{x:0,y:0}})
    traveller.draw({d:1480,zoom:6,rect,mark,drift:{x:0,y:0}})
   }
   state.motion='depth'
  }
 }catch(error){
  if(__TEST__)console.warn('Travel context',String(error).slice(0,480))
  traveller=null
 }
 pendingFlight=false;skyTrack=null
 if(view&&traveller&&!focusDesk&&!state.illumination&&!traveling)view.sample(elapsed)
 if(__TEST__)readyTime=Math.round(performance.now()-startTime)+' ms'
 if(__TEST__&&measure)report.textContent=readyTime+' · '+(traveller?'depth':'direct')
 initialized=true
 if(state.shot!=='paper'&&target&&at===1&&!view&&!traveling&&traveller){center();paint(1)}
 clearTimeout(safety)
 present('controls')
 if(__TEST__&&study!==null){
  go(true,true)
  cancelAnimationFrame(frame);center();at=clamp(Number(study))
  exit.hidden=true
  if(traveller)paint(at)
 }
 if(pendingDetail)prepareDetail(pendingDetail)
 if(traveller&&!(__TEST__&&options.has('cold')))requestAnimationFrame(lightDetail)
 if((__TEST__&&options.has('cold'))){state.renderer=traveller?'dolly':'still';return}
 if(capable&&!reduced.matches&&(target||!saving()))requestAnimationFrame(load)
 else state.renderer='still'
}
track.addEventListener('webglcontextlost',event=>{
 event.preventDefault();traveller=null
 if(traveling||target)settle(target,false)
})
track.addEventListener('webglcontextrestored',()=>{if(!traveling)prepare()})
prepare().catch(error=>{present('controls');unavailable(error)})
