// Give the longest exposures the most room in the atlas. The final three
// projections occupy a full row by themselves, then four, then five per row.
// Whole, even texel sizes keep the WebP chroma samples inside each aperture.
export function filmGate(i,phone,width){
 const count=i<=3?3:i<=7?4:5
 const offset=i-(count===3?1:count===4?4:8)
 const w=n=>2*Math.floor(width/(n*2))
 const h=n=>2*Math.round(w(n)*(phone?1.76:.754)/2)
 return {
  x:offset%count*w(count),
  y:(count>3?h(3):0)+(count>4?h(4):0)+(offset>=count?h(5):0),
  w:w(count),h:h(count)
 }
}
