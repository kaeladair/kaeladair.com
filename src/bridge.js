// A worker owns the 3D context. The DOM only sends camera positions, with
// one pending frame at most so a slower GPU never builds up a playback queue.
export function settings(){
 const lite=matchMedia('(pointer:coarse)').matches||innerWidth<700||(__TEST__&&new URLSearchParams(location.search).has('lite'))
 return {width:innerWidth,height:innerHeight,dpr:window.devicePixelRatio||1,restOnly:lite,lite}
}
const get=id=>document.getElementById(id)
function onDeck(){
 return !document.hidden&&window.inRoom&&!document.body.classList.contains('riding')
}
function awaitDeck(intent=false){
 return whenReady(()=>intent?document.body.classList.contains('entered'):onDeck())
}
function whenReady(ready){
 if(ready())return Promise.resolve()
 return new Promise(resolve=>{
  function sync(){
   if(!ready())return
   removeEventListener('journey',sync)
   document.removeEventListener('visibilitychange',sync)
   resolve()
  }
  addEventListener('journey',sync)
  document.addEventListener('visibilitychange',sync)
 })
}
const resource=document.getElementById('engine')
let link=resource.dataset.src
if(!link)link=URL.createObjectURL(new Blob([resource.textContent],{type:'text/javascript'}))
else link=new URL(link,document.baseURI).href

export async function connect({keys,mobile,masks,onResize,onLost,restOnly,onDetail,onLight,desk,onComputer}){
 const mesh=get('geometry')
 const image=get('city')
 const absolute=data=>data.startsWith('./')?new URL(data,document.baseURI).href:'data:image/webp;base64,'+data
 const fixed=restOnly&&mesh.dataset.fixed&&JSON.parse(mesh.dataset.fixed)
 const geometry=mesh.dataset.src?new URL(fixed?fixed[0]:mesh.dataset.src,document.baseURI).href:Uint8Array.from(atob(mesh.textContent),v=>v.charCodeAt(0))
 const bytes=data=>data.startsWith('./')?new URL(data,document.baseURI).href:'data:application/octet-stream;base64,'+data
 const groups=(list,count)=>list.map(group=>group.map((value,k)=>k<count?absolute(value):bytes(value)))
 const maskSources=(fixed?fixed.slice(1,3):masks).map(bytes),monitors=groups(desk,8)
 if(fixed)monitors.forEach((m,i)=>m[8]=bytes(fixed[3+i]))
 const params={geometry,maskSources,monitors,mobile:mobile&&restOnly&&mobile.map(absolute),keys:keys.map((list,i)=>(restOnly&&i<2?list.slice(0,1):list).map(absolute)),city:image.currentSrc||image.src,peaks:restOnly?'':get('lamps').textContent,config:{...settings(),restOnly}}
 let canvas=get('court')
 const canOffload=typeof Worker==='function'&&typeof canvas.transferControlToOffscreen==='function'&&typeof OffscreenCanvas==='function'
 if(canOffload&& !(__TEST__&&new URLSearchParams(location.search).has('mainthread'))){
  let worker
  try{
   worker=new Worker(link,{name:'Courtyard'})
   const offscreen=canvas.transferControlToOffscreen()
   const client=await new Promise((resolve,reject)=>{
    let queued=null,busy=false,started=false,painted
    function draw(...args){
     if(busy){queued=args;return}
     busy=true
     if(args.length===4)painted=args.pop()
     worker.postMessage({action:'frame',args})
    }
    const size=pose=>worker.postMessage({action:'size',config:settings(),pose})
    const fail=reason=>{worker.terminate();if(started)onLost(reason);else reject(reason)}
    worker.onerror=e=>fail(new Error(e.message||'Offscreen rendering unavailable'))
    worker.onmessage=({data})=>{
     if(data.type==='computer'){onComputer(data.phone,data.ok,data.error)}else if(data.type==='light'){onLight(data.img,data.seconds)}else if(data.type==='detail'){onDetail?.(data.mesh)}else if(data.type==='prepared'){
      // A worker shares the GPU with the camera. Wait to link Three.js
      // and commit desk textures if a visitor is already in flight.
      const resume=()=>worker.postMessage({action:'build'})
      if(restOnly&&params.config.lite)whenReady(()=>!document.hidden&&!document.body.classList.contains('riding')).then(resume)
      else resume()
     }else if(data.type==='ready'){started=true;resolve({draw,size,preload:()=>worker.postMessage({action:'preload'}),warm:()=>worker.postMessage({action:'warm'}),sample:seconds=>worker.postMessage({action:'sample',seconds}),thread:'worker',config:params.config})}
     else if(data.type==='drew'){
      busy=false
      const done=painted;painted=null;done?.()
      if(queued){let args=queued;queued=null;if(!restOnly||onDeck())draw(...args)}
     }else if(data.type==='sized')onResize()
     else fail(new Error(data.error||'Rendering interrupted'))
    }
    worker.postMessage({...params,canvas:offscreen,action:'start'},[offscreen])
   })
   return client
  }catch(e){
   worker?.terminate()
   if(__TEST__)console.warn('Offscreen fallback',e.message)
   const replacement=canvas.cloneNode(false)
   canvas.replaceWith(replacement)
   canvas=replacement
  }
 }
 // Via the same engine, support browsers without offscreen WebGL.
 if(params.config.lite&&restOnly&&!params.mobile?.[8]){
  // On older mobile WebKit just fetch compressed bytes during the ride.
  // Parsing and all WebGL work still wait until the camera reaches the pool.
  if(navigator.connection?.saveData)await awaitDeck(true)
  const external=typeof geometry==='string'&&!navigator.connection?.saveData
  const data=external&&await fetch(geometry,{priority:'low'}).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null)
  await awaitDeck()
  if(data)params.geometry=new Uint8Array(data)
 }
 if(!window.CourtyardEngine)await new Promise((resolve,reject)=>{
  const tag=document.createElement('script')
  tag.onload=resolve;tag.onerror=reject;tag.src=link
  document.head.append(tag)
 })
 params.config={...settings(),restOnly}
 const view=await window.CourtyardEngine.engine({...params,canvas,onLight,onComputer,onDetail:restOnly?onDetail:null,beforeBuild:params.config.lite&&restOnly?awaitDeck:null})
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();onLost(e)})
 let pending=null,drawing=false
 async function draw(...args){
  if(drawing){pending=args;return}
  drawing=true
  try{
   do{
    pending=null
    view.draw(...args)
    await view.presented()
    args[3]?.()
    args=restOnly&&!onDeck()?null:pending
   }while(args)
  }catch(error){onLost(error)}
  finally{drawing=false}
 }
 return {draw,preload:view.preload,warm:view.warm,sample:view.sample,size:pose=>view.resize(settings(),pose).then(onResize).catch(onLost),thread:'main',config:params.config}
}
