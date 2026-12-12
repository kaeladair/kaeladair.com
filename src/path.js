import {PerspectiveCamera,Matrix4} from 'three'
import {frameCamera,frameFit,viewMatrix,distances} from './flight.js'
import {smooth} from './rail.js'
export function aim(view,drift,d){
 view.projectionMatrix.elements[8]-=2*drift.x
 view.projectionMatrix.elements[9]=view.projectionMatrix.elements[9]*smooth((890-d)/420)-2*drift.y
 view.projectionMatrixInverse.copy(view.projectionMatrix).invert()
 return view
}
export function framing(mark,width,height,t){
 const remaining=1-smooth(t/.51)
 return {x:(mark.x/width-.5)*remaining,y:(.5-mark.y/height)*remaining}
}
// Ray coordinates (ndcX * depth, ndcY * depth, depth, 1) to world space.
// The last component can be zero to get the direction instead of a point.
export function rays(cam){
 const m=cam.projectionMatrix.elements
 return new Matrix4().set(1/m[0],0,m[8]/m[0],0,0,1/m[5],m[9]/m[5],0,0,0,-1,0,0,0,0,1).premultiply(cam.matrixWorld)
}
export function depthLens(i,phone){
 const d=distances[i]
 const a=phone?(i===0?1800/3900:d<6?936/1647:748/1316):(i===0?4/3:d<7?1690/1274:1152/869)
 return frameCamera(new PerspectiveCamera(),d,phone,a,i===0?1:phone?1.25:1.22)
}
export function groundLens(width,height,d,drift){
 const {a,phone,film}=frameFit(width,height)
 return aim(frameCamera(new PerspectiveCamera(),d,phone,a,film),drift,d)
}
