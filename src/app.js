import {profileText} from './profile'
import {monitorCamera,glass} from './monitorCamera'
import {connect,settings} from './bridge'
import {clamp,smooth,frameFit,findFrame,entry,door} from './rail'
import {framing,openingPace} from './rail'
import {travelRenderer,exposure} from './dolly'
const get=id=>document.getElementById(id)
const room=get('room'),enter=get('mark'),exit=get('exitRoom'),scene=get('scene'),bake=get('transport')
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
let focusDesk=location.hash==='#computer',progress=0,started=null,readyLens=null,missing=false,waitDesk
const onComputer=(phone,ok,reason)=>{
 if(narrow()!==phone)return
 readyLens=ok?phone:null;missing=!ok
 room.dataset.computer=ok?'ready':'fallback'
 if(!ok&&__TEST__)console.warn('Monitor',reason)
 if(focusDesk&&target&&at===1&&!traveling&&(progress!==1||room.dataset.shot==='paper'))inspect()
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
 computer.hidden=!target||traveling||!!progress||focusDesk
 computer.setAttribute('aria-expanded',String(focusDesk))
 if(!computer.hidden)locate()
 if(!focusDesk)profile.textContent=''
}
function here(){
 return [elapsed,0,progress?{monitor:smooth(progress),profileSeconds:reduced.matches?-1:Math.max(0,elapsed-(started??elapsed))}:null]
}
bake.onerror=()=>{bake.style.visibility='hidden'}
bake.onload=()=>{bake.style.visibility=''}
function paper(){
 if(!target||!focusDesk)return
 clearTimeout(waitDesk);cancelAnimationFrame(frame)
 computer.removeAttribute('aria-busy')
 const phone=narrow(),url=desk[+phone][7]
 const f=monitorCamera(1,phone,innerWidth/innerHeight)
 const source=monitorCamera(1,phone,phone?.57:1.8,true)
 const w=innerWidth*source.film*(phone?1.48:1.42)/f.film
 const h=w/source.ratio,y=innerHeight*.4695
 const size=innerWidth*.275/(.48*f.film)
 bake.src=url.startsWith('./')?url:'data:image/webp;base64,'+url
 bake.style.cssText='width:'+w+'px;height:'+h+'px;left:50%;top:'+(y+.0305*h/(phone?1.48:1.42))+'px'
 profile.style.cssText='left:50%;top:'+y+'px;width:'+size+'px;height:'+(size*.75)+'px;font-size:'+size*.061+'px;padding:'+size*.074+'px'
 profile.textContent=profileText;shot('paper')
 progress=1;started=elapsed-1
 controls()
}
function inspect(){
 clearTimeout(waitDesk)
 if(!target||traveling||at!==1)return
 controls()
 if(!focusDesk){
  bake.removeAttribute('style');profile.removeAttribute('style')
  computer.removeAttribute('aria-busy')
  if(room.dataset.shot==='paper'){progress=0;started=null;settle(true,false);return}
 }
 if(reduced.matches||missing||!capable||(__TEST__&&options.has('cold'))){
  if(focusDesk)paper()
  else{progress=0;started=null;settle(true,false)}
  return
 }
 if(!view||readyLens!==narrow()){
  if(!focusDesk){progress=0;started=null;room.dataset.focus='room';settle(true,false);return}
  computer.setAttribute('aria-busy','true')
  view?.warm()
  waitDesk=setTimeout(paper,1800)
  return
 }
 computer.removeAttribute('aria-busy')
 cancelAnimationFrame(frame)
 if(room.dataset.shot==='paper'){
  // Do not remove the fallback until the matching lens has actually drawn
  // the profile. A worker submission may trail the click by several frames.
  const active=view,phone=narrow()
  active.draw(...here(),()=>{
   if(!focusDesk||active!==view||phone!==narrow()||readyLens!==phone||room.dataset.shot!=='paper')return
   bake.removeAttribute('style');profile.removeAttribute('style')
   shot('court');room.dataset.focus='screen'
   hold()
  })
  return
 }
 shot('court')
 if(document.hasFocus())exit.focus({preventScroll:true,focusVisible:false})
 const into=focusDesk
 let prev=performance.now()
 const tick=now=>{
  if(document.hidden||into!==focusDesk||traveling)return
  const dt=clamp((now-prev)/40)*40
  prev=now
  elapsed+=dt*.001
  progress=clamp(progress+dt*(into?1/1360:-1/1120))
  if(started===null&&progress>=.66)started=elapsed
  if(!progress)started=null
  view.draw(...here())
  if(progress!==+into){frame=requestAnimationFrame(tick);return}
  tidy()
  room.dataset.focus=into?'screen':'room'
  if(into)profile.textContent=profileText
  controls()
  if(!into&&!room.dataset.illumination&&traveller)view.sample(elapsed)
  if(!into&&document.hasFocus())computer.focus({preventScroll:true,focusVisible:false})
  hold()
 }
 if(__TEST__&&options.has('pose')&&focusDesk){
  const u=clamp(Number(options.get('pose')))
  view.draw(elapsed,0,{monitor:u,profileSeconds:-1})
  room.dataset.focus='paused'
  return
 }
 room.dataset.focus='moving'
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
function hold(){
 cancelAnimationFrame(frame)
 last=performance.now()
 if(document.hidden||!view||at!==1||!target||reduced.matches||traveling)return
 const run=now=>{
  if(document.hidden||traveling||!target||!view)return
  if(!last||now-last>=31){
   elapsed+=last?Math.min(.08,.001*(now-last)):0;last=now
   view.draw(...here())
  }
  frame=requestAnimationFrame(run)
 }
 frame=requestAnimationFrame(run)
}
function shot(mode){
 if(room.dataset.shot!==mode)room.dataset.shot=mode
}
function expose(){
 if(room.dataset.shot==='paper'&&focusDesk)return
 const settleDetail=traveller&&room.dataset.shot==='dolly'&&!reduced.matches
 view.draw(...here())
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
 const camera=traveller||(d>=673&&skyTrack)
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
   if(!saving()||focusDesk)view.warm()
   expose()
  }else if(!focusDesk||room.dataset.shot!=='paper'){
   if(traveller){center();paint(1)}
   else{shot('still');still()}
  }
  controls()
  if(focusDesk||progress)inspect()
  else hold()
 }
 tidy()
 if(pendingDetail||pendingLight||(!focusDesk&&view&&traveller&&!room.dataset.illumination))requestAnimationFrame(flushPending)
 if(focus&&document.hasFocus())(inside?exit:enter).focus({preventScroll:true,focusVisible:false})
}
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
  const dt=Math.min(40,gap)
  elapsed+=dt*.001
  // Preserve the normal edit. Only a missing travel set stretches the
  // opening optical move. Never skip streets to catch up with a download.
  pace=openingPace(at,dt,pace,destination&&pendingFlight&&!traveller,skyTrack)
  at=clamp(at+(destination?1:-1)*dt*pace/duration)
  // Resume independent grass, aircraft and light canvases once the
  // moving WebGL streets have left the frame. Their pose is continuous.
  if(!destination&&at<.188&&window.inRoom){window.inRoom=false;window.dispatchEvent(new Event('journey'))}
  paint(at)
  if(!traveling)return
  if(at!==+target)frame=requestAnimationFrame(step)
  else{
   settle(destination)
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
 room.dataset.renderer=traveller?'dolly':'still'
 if(!traveling&&target)settle(true,false)
}
let pendingDetail,pendingLight
function flushPending(){
 if(traveling||!traveller)return
 if(pendingDetail&&traveller.isPhone()===pendingDetail.phone){
  prepareDetail(pendingDetail)
  requestAnimationFrame(flushPending)
 }else if(pendingLight){
  const light=pendingLight;pendingLight=null
  useLight(light)
 }else if(!focusDesk&&view&&!room.dataset.illumination)view.sample(elapsed)
}
function prepareDetail(mesh){
 pendingDetail=mesh
 if(!traveller||traveller.isPhone()!==mesh.phone)return
 // Geometry is transferred by the same worker as the stationary scene.
 // Never allocate another graphics pipeline in the middle of the approach.
 if(traveling&&(!target||at>.393))return
 pendingDetail=null
 try{
  traveller.detail(mesh)
  room.dataset.detail=mesh.phone?'portrait':'landscape'
  // Commit the first projector pair away from the visible approach.
  if(!traveling)requestAnimationFrame(()=>{if(!traveling)traveller?.prime(target)})
  if(__TEST__&&study!==null&&at<1){center();paint(at)}
 }catch(e){
  if(__TEST__)console.warn('Detailed lighting',String(e).slice(0,560))
 }
}
function useLight(img){
 pendingLight?.close?.()
 pendingLight=null
 if(traveling&&(!target||at>.414)){
  pendingLight=img
  return
 }
 try{
  if(!traveller)return
  if(traveller.project(img)){
   room.dataset.illumination='live'
   if(__TEST__&&study!==null&&at<1){center();paint(at)}
  }
 }finally{img.close?.()}
}
// Keep the small rest exposure as insurance. The renderer supplies the
// high-resolution view directly, including water, foliage and CRT light.
function tidy(){
 if(!traveller)return
 const idle=()=>{if(!traveling&&(progress===0||progress===1))traveller?.compact()}
 if(window.requestIdleCallback)requestIdleCallback(idle,{timeout:900})
 else setTimeout(idle,60)
}
let revision=0
async function lightDetail(){
 const active=++revision,phone=narrow()
 if(!traveller||saving()||(__TEST__&&options.has('cold')))return
 const queue=[1,2,3,5,4,6,7,8,9,10,11,12],mobile=settings().lite
 let turn=Promise.resolve()
 const current=()=>active===revision&&traveller&&phone===narrow()
 const work=async()=>{
  while(queue.length&&current()){
   const i=queue.shift()
   let img
   try{img=await exposure(keys[+phone][i],'low',mobile)}catch{continue}
   try{
    if(!current())return
    // Queue the wait as well as the upload. Otherwise every outstanding
    // decode would upload on the very same frame after a cold arrival.
    const wait=async()=>{
     do{
      await new Promise(requestAnimationFrame)
      if(!traveling||target&&at<=.393||!current())return
      await new Promise(resolve=>{
       const resume=()=>{if(!traveling){removeEventListener('journey',resume);resolve()}}
       addEventListener('journey',resume)
      })
     }while(current())
    }
    if(mobile)await (turn=turn.then(wait))
    else await wait()
    if(!current())return
    traveller.improve(i,img,phone)
    if(__TEST__&&study!==null&&at<1){center();paint(at)}
   }finally{img.close?.()}
  }
 }
 await Promise.all([work(),work(),mobile?null:work()])
 if(current()){room.dataset.lighting='full';tidy()}
}
function load(){
 if(!capable||reduced.matches||(__TEST__&&options.has('cold')))return
 if(!loading)loading=(async()=>{
  const start=__TEST__?performance.now():0
  view=await connect({keys,desk,onComputer,masks:route.map(entry=>entry[3]),onDetail:prepareDetail,onLight:useLight,onResize:()=>{if(!traveling&&target&&room.dataset.shot!=='paper'){view?.draw(...here());controls()}},onLost:unavailable,restOnly:!!traveller||pendingFlight||settings().lite})
  if(view.config.width!==innerWidth||view.config.height!==innerHeight)view.size()
  if(target&&(!saving()||focusDesk)){
   if(traveling)view.preload()
   else view.warm()
  }
  room.dataset.thread=view.thread
  room.dataset.renderer='webgl'
  if(__TEST__&&measure&&!traveling&&at===0)report.textContent=readyTime+' · '+view.thread+' '+Math.round(performance.now()-start)+' ms'
  if(!traveling&&target&&at===1){if(room.dataset.shot!=='paper')expose();if(focusDesk||progress)inspect();else hold()}
  else if(__TEST__&&study!==null&&!traveller){center();paint(at)}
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
  if(!next){clearTimeout(waitDesk);progress=0;started=null;profile.textContent=''}
  go(next)
 }else if(before!==focusDesk&&next)inspect()
}
addEventListener('popstate',historyChanged)
addEventListener('hashchange',historyChanged)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){cancelAnimationFrame(frame);return}
 if(initialized)requestResize()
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
 else if(focusDesk||progress)inspect()
 else hold()
 if(!reduced.matches&&!traveller)prepare()
})
let resizing=0,settleSize=0,resizeToken=0,lens
async function resize(){
 if(!initialized||document.hidden||innerWidth<2||innerHeight<2)return
 const version=++resizeToken
 const change=lens!==undefined&&lens!==narrow()
 lens=narrow()
 if(change){
  revision++
  delete room.dataset.detail
  delete room.dataset.computer
  pendingLight?.close?.();pendingLight=null
  delete room.dataset.illumination
  delete room.dataset.lighting
  readyLens=null
 }
 // Size the visible lens and controls first. A separate travel atlas can
 // arrive later, and a second browser-toolbar resize can supersede it.
 if(view)view.size(here())
 if(target&&at===1&&!traveling){
  if(!focusDesk)controls()
  else if(room.dataset.shot==='paper')paper()
  else if(readyLens!==narrow()){
   cancelAnimationFrame(frame)
   readyLens=null
   delete room.dataset.computer
   if(progress)paper()
  }
 }
 if(traveller){
  const swap=traveller.isPhone()!==lens
  try{await traveller.size(settings())}
  catch{if(version===resizeToken){traveller=null;if(traveling)settle(target,false)}}
  if(version!==resizeToken)return
  if(swap&&traveller){
   lightDetail()
   if(pendingDetail)prepareDetail(pendingDetail)
   if(!focusDesk&&!traveling)view?.sample(elapsed)
  }
 }
 if(traveling){center();return}
 if(__TEST__&&study!==null&&at<1){center();paint(at)}
 else if(at===1&&!view)settle(true,false)
}
function requestResize(){
 cancelAnimationFrame(resizing)
 clearTimeout(settleSize)
 resizing=requestAnimationFrame(()=>{
  const wideChange=traveller&&traveller.isPhone()!==narrow()
  if(traveling&&!wideChange){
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
 const safety=setTimeout(()=>{
  initialized=true
  present('controls')
  if(target)load()
 },900)
 try{
  if(pendingFlight){
   traveller=await travelRenderer(track,route,get('city'),settings(),camera=>{skyTrack=camera})
   if(traveller.config.width!==innerWidth||traveller.config.height!==innerHeight)await traveller.size(settings())
   center()
   // Prime both shaders on the unshown canvas, including depth on the near keys.
   if(!traveling){
    traveller.draw({d:310,zoom:18,rect,mark,drift:{x:0,y:0}})
    traveller.draw({d:1480,zoom:6,rect,mark,drift:{x:0,y:0}})
   }
   room.dataset.motion='depth'
  }
 }catch(error){
  if(__TEST__)console.warn('Travel context',String(error).slice(0,480))
  traveller=null
 }
 pendingFlight=false;skyTrack=null
 if(view&&traveller&&!focusDesk&&!room.dataset.illumination&&!traveling)view.sample(elapsed)
 if(__TEST__)readyTime=Math.round(performance.now()-startTime)+' ms'
 if(__TEST__&&measure)report.textContent=readyTime+' · '+(traveller?'depth':'direct')
 initialized=true
 if(room.dataset.shot!=='paper'&&target&&at===1&&!view&&!traveling&&traveller){center();paint(1)}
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
 if((__TEST__&&options.has('cold'))){room.dataset.renderer=traveller?'dolly':'still';return}
 if(capable&&!reduced.matches&&(target||!saving()))requestAnimationFrame(load)
 else room.dataset.renderer='still'
}
track.addEventListener('webglcontextlost',event=>{
 event.preventDefault();traveller=null
 if(traveling||target)settle(target,false)
})
track.addEventListener('webglcontextrestored',()=>{if(!traveling)prepare()})
prepare().catch(error=>{present('controls');unavailable(error)})
