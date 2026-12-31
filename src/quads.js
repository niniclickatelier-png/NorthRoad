// Tile-local bounds of regular terrain and water grids. Descriptors for
// 8 × 16 cells fit an exact float32 integer, as do the original indices.
// A final partial block simply gets a smaller width or height.
export function quads(p,base,cols,rows,pad=0,out=[]){
  for(let j=0;j<rows;j+=16)for(let i=0;i<cols-1;i+=8){
    const nx=Math.min(8,cols-i-1),ny=Math.min(16,rows-j)
    const start=base+j*cols+i
    let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity
    for(let y=0;y<=ny;y++){
      let k=3*(start+y*cols)
      for(let x=0;x<=nx;x++,k+=3){
        lx=Math.min(lx,p[k]);ly=Math.min(ly,p[k+1]);lz=Math.min(lz,p[k+2])
        hx=Math.max(hx,p[k]);hy=Math.max(hy,p[k+1]);hz=Math.max(hz,p[k+2])
      }
    }
    out.push((lx+hx)*.5,(ly+hy)*.5,(lz+hz)*.5,start,
      (hx-lx)*.5+.028,(hy-ly)*.5+pad+.028,(hz-lz)*.5+.028,
      cols*128+(ny-1)*8+nx-1)
  }
  return out
}
