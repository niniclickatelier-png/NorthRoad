// Tiny unindexed batches for the independent loading worker. Deliberate
// splits at face boundaries also give the wireframe its barycentrics.
export const stride=12
export const surface=Object.freeze({
  rock:0,paint:1,chrome:2,glass:3,tyre:4,hide:5,road:6,line:7,grass:8,
  water:9,fir:10,snow:11,tail:12,plate:13,occlusion:14,stone:15,wood:16,verge:17,range:18,spray:19,leaf:20,tuft:21,bank:22,boulder:23,blades:24
})
export const normalize=([x,y,z])=>{
  const d=Math.hypot(x,y,z)||1
  return [x/d,y/d,z/d]
}
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
export function cross(a,b){
  return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
}
const uv0=[0,0],uv1=[1,0],uv2=[1,1],uv3=[0,1]
// Advance one piece per exposure while the preceding era is on screen.
// A seek can finish the same job in place without repeating any uploads.
export function assembly(steps){
  let result
  function step(){
    if(!result?.done)result=steps.next()
    return result.done
  }
  function finish(){
    while(!step()){ /* drain the remaining pieces */ }
    return result.value
  }
  return {step,finish}
}

export class Batch{
  constructor(map=p=>p){
    this.map=map
    this.data=new Float32Array(4096)
    this.cursor=0
  }
  reset(){this.cursor=0}
  get triangles(){return this.cursor/(3*stride)}
  get values(){return this.data.subarray(0,this.cursor)}
  vertex(p,n,col,material,uv){
    let i=this.cursor
    this.cursor+=stride
    if(this.cursor>this.data.length){
      const larger=new Float32Array(this.data.length*2)
      larger.set(this.data)
      this.data=larger
    }
    const a=this.data
    a[i++]=p[0];a[i++]=p[1];a[i++]=p[2]
    a[i++]=n[0];a[i++]=n[1];a[i++]=n[2]
    a[i++]=((col>>16)&255)/255;a[i++]=((col>>8)&255)/255;a[i++]=(col&255)/255
    a[i++]=material;a[i++]=uv[0];a[i]=uv[1]
  }
  tri(col,material,a,b,c,ta=uv0,tb=uv1,tc=uv2){
    const A=this.map(a),B=this.map(b),C=this.map(c)
    const normal=normalize(cross(sub(B,A),sub(C,A)))
    this.vertex(A,normal,col,material,ta)
    this.vertex(B,normal,col,material,tb)
    this.vertex(C,normal,col,material,tc)
  }
  quad(col,material,a,b,c,d,ta=uv0,tb=uv1,tc=uv2,td=uv3){
    this.tri(col,material,a,b,c,ta,tb,tc)
    this.tri(col,material,a,c,d,ta,tc,td)
  }
  // Only the three visible sides are needed on the locked chase camera.
  box(col,material,x,y,z,w,h,d,closed=false){
    const a=x-w/2,b=x+w/2,c=y-h/2,e=y+h/2,f=z-d/2,g=z+d/2
    this.quad(col,material,[a,c,g],[b,c,g],[b,e,g],[a,e,g])
    this.quad(col,material,[b,c,g],[b,c,f],[b,e,f],[b,e,g])
    this.quad(col,material,[a,e,g],[b,e,g],[b,e,f],[a,e,f])
    if(closed){
      this.quad(col,material,[a,c,f],[a,c,g],[a,e,g],[a,e,f])
      this.quad(col,material,[a,c,f],[b,c,f],[b,c,g],[a,c,g])
      this.quad(col,material,[b,c,f],[a,c,f],[a,e,f],[b,e,f])
    }
  }
  bytes(){return this.values}
}
