import {normals} from '../normals.js'
import {Shape} from '../encounters/shape.js'

// Share the wardrobe vertices and sample alternating rings for distant
// lenses and the shadow pass.
export class Sculpt extends Shape{
  coarse=[]
  patch(cols,rows,loop,sample,reverse){
    const base=this.p.length/3,stride=cols+Number(!loop)
    const width=Math.min(cols,Math.max(3,Math.ceil(cols/2)))
    const height=Math.ceil(rows/2)
    const column=j=>Math.round(j*cols/width)%stride
    for(let i=0;i<height;i++){
      const row=base+Math.round(i*rows/height)*stride
      const step=base+Math.round((i+1)*rows/height)*stride-row
      for(let j=0;j<width;j++){
        const a=row+column(j),b=row+column(j+1)
        const u=reverse?b:a,v=reverse?a:b
        this.coarse.push(u,v,u+step,v,v+step,u+step)
      }
    }
    return super.patch(cols,rows,loop,sample,reverse)
  }
  pack(){
    const p=new Float32Array(this.p),c=new Float32Array(this.c)
    const count=this.coarse.length
    const idx=new (p.length/3>65535?Uint32Array:Uint16Array)(count+this.indices.length)
    idx.set(this.coarse)
    idx.set(this.indices,count)
    const n=normals({p,idx:idx.subarray(count)})
    return {p,c,n,idx,count}
  }
}
