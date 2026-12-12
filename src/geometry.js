import {BufferGeometry,BufferAttribute,PerspectiveCamera,Vector3} from 'three'
export const eye=[2.3131070727637235,-2.729308448338874,1.145], direction=[-.38,Math.sqrt(1-.38*.38),0]
export function createCamera(){
 const camera=new PerspectiveCamera(Math.atan(470.5/920)*360/Math.PI,1672/941,.035,170)
 camera.up.set(0,0,1)
 camera.position.set(...eye)
 camera.lookAt(...eye.map((x,i)=>x+direction[i]))
 camera.updateMatrixWorld()
 return camera
}
export async function readGeometry(buffer){
 // Some static hosts serve a gz file with Content-Encoding, so fetch has
 // already expanded the body before handing it to the application.
 const raw=buffer[0]===31&&buffer[1]===139
  ?await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  :buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength)
 const [n,l,num,scale]=new Uint32Array(raw,0,4)
 if(!n||!l||!scale||l%3||16+n*19+4*l!==raw.byteLength)throw new Error('Unexpected courtyard geometry')
 let offset=16
 const deltas=new Int32Array(raw,offset,3*n)
 const positions=new Float32Array(3*n)
 for(let k=0;k<3;k++){
  let t=0
  for(let i=0;i<n;i++){t+=deltas[k*n+i];positions[i*3+k]=t/scale}
 }
 offset+=12*n
 const indices=new Uint32Array(raw,offset,l)
 for(let i=1;i<l;i++) indices[i]+=indices[i-1]
 offset+=4*l
 const geom=new BufferGeometry()
 geom.setIndex(new BufferAttribute(indices,1))
 geom.setAttribute('position',new BufferAttribute(positions,3))
 geom.setAttribute('normal',new BufferAttribute(new Int8Array(raw,offset,n*3),3,true))
 geom.setAttribute('kind',new BufferAttribute(new Uint8Array(raw,offset+n*3,n),1))
 geom.setAttribute('surface',new BufferAttribute(new Uint8Array(raw,offset+n*4,n*3),3,true))
 geom.userData.parts=num
 return geom
}

// Reuse the GPU's attributes. Compact triangle lists remove work outside
// the current shot, in particular from reflections and the settled view.
export function region(geometry,low,high,omitHidden=false){
 const mask=new Uint8Array(geometry.attributes.position.count)
 const v=geometry.attributes.position.array
 const kind=geometry.attributes.kind.array
 for(let i=0;i<mask.length;i++){
  const x=v[3*i],y=v[3*i+1],z=v[3*i+2]
  mask[i]=(x<low[0]?1:x>high[0]?2:0)|(y<low[1]?4:y>high[1]?8:0)|(z<low[2]?16:z>high[2]?32:0)
  if(kind[i]===17 || (omitHidden&&(kind[i]===1||z<-.182 || (x>.06&&x<3.47&&y>.1&&y<5.4&&z<2.41))))mask[i]|=64
 }
 const indices=geometry.index.array
 let count=0
 for(let i=0;i<indices.length;i+=3)if(!(mask[indices[i]]&mask[indices[i+1]]&mask[indices[i+2]]))count+=3
 const out=new Uint32Array(count)
 for(let i=0,j=0;i<indices.length;i+=3){
  if(mask[indices[i]]&mask[indices[i+1]]&mask[indices[i+2]])continue
  out[j++]=indices[i];out[j++]=indices[i+1];out[j++]=indices[i+2]
 }
 const sub=new BufferGeometry()
 for(const [name,attr] of Object.entries(geometry.attributes))sub.setAttribute(name,attr)
 sub.setIndex(new BufferAttribute(out,1))
 sub.boundingSphere=geometry.boundingSphere
 return sub
}
