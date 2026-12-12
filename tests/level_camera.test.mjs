import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4, PerspectiveCamera, Vector3, Vector4} from 'three'
import {frameCamera} from '../src/flight.js'
import {distances, door, entry, findFrame, frameFit, framing} from '../src/rail.js'
import {depthLens, groundLens, rays} from '../src/path.js'
import {measureKey, reproject, travelLens} from '../src/camera.js'
import {entranceCamera, unprojectLamp} from '../src/landmarks.js'

const sizes = [[320,932],[390,844],[430,932],[768,1024],[1000,1000],
  [1239,1000],[1240,1000],[1024,768],[1440,900],[3440,1440],[4096,2160]]
const close = (x,y,tol,label) => assert.ok(Math.abs(x-y)<=tol, label+' ('+x+' vs '+y+')')
const identity = new Matrix4().elements
const point = (world,camera) => world.clone().project(camera)
const marker = (w,h) => ({
  x: w/2+(975.5/2172-.5)*(w<=h?1.39*h:Math.max(1.01*w,1.48*h)),
  y: h*(w<=h?.24+.59*350.5/724:.22+.65*350.5/724)
})

// Independent reference for the level 36 mm horizontal film gate used
// to generate the two sets of Cycles lighting maps.
function rig(phone) {
  const az = phone ? 15.4*Math.PI/180 : Math.asin(.38)
  const origin = phone ? new Vector3(2.02,-3.57,1.59)
    : new Vector3(2.3131070727637235,-2.729308448338874,1.145)
  const forward = new Vector3(-Math.sin(az),Math.cos(az),0)
  const axis = new Vector3(-forward.x,-forward.y,.53)
  return {origin, forward, axis, focus:origin.clone().addScaledVector(forward,3.8)}
}

test('both projectors follow the level camera calibration at every lighting key', () => {
  for (const phone of [false,true]) {
    const {origin,forward,axis,focus}=rig(phone)
    for (const [i,d] of distances.entries()) {
      const lens=depthLens(i,phone), compact=measureKey(i,phone)
      const s=d*(phone?1.12:1), over=d===0?1:phone?1.25:1.22
      const aspect=phone?(d===0?1800/3900:d<6?936/1647:748/1316)
        :(d===0?4/3:d<7?1690/1274:1152/869)
      const focal=(phone?21.62:36*920/1672)*(1+d/(44+.032*d))**.48
        *(phone?1+.55*d/(24+d):1)/over
      const rise=(phone?.155:0)/over-.53*s*focal/(36*(s+3.8))
      close(lens.position.distanceTo(origin.clone().addScaledVector(axis,s)),0,1e-9,'key position')
      close(lens.getWorldDirection(new Vector3()).distanceTo(forward),0,1e-12,'level yaw')
      close(lens.projectionMatrix.elements[0],focal/18,1e-11,'horizontal scale')
      close(lens.projectionMatrix.elements[9],2*rise*aspect,1e-11,'vertical shift')
      close(point(focus,lens).y,phone?-.31*aspect/over:0,1e-10,'key vertical aim')
      const expected=rays(lens).elements
      for(let j=0;j<16;j++)close(compact[j],expected[j],1e-10,'key ray '+i+'/'+j)
    }
  }
})

test('marker, world axis and horizon follow one continuous track across viewport crops', () => {
  for(const [w,h] of sizes) {
    const mark=marker(w,h), {film,phone,a}=frameFit(w,h)
    const {origin,forward,axis,focus}=rig(phone)
    const source=entranceCamera(w,h)
    // These lights lie at the same depth as the marker. Their separation
    // grows exactly with the optical zoom on both sides of the handoff.
    const left=unprojectLamp(source,.47,.5,origin.z)
    const right=unprojectLamp(source,.53,.5,origin.z)
    const above=unprojectLamp(source,.51,.513,origin.z)
    const base=phone?.155*a/film:0
    const final=travelLens(w,h,0,framing(mark,w,h,1))
    const rest=frameCamera(new PerspectiveCamera(),0,phone,a,film)
    const restRays=rays(rest).elements
    for(let j=0;j<16;j++)close(final.rays[j],restRays[j],1e-10,'settled camera')
    const endSpan=2*3.8/final.fx
    const first=travelLens(w,h,door,framing(mark,w,h,0))
    const startSpan=2*(3.8+door*(phone?1.12:1))/first.fx
    const logZoom=Math.log(entry*startSpan/endSpan)
    let lastD=Infinity, lastS=Infinity, lastHorizon=-Infinity, previous=null, count=0
    for(let step=0;step<=1000;step++) {
      const t=step/1000, u=t*t*(3-2*t)
      const drift=framing(mark,w,h,t), {city,d,zoom}=findFrame(t,phone)
      const cam=groundLens(w,h,d,drift), fast=travelLens(w,h,d,drift)
      const at=point(focus,cam)
      close((.5+.5*at.x)*w,mark.x+(w/2-mark.x)*u,1e-6,'marker x')
      close((.5-.5*at.y)*h,mark.y+((.5+base)*h-mark.y)*u,1e-6,'marker y')
      close(Math.log(zoom),logZoom*u,1e-10,'optical zoom')
      const s=(cam.position.z-origin.z)/.53, nominal=d*(phone?1.12:1)
      close(cam.position.distanceTo(origin.clone().addScaledVector(axis,s)),0,1e-8,'collinear')
      if(d<=840||city)close(s,nominal,1e-8,'calibrated distance')
      else assert.ok(s>=nominal-1e-8&&s<=door*(phone?1.12:1)+1e-8,'departure bounds')
      close(cam.getWorldDirection(new Vector3()).distanceTo(forward),0,1e-11,'heading')
      if(city) continue // The horizon is hidden behind the original photograph here.
      assert.ok(d<lastD&&s<lastS,'camera cannot stop or reverse on descent')
      const horizon=(1+cam.projectionMatrix.elements[9])*h/2
      // During takeoff the lens compensates for the eased translation.
      // The resulting shift of the horizon must stay above the film gate.
      if(d>840)assert.ok(horizon<0,'hidden horizon during optical compensation')
      else assert.ok(horizon>lastHorizon,'descending horizon at '+w+'×'+h+' frame '+step)
      close(horizon,(1+fast.sy)*h/2,1e-7,'horizon across renderers')
      const l=point(left,cam), r=point(right,cam)
      // Allow a 20 ppm error from inversion of the lens span near the deck.
      close((r.x-l.x)*.5*entry/zoom,.06,.06*2e-5,'registered light spacing')
      close((l.x+r.x)/2,at.x,1e-6,'symmetric registration')
      const lamp=point(above,cam)
      if(d>675) {
        // Above-centre lights have real parallax. Check the travelling
        // renderer against the world point while the skyline is visible.
        const q=new Vector4(above.x,above.y,above.z,1)
        const projection=new Matrix4().fromArray(reproject(fast,identity))
        q.applyMatrix4(projection)
        close(q.x/q.w,lamp.x,2e-6,'off-axis x')
        close(q.y/q.w,lamp.y,2e-6,'off-axis y')
        if(previous)assert.ok(lamp.distanceTo(previous)<.003,'off-axis light cannot jump')
        previous=lamp
      }
      lastHorizon=horizon;lastD=d;lastS=s;count++
    }
    assert.ok(count>500)
    assert.equal(lastD,0)
  }
})

test('position and horizon ease to rest with vanishing one-sided velocity', () => {
  for(const [w,h] of sizes) {
    const mark=marker(w,h), {phone}=frameFit(w,h)
    const sample=t=>{
      const {d}=findFrame(t,phone)
      const cam=travelLens(w,h,d,framing(mark,w,h,t))
      return [d,cam.sy,cam.sx,cam.fx]
    }
    const end=sample(1)
    const outer=sample(1-1/120), inner=sample(1-1/240)
    for(let i=0;i<end.length;i++) {
      // A quadratic settle gives one quarter of the remaining distance
      // when halving the time to the endpoint. A snap or a linear stop fails.
      const ratio=Math.abs((inner[i]-end[i])/(outer[i]-end[i]))
      assert.ok(ratio>.22 && ratio<.28,'arrival ease on channel '+i+' at '+w+'×'+h)
    }
  }
})
