import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Script} from 'node:vm'

const page=await readFile('public/index.html','utf8')
const app=new Script(await readFile('public/assets/courtyard.js','utf8'))
const flush=()=>new Promise(setImmediate)

// Run the shipped UI and worker bridge with a virtual frame clock.
// A test can withhold a decode or a worker reply for any number of frames.
async function visit(){
 const nodes={},photos=[],timers=new Map(),listeners={}
 let now=0,id=0,worker,pending=false,pose=0
 const schedule=(fn,delay)=>{timers.set(++id,[now+delay,fn]);return id}
 class Element extends EventTarget {
  dataset={};style={};attrs=new Map();textContent=''
  getAttribute(key){return this.attrs.get(key)??null}
  setAttribute(key,value){this.attrs.set(key,value)}
  removeAttribute(key){this.attrs.delete(key);if(key==='style')this.style={}}
  replaceWith(next){nodes[this.id]=next}
  getContext(){return null}
  transferControlToOffscreen(){return {}}
 }
 const get=key=>nodes[key]??=Object.assign(new Element(),{id:key})
 for(const [,name,attrs,data] of page.matchAll(/id="(lights|route|monitor|geometry|engine)"([^>]*)>([^<]*)/g)){
  const el=get(name)
  el.textContent=data
  for(const [,k,,v] of attrs.matchAll(/data-(\w+)=(['"])(.*?)\2/g))el.dataset[k]=v
 }
 const location=new URL('https://example.org/#about')
 const setURL=(state,_,path)=>{history.state=state;location.href=new URL(path,location)}
 const history={pushState:setURL,replaceState:setURL,back(){location.hash='#about';listeners.popstate()}}
 const document=Object.assign(new EventTarget(),{baseURI:location.href,body:get('body'),
  getElementById:get,querySelector:get,hasFocus:()=>false})
 document.body.classList={add(){},remove(){},toggle(){},contains:()=>false}
 const env={document,location,history,URL,Event,navigator:{},present(){},
  innerWidth:390,innerHeight:844,matchMedia:q=>({matches:q.includes('coarse'),addEventListener(){}}),
  addEventListener:(name,fn)=>{listeners[name]=fn},dispatchEvent(){},
  setTimeout:schedule,requestAnimationFrame:fn=>schedule(fn,16),performance:{now:()=>now},
  clearTimeout:key=>timers.delete(key),cancelAnimationFrame:key=>timers.delete(key),
  WebGL2RenderingContext:true,DecompressionStream:true,OffscreenCanvas:class{},
  fetch:async()=>({ok:false}),
  Worker:class {
   constructor(){worker=this}
   postMessage({action,args}){
    if(action==='frame'){pending=true;pose=args[2]?.monitor??0}
   }
  },
  Image:class extends Element {
   decode(){
    const {promise,resolve,reject}=Promise.withResolvers()
    if(this.id==='transport')photos.push({image:this,reject,show:()=>{this.naturalWidth=800;resolve()}})
    return promise
   }
  }
 }
 const send=(type,data={})=>worker.onmessage({data:{type,...data}})
 function advance(ms,ack=true){
  for(const end=now+ms;now<end;){
   now+=16
   if(ack&&pending){pending=false;send('drew')}
   for(const [key,[due,fn]] of [...timers])if(now>=due&&timers.delete(key))fn(now)
   if(nodes.room.dataset.shot==='paper')assert.ok(nodes.transport.naturalWidth,'visible CRT needs a decoded room')
  }
 }
 env.window=env
 app.runInNewContext(env)
 await flush()
 advance(32)
 return {nodes,photos,advance,ready:async()=>{send('ready');await flush();advance(64)},
  computer:ok=>send('computer',{ok,phone:env.innerWidth<env.innerHeight}),
  rotate(){[env.innerWidth,env.innerHeight]=[env.innerHeight,env.innerWidth];listeners.resize();advance(250)},
  pose:()=>pose}
}

test('a slow worker keeps the room visible and the camera waits for painted frames',async()=>{
 const {nodes,ready,advance,computer,pose}=await visit()
 nodes.computer.onclick()
 advance(2400)
 assert.equal(nodes.room.dataset.shot,'still')
 assert.equal(nodes.computer.getAttribute('aria-busy'),'true')
 await ready()
 computer(true)
 advance(2200,false)
 assert.equal(nodes.room.dataset.focus,'moving')
 advance(16)
 assert.ok(pose()>0&&pose()<.1,'resume near the first pose instead of skipping to the desk')
 advance(2000)
 assert.equal(nodes.room.dataset.focus,'screen')
 assert.equal(pose(),1)
})

test('a late worker cannot reset the fallback deadline or strand a failed image',async()=>{
 const {nodes,ready,advance,photos}=await visit()
 nodes.computer.onclick()
 advance(7900)
 await ready()
 advance(1100)
 for(const i of [0,1]){
  assert.equal(nodes.room.dataset.shot,'court')
  assert.ok(photos[i],'try each fallback exposure')
  photos[i].reject(Error('decode failed'))
  await flush()
 }
 assert.equal(nodes.room.dataset.shot,'court')
 assert.equal(nodes.room.dataset.focus,'transcript')
 assert.ok(nodes.profile.textContent)
 assert.equal(nodes.computer.getAttribute('aria-busy'),null)
})

test('a late portrait decode cannot cover the room after rotating to landscape',async()=>{
 const {nodes,ready,computer,photos,rotate}=await visit()
 await ready()
 nodes.computer.onclick()
 computer(false)
 assert.equal(nodes.room.dataset.shot,'court')
 rotate()
 assert.equal(photos.length,2)
 photos[0].show()
 await flush()
 assert.equal(nodes.room.dataset.shot,'court')
 photos[1].show()
 await flush()
 assert.equal(nodes.room.dataset.shot,'paper')
 assert.equal(nodes.transport,photos[1].image)
})

test('rotation keeps the previous photograph until its replacement decodes',async()=>{
 const {nodes,ready,computer,photos,rotate}=await visit()
 await ready()
 nodes.computer.onclick()
 computer(false)
 assert.equal(nodes.room.dataset.shot,'court')
 photos[0].show()
 await flush()
 assert.equal(nodes.room.dataset.shot,'paper')
 rotate()
 assert.equal(nodes.transport,photos[0].image)
 assert.ok(parseFloat(nodes.transport.style.cssText.match(/width:([.\d]+)/)[1])>=844)
 assert.notEqual(photos[1].image.src,photos[0].image.src)
 photos[1].show()
 await flush()
 assert.equal(nodes.transport,photos[1].image)
})

test('late decodes and worker replies cannot reopen the computer after Back',async()=>{
 const {nodes,ready,computer,photos,advance}=await visit()
 await ready()
 nodes.computer.onclick()
 computer(false)
 assert.equal(nodes.room.dataset.shot,'court')
 nodes.exitRoom.onclick()
 photos[0].show()
 await flush()
 advance(128)
 assert.equal(nodes.room.dataset.shot,'court')
 nodes.computer.onclick()
 photos[1].show()
 await flush()
 computer(true)
 advance(240,false)
 assert.equal(nodes.room.dataset.shot,'paper','wait until the worker has presented its frame')
 nodes.exitRoom.onclick()
 advance(1800)
 assert.equal(nodes.room.dataset.shot,'court')
 assert.equal(nodes.profile.textContent,'')
 assert.equal(nodes.computer.hidden,false)
 assert.equal(nodes.computer.getAttribute('aria-expanded'),'false')
})
