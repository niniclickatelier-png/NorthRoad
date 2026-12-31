// Area-weighted vertex normals. Keep this pass in the terrain worker to
// avoid a synchronous scan of several hundred thousand indices on arrival.
export function normals({p,idx}){
  const n=new Float32Array(p.length)
  for(let i=0;i<idx.length;i+=3){
    const a=3*idx[i],b=3*idx[i+1],c=3*idx[i+2]
    const x=p[c]-p[b],y=p[c+1]-p[b+1],z=p[c+2]-p[b+2]
    const u=p[a]-p[b],v=p[a+1]-p[b+1],w=p[a+2]-p[b+2]
    const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u
    n[a]+=nx;n[b]+=nx;n[c]+=nx
    n[a+1]+=ny;n[b+1]+=ny;n[c+1]+=ny
    n[a+2]+=nz;n[b+2]+=nz;n[c+2]+=nz
  }
  for(let i=0;i<n.length;i+=3){
    const x=n[i],y=n[i+1],z=n[i+2]
    const s=1/(Math.sqrt(x*x+y*y+z*z)||1)
    n[i]=x*s;n[i+1]=y*s;n[i+2]=z*s
  }
  return n
}
