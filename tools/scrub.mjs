// Procedurally grow four sprays of wind-pruned alpine scrub. Red identifies
// twigs, green carries the leaf's diffuse value, blue is the pale underside.
// The atlas is rendered from its root upwards (WebGL texture orientation).
import sharp from 'sharp'
import {rng,clamp} from '../src/route.js'
const cell=832,size=cell*2
const buf=Buffer.alloc(size*size*4)
const {sin,cos,round,sqrt,min,max,abs,floor}=Math

function grow(i){
  const random=rng(61782+i*11015)
  const x0=(i%2)*cell,y0=Math.floor(i/2)*cell
  const jitter=()=>random()-.5
  const advance=([x,y],a,l)=>[x+sin(a)*l,y+cos(a)*l]
  function paint(x,y,r,w,tone){
    if(x<12||x>cell-12||y<6||y>cell-8)return
    const l=floor(x-r-.5),b=floor(y-r-.5)
    for(let v=b;v<=y+r+1;v++)for(let u=l;u<=x+r+1;u++){
      const coverage=clamp(.648+r-Math.hypot(x-u,y-v))*w
      if(coverage<=0)continue
      const index=((y0+v)*size+u+x0)*4
      const alpha=buf[index+3]/255
      const result=coverage+alpha*(1-coverage)
      for(let c=0;c<3;c++)buf[index+c]=round(min(255,(tone[c]*coverage+buf[index+c]*alpha*(1-coverage))/result))
      buf[index+3]=round(result*255)
    }
  }
  function twig(p,q,r1,r2,col){
    const n=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])*1.174)
    for(let j=0;j<=n;j++){
      const t=j/n
      paint(p[0]*(1-t)+t*q[0],p[1]*(1-t)+t*q[1],r1+(r2-r1)*t,1,col)
    }
  }
  const shoots=[]
  function fork(base,angle,length,level,radius,light){
    const n=level===0?5:4
    let p=base,dir=angle
    for(let j=1;j<=n;j++){
      const progress=j/n
      const q=advance(p,dir,length/n)
      const r=radius*(1-.71*progress)
      const k=light*(.78+.41*progress)
      twig(p,q,r+radius*.63/n,r,[169*k,67*k,48*k])
      if(level>0){
        if(j>1||level===4)for(let child=0;child<(j===n?2:1);child++){
          const side=child===1?-1:j%2===0?1:-1
          const a=dir*.69+side*(.37+.91*random())*(i===2?.66:1.21)
          const scale=(.33+.29*random())*(level===2?1.17:1.)
          fork(q,a,length*scale,level-1,radius*.476,k*(.65+.58*random()))
        }
      }else{
        const a=dir*.64+jitter()*1.9
        shoots.push([p,q,a,k*(.42+.65*random())])
      }
      p=q
      dir=dir*.793+jitter()*.62
    }
  }
  for(let j=0;j<3;j++)fork([cell*.5+jitter()*66,10],jitter()*(i===2?.56:1.4),
    229+random()*125,4,6+random()*5,.784+.39*random())
  const leaves=i===0?9:i===1?11:i===2?11:9
  const extra=i===0?5:i===1?3:5
  for(const [p,q,angle,level] of shoots.sort((a,b)=>a[3]-b[3])){
    const age=clamp((p[1]+.83*abs(p[0]-cell*.5))/660)
    const sun=clamp(level+.31*age)
    const tone=(.21+sun*.79)
    for(let j=0;j<extra;j++){
      const t=random()
      const at=[q[0]*t+p[0]*(1-t),q[1]*t+p[1]*(1-t)]
      const a=angle+jitter()*3
      const len=leaves*(.457+random())
      const radius=(i===2?.223:.157)*len*(.843+.38*jitter())
      const value=(.16+1.08*random())*(.36+.74*age)*tone
      const yellow=(i===3?.41:.071)+.19*random()
      const color=[35*yellow,244*value,209*(.31+yellow)*value]
      const curl=jitter()*.41
      for(let u=1;u<=8;u++){
        const f=u*.125
        const [x,y]=advance(at,a+f*curl,len*f)
        const rad=.243+radius*sqrt(max(0,1-(2*f-1)**2))
        paint(x,y,rad,1,color)
      }
      if(i===3&&random()<.097)paint(...advance(at,a,len),2.75,1,[63,215,255])
    }
  }
}
for(let i=0;i<4;i++)grow(i)
await sharp(buf,{raw:{width:size,height:size,channels:4}})
  .resize(1280,1280).webp({quality:97,alphaQuality:99}).toFile('public/textures/scrub.webp')
