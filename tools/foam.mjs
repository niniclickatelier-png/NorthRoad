// A periodic foam raft. Broad lines of entrained air collect along the
// boundaries of smaller eddies. Advect the boundaries as well as the
// centres to avoid a hard, hexagonal pattern. The channels record
// broken film, bubble wall density and the larger turbulent field.
import sharp from 'sharp'
import {smooth,hash,clamp,mix} from '../src/math.js'
const size=1024
const out=Buffer.alloc(size*size*3)
function wrap(i,n){return i-n*Math.floor(i/n)}
function texture(n,salt){
  const a=new Float32Array(n*n)
  for(let j=0;j<a.length;j++)a[j]=hash(j+salt)
  return (x,y)=>{
    const u=wrap(x*n,n),v=wrap(y*n,n),i=u|0,j=v|0
    const k=(i+1)%n,l=(j+1)%n
    const tx=smooth(0,1,u-i),ty=smooth(0,1,v-j)
    return mix(mix(a[i+j*n],a[k+j*n],tx),mix(a[i+l*n],a[k+l*n],tx),ty)
  }
}
function eddies(n,salt){
  const x0=[],y0=[],weight=[]
  for(let i=0;i<n*n;i++){
    x0.push(hash(i+salt));y0.push(hash(i+salt+7451))
    weight.push(.25+.65*hash(i+salt+27161))
  }
  return(x,y)=>{
    const u=wrap(x*n,n),v=wrap(y*n,n)
    let first=10,second=10,w=0
    for(let j=(v|0)-1;j<=(v|0)+1;j++)for(let i=(u|0)-1;i<=(u|0)+1;i++){
      const k=wrap(i,n)+n*wrap(j,n)
      const d=(u-i-x0[k])**2+(v-j-y0[k])**2
      if(d<first){second=first;first=d;w=weight[k]}
      else if(d<second)second=d
    }
    return w*(1.-smooth(.024,.37,Math.sqrt(second)-Math.sqrt(first)))
  }
}
const [a,b,c,d,e,f]=[5,12,35,73,177,485].map((n,i)=>texture(n,i*21947))
const [big,small,bubbles]=[14,36,86].map((n,i)=>eddies(n,i*9835+23810))
function warp(u,v){
  return .103*a(u,v)+.035*b(u,v)+.014*c(u,v)+.0051*d(u,v)+.00152*e(u,v)
}
for(let i=0;i<size*size;i++){
  const u=(i%size)/size,v=(i/size|0)/size
  const x=u+warp(u,v),y=v+warp(v,.5-u)
  const swirl=.53*a(x+.53,y)+.29*b(y,x)+.18*c(x,y)
  const lace=big(x,y),beads=small(x,y),fizz=bubbles(x,y)
  const foam=.51*lace+.325*beads+.329*fizz
  const salt=.45*d(u,v)+.32*e(u,v)+.23*f(u,v)
  const film=clamp(.4*swirl+.98*foam+.652*salt-.211)
  out[i*3]=255*smooth(.127,.925,film)
  out[i*3+1]=255*clamp(foam*1.21+.569*salt-.18)
  out[i*3+2]=255*clamp(.71*swirl+foam*.327+.311*(salt-.42))
}
await sharp(out,{raw:{width:size,height:size,channels:3}}).webp({quality:95}).toFile('public/textures/foam.webp')
