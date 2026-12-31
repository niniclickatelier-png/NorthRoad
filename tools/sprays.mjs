// Construct three reusable needle clusters with different rhythms and silhouettes.
// Alpha carries sub-pixel needles, RGB identifies wood (R) / needles (G) / sun (B).
import sharp from 'sharp'
import {pineBark} from './woodland.mjs'
import {rng,clamp} from '../src/route.js'
const size=1536, half=size/2
const buffer=Buffer.alloc(size*size*4)
function twig(a,b,girth,base,tip){
  const [x,y]=a,dx=b[0]-x,dy=b[1]-y,r=Math.hypot(dx,dy)
  if(!r)return
  const n=Math.ceil(r*1.51)
  for(let j=0;j<=n;j++){
    const t=j/n,xx=x+t*dx,yy=y+t*dy,w=girth*(1-.84*t)
    const l=Math.floor(xx-w),h=Math.ceil(xx+w),v=Math.floor(yy-w),d=Math.ceil(yy+w)
    for(let i=l;i<=h;i++)for(let k=v;k<=d;k++){
      const alpha=clamp(.73+w-Math.sqrt((xx-i)**2+(yy-k)**2))
      if(!alpha||i<0||k<0||i>=size||k>=size)continue
      const idx=(i+k*size)*4
      for(let z=0;z<3;z++)buffer[idx+z]=Math.min(255,Math.round(buffer[idx+z]*(1-alpha)+(base[z]+t*(tip[z]-base[z]))*alpha))
      buffer[idx+3]=Math.round(255-(255-buffer[idx+3])*(1-alpha))
    }
  }
}
function spray(type){
  const roll=rng(78211*type+848)
  const x=half*(.5+type%2),y=half*(.03+Math.floor(type*.5))
  const center=t=>[x+Math.sin(t*5)*11+t*t*(type===2?81:-29),y+t*half*.882]
  const along=(p,a,l)=>[p[0]+Math.sin(a)*l,p[1]+Math.cos(a)*l]
  const wood=[128,23,0]
  const shoot=(p,a,length,w,shade)=>{
    const q=along(p,a,length)
    twig(p,q,w,wood,[80,94,10])
    const n=length*(type===1?.44:1.18)
    for(let k=0;k<n;k++){
      const t=roll()
      const dir=a+(roll()>.5?1:-1)*(.14+.88*roll())*(1-.3*t)
      const l=(.24+.67*roll())*(1-.19*t)*(type===1?46:type===2?21:26)
      const start=along(p,a,length*t)
      const colour=shade*(.55+.45*roll())*(.73+.27*t)
      twig(start,along(start,dir,l),.95+roll()*.9,[17,109*colour,29],[61,255*colour,111*colour])
    }
  }
  const n=type===1?15:22
  for(let i=0;i<24;i++)twig(center(i/24),center((i+1)/24),7.1*(1-i/29),wood,[141,36,11])
  for(let i=0;i<n;i++){
    const t=(i+roll())/(n+1)*.955+.038
    const base=center(t),side=i%2===0?-1:1,dir=side*(.77+roll()*.53)
    const len=(.97-.62*t)*(.67+.43*roll())*269
    const end=along(base,dir,len)
    twig(base,end,2.8,[111,46,3],[86,101,17])
    for(let j=0;j<13;j++){
      const h=(j+roll())/14
      if(type===1&&roll()<.22)continue
      const at=along(base,dir,h*len)
      const angle=dir+side*(j%2===0?.45:-.73)*(.64+.53*roll())-.21*side
      const length=(.36+.46*roll())*(1-h*.39)*Math.min(119,len*.61)
      shoot(at,angle,length,1.58,.51+.43*h+roll()*.16)
    }
    shoot(end,dir-.31*side,Math.min(43,len*.41),1.27,1)
  }
  for(let j=0;j<47;j++){
    const t=.069+.93*roll()
    shoot(center(t),(roll()-.5)*1.53,29+43*roll(),1.1,.48+.55*t)
  }
}
for(let i=0;i<3;i++)spray(i)
const bark=await pineBark(half)
await sharp(buffer,{raw:{width:size,height:size,channels:4}})
  .composite([{input:bark,top:half,left:half}])
  .webp({quality:94,alphaQuality:98}).toFile('public/textures/sprays.webp')
