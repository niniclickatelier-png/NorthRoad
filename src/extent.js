// Calculate the same culling volumes as BufferGeometry before transferring
// a tile. Use JS doubles for both the box midpoint and the final radius.
export function extent(p){
  let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity
  for(let i=0;i<p.length;i+=3){
    const x=p[i],y=p[i+1],z=p[i+2]
    x0=Math.min(x0,x);y0=Math.min(y0,y);z0=Math.min(z0,z)
    x1=Math.max(x1,x);y1=Math.max(y1,y);z1=Math.max(z1,z)
  }
  const x=(x0+x1)*.5,y=(y0+y1)*.5,z=(z0+z1)*.5
  let r2=0
  for(let i=0;i<p.length;i+=3){
    const a=p[i]-x,b=p[i+1]-y,c=p[i+2]-z
    r2=Math.max(r2,a*a+b*b+c*c)
  }
  return new Float64Array([x0,y0,z0,x1,y1,z1,Math.sqrt(r2)])
}
