// Decode the *inflated* contents of n.parallax.gz or w.parallax.gz.
// Returns the same frame-major, bottom-row-first Uint16Array as .range.gz.
export function unpackRange(input,phone) {
  const b=ArrayBuffer.isView(input)
    ?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input)
  const w=phone?113:193, n=18*w*(phone?201:145)
  const start=255*4, dictionary=new Uint32Array(255)
  let ptr=start+n
  if(b.length<ptr)throw new Error('Truncated depth table')
  const view=new DataView(b.buffer,b.byteOffset,b.byteLength)
  for(let i=0;i<255;i++)dictionary[i]=view.getUint32(i*4,true)
  const out=new Uint16Array(n)
  for(let i=0;i<n;i++){
    const key=b[start+i]
    if(key===255){
      out[i]=view.getUint16(ptr,true)
      ptr+=2
      continue
    }
    const z=dictionary[key]
    const l=out[i-1]||0,t=out[i-w]||0,u=out[i-w-1]||0
    const a=Math.abs(l-u),d=Math.abs(t-u),c=Math.abs(l+t-2*u)
    const estimate=d<=a&&d<=c?l:a<=c?t:u
    switch(z){
      case 0:out[i]=estimate;break
      case 1:out[i]=l;break
      case 2:out[i]=t;break
      case 3:out[i]=u;break
      case 4:out[i]=out[i-w+1]||0;break
      case 5:out[i]=l+t-u;break
      case 6:out[i]=2*l-(out[i-2]||0);break
      case 7:out[i]=2*t-(out[i-2*w]||0);break
      case 8:out[i]=0;break
      default:out[i]=estimate+(((z-9)>>>1)^-((z-9)&1))
    }
  }
  if(ptr!==b.length)throw new Error('Invalid depth table')
  for(let i=0;i<n;i++)if(out[i]===0)out[i]=65535
  return out
}
