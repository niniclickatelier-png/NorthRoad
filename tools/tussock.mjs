// Chionochloa. Rasterise a full tuft of curved leaf blades into each
// slot of the existing atlas. R stores age, G the light reaching the
// leaf through its neighbours and B the strength of seed-head glints.
import {rng,clamp,smooth,mix} from '../src/route.js'
import sharp from 'sharp'
import fs from 'node:fs/promises'
const N=1024,W=512
async function tuft(id){
  const random=rng(380135+id*338)
  const stems=[],depth=new Float32Array(N*N).fill(-50),shadow=new Float32Array(N*N).fill(-50)
  const a=Buffer.alloc(N*N*4)
  const blades=[1370,1180,1040,1620][id],reed=[.016,.003,.058,.008][id]
  const broad=[.714,.674,.81,.577][id],bow=[.31,.469,.517,.39][id]
  // Blades emerge in sheaves. The oldest droop in a skirt around
  // the base, with older leaves below each new flowering culm.
  const bundles=Array.from({length:112},()=>{
    const angle=random()*2*Math.PI
    return [angle,Math.sqrt(random()),random(),random(),random()]
  })
  for(let k=0;k<blades;k++){
    const [angle,outer,thick,colour,reach]=bundles[k%bundles.length]
    const phase=angle+(random()-.5)*.565
    const c=Math.cos(phase),s=Math.sin(phase)
    const radius=(outer+random()*.19)*.148
    const flower=random()<reed
    const dry=clamp(.178+.61*colour+.29*outer-.22*random()-.076*(id%2))
    const age=clamp(.23*random()+.67*outer+.261*dry-.35*flower)
    const span=(.63+.31*reach+.177*random())*(flower?.944:.899)
    const shoot=span*(1.46-.75*age)
    const flex=span*(.51+.72*age+random()*.35)
    const root=(.01+random()*.038)*radius
    const kink=.042*(2*random()-1)
    const side=(.17+.68*thick+random()*.47)*broad
    const spec=.41+.59*random()
    const slope=(random()-.5)*.15+.02
    const curve=t=>{
      const r=radius+(.06+.04*random())*.002*t+bow*(.33+.36*age)*flex*t+
        (.128+.11*age)*flex*t*t
      const bend=kink*t*t
      const x=c*r+.145*t*t+s*bend+slope*t
      const z=s*r-c*bend
      const y=root+shoot*t*(1.-age*.62*t)-.18*age*t**4
      return {x,y,z}
    }
    const n=25
    let last=curve(0)
    const sideLight=Math.max(.01,.61*c+.42+.46*random())
    for(let j=1;j<=n;j++){
      const t=j/n,p=curve(t)
      const w=side*(1.86-.46*t)*(1.-.961*t**3)
      const light=spec*(.36+.45*sideLight+.21*t)+.102*Math.cos(k+.32*j)
      stems.push([last,p,w,dry,light,.059+.37*sideLight*t])
      if(flower&&j>19){
        const dir=(j%2?.05:-.05)*(.24+random()*.53)
        const end={x:p.x+dir,y:p.y+.021+random()*.037,z:p.z+.01}
        stems.push([last,end,side*.57,.51+dry*.47,.913*light,.8])
        stems.push([end,{x:end.x+.003,y:end.y+.008,z:end.z},1.18,.81,.897,.914])
      }
      last=p
    }
  }
  const width=Math.max(...stems.map(l=>Math.abs(l[1].x)))*2.115
  const height=Math.max(...stems.map(l=>l[1].y))*1.04
  const vertex=({x,y,z},sun)=>sun?[(.68*x-.68*y)*N*.57+N*.64,(z*.82-.19*x-.19*y)*N*.592+N*.64,.68*x+.655*y+.284*z]:
    [N*(.5+x/width),N*(.992-y/height),z]
  for(const sun of [true,false]){
    const buffer=sun?shadow:depth
    for(const [initial,end,r,dry,light,sp] of stems){
      const u=vertex(initial,sun),v=vertex(end,sun)
      const dx=v[0]-u[0],dy=v[1]-u[1],dz=v[2]-u[2]
      const count=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))*1.08)
      for(let i=0;i<=count;i++){
        const t=i/count,x=u[0]+t*dx,y=u[1]+t*dy,z=u[2]+t*dz
        let g=light,b=sp
        if(!sun){
          const point={x:mix(initial.x,end.x,t),y:mix(initial.y,end.y,t),z}
          const pp=vertex(point,true)
          const k=Math.round(pp[0])+Math.round(pp[1])*N
          const penumbra=(shadow[k]-.018>pp[2]?1:0)+(shadow[k+3*N]-.018>pp[2]?1:0)+(shadow[k-2]-.018>pp[2]?1:0)
          const lightPenetration=1.-penumbra*.189
          const h=1.-y/N
          g=clamp((.02+.523*light+.367*h)*lightPenetration)
          b=clamp(b*lightPenetration)
        }
        const radius=(sun?.49:.55)+r
        for(let yy=Math.ceil(y-radius);yy<=y+radius;yy++)for(let xx=Math.ceil(x-radius);xx<=x+radius;xx++){
          if(xx<0||yy<0||xx>=N||yy>=N)continue
          const q=yy*N+xx
          if(buffer[q]>z)continue
          const d2=(xx-x)**2+(yy-y)**2
          if(d2>radius*radius)continue
          buffer[q]=z
          if(sun)continue
          const Q=q*4
          a[Q]=dry*255
          a[Q+1]=g*255
          a[Q+2]=b*255
          a[Q+3]=Math.max(a[Q+3],255*clamp(radius-Math.sqrt(d2)))
        }
      }
    }
  }
  const raw=await sharp(a,{raw:{width:N,height:N,channels:4}}).resize(W-14,W-14).raw().toBuffer()
  // Preserve a fine leaf's fractional coverage through the mip chain.
  for(let k=3;k<raw.length;k+=4)raw[k]=Math.round(255*(raw[k]/255)**.775)
  return sharp(raw,{raw:{width:W-14,height:W-14,channels:4}}).png().toBuffer()
}
const source=process.argv[3]||'public/textures/flora.webp'
const buffer=await fs.readFile(source)
const canopy=await sharp(buffer).extract({left:0,top:W,width:4*W,height:W}).png().toBuffer()
const layers=[{input:canopy,left:0,top:W}]
for(let i=0;i<4;i++)layers.push({input:await tuft(i),left:i*W+7,top:7})
await sharp({create:{width:4*W,height:2*W,channels:4,background:'#00000000'}})
  .composite(layers).webp({quality:96,alphaQuality:99}).toFile(process.argv[2]||source)
