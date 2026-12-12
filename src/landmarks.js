import {AdditiveBlending,BufferGeometry,Float32BufferAttribute,Matrix4,PerspectiveCamera,Points,ShaderMaterial,Vector3} from 'three'
import {frameCamera,frameFit,viewMatrix} from './flight.js'
import {door,entry} from './rail.js'

// Original light centres and optical axes share a coordinate system.
// Invert the entrance lens onto a plane through the courtyard, then
// carry each photographed lamp as a world-space point through the descent.
export function entranceCamera(width,height){
 const {phone,a,film}=frameFit(width,height)
 const cam=frameCamera(new PerspectiveCamera(),door,phone,a,film)
 cam.projectionMatrix.elements[9]-=phone?.31*a/film:0
 cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
 return cam
}
export function unprojectLamp(cam,u,v,height,point=new Vector3()){
 point.set(2*u-1,2*v-1,0).unproject(cam).sub(cam.position)
 if(point.z>=-.0001)return null
 point.multiplyScalar((height-cam.position.z)/point.z).add(cam.position)
 return point
}
// Transform a fragment from the travelling camera into the original frame.
// This is one homography per frame, so even a steeply foreshortened street
// around the optical centre remains stationary relative to its buildings.
export function groundProjection(out,home,view,h){
 const {x,y,z}=view.position
 out.set(z-h,0,-x,x*h,0,z-h,-y,y*h,0,0,-h,z*h,0,0,-1,z)
 return out.premultiply(viewMatrix(home)).multiply(view.matrixWorld).multiply(view.projectionMatrixInverse)
}
export function landmarks(data,travel){
 const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
 const mat=new ShaderMaterial({uniforms:{travel,diameter:{value:16}},transparent:true,
  depthWrite:false,blending:AdditiveBlending,vertexShader:`
  uniform float travel,diameter;
  attribute vec3 radiance;
  varying vec3 lum;
  void main(){
   vec4 p=modelViewMatrix*vec4(position,1.);
   gl_Position=projectionMatrix*p;
   float cameraRange=max(1.,-p.z);
   float depth=length(position.xy);
   float air=1.-smoothstep(650.,1720.,depth);
   float resolve=smoothstep(240.,1160.,travel);
   float roof=1.-smoothstep(520.,1190.,depth);
   float compactness=mix(1.,.34,1.-smoothstep(710.,2260.,travel));
   gl_PointSize=clamp(diameter*compactness*(.76+.5*radiance.g)*sqrt(2140./cameraRange),2.,54.);
   lum=radiance*(.66+.34*air)*resolve*mix(1.,roof,.68);
   gl_Position.z-=.00031*gl_Position.w*smoothstep(360.,1280.,travel);
   if(cameraRange<=4.)gl_Position=vec4(3.,3.,3.,1.);
  }`,
  fragmentShader:`
   varying vec3 lum;
   void main(){
    vec2 uv=(gl_PointCoord-.5)*vec2(.88,1.17);
    float r=dot(uv,uv);
    gl_FragColor=vec4(lum*(.97*exp(-47.*r)+.17*exp(-11.*r)),1.);
   }`})
 const lamps=new Points(new BufferGeometry(),mat)
 lamps.frustumCulled=false
 lamps.renderOrder=4
 lamps.visible=false
 let key=''
 function update(home,origin,scale,width){
  const id=[home.aspect,origin.x,origin.y,scale.x,scale.y,width].join(' ')
  if(id===key)return
  key=id
  const positions=[],colors=[]
  const world=new Vector3()
  const h=home.aspect<1.24?1.59:1.145
  mat.uniforms.diameter.value=Math.max(5,width*5.25/(2172*scale.x))
  for(let i=0;i<bytes.length;i+=6){
   const address=bytes[i]+256*bytes[i+1]+65536*bytes[i+2]
   const u=.5+((address%2172+.5)/2172-origin.x)/scale.x
   const v=.5+(1-(Math.floor(address/2172)+.5)/724-origin.y)/scale.y
   if(u<-.24||u>1.24||v<-.27||v>1.23)continue
   if(!unprojectLamp(home,u,v,h,world)||world.lengthSq()>4800000)continue
   const red=bytes[i+3]/255,green=bytes[i+4]/255,blue=bytes[i+5]/255
   const luma=.2126*red+.7152*green+.0722*blue
   // Central photographed light resolves first into a lit room, then into
   // the warm work lamp. Its world position never switches targets.
   positions.push(world.x,world.y,world.z)
   colors.push(.21*luma+.60*red,.21*luma+.60*green,.21*luma+.60*blue)
  }
  const geo=new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(positions,3))
  geo.setAttribute('radiance',new Float32BufferAttribute(colors,3))
  lamps.geometry.dispose()
  lamps.geometry=geo
 }
 return {lamps,update}
}
