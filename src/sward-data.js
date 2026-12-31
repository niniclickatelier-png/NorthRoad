// Surface samples in the first strip of pasture. Each carries a tangent
// plane, stem height, water availability and rotation in one packed word.
import {TILE,LENGTH,rng,noise,smooth,mod,clamp} from './route.js'

const step=.4
const cols=47,rows=TILE/step
export const PATCHES=2*cols*rows

export function swardData(id,ground){
  const {uv,p,veil,state,verge}=ground
  const start=TILE*id,mid=mod(start+TILE*.5,LENGTH)
  if(mid>=10940+TILE*.5&&mid<=31560-TILE*.5)return new Uint32Array()
  const words=new Uint32Array(PATCHES*4),values=new Float32Array(words.buffer)
  let width=1,count=0
  while(uv[2*width+1]===uv[1])width++
  const last=p.length/(width*3)-1
  const random=rng(Math.imul(id,7317541)+45602)
  const tilt=n=>Math.round(31.5+31.5*clamp(n,-1,1))
  for(let j=0;j<rows;j++){
    const station=mod(start+j*step,LENGTH)
    if(station>10940&&station<31560)continue
    for(let side=-1;side<=1;side+=2){
      let col=width>>1
      for(let i=0;i<cols;i++){
        const off=side*(4.18+(i+.12+.76*random())*step)
        const s=(j+.12+.76*random())*step
        if(side<0)while(uv[col*2]>off)col--
        else while(uv[(col+1)*2]<off)col++
        const row=Math.floor(s/TILE*last)
        const a=row*width+col,b=a+1,c=a+width,d=c+1
        const u=(off-uv[2*a])/(uv[2*b]-uv[2*a])
        const v=s/TILE*last-row
        const first=u+v<=1
        const k=first?a:d
        const weight=first?1-u-v:u+v-1
        const ub=first?u:1-v,vc=first?v:1-u
        const sample=(data,n,m)=>weight*data[n*k+m]+ub*data[n*b+m]+vc*data[n*c+m]
        if(Math.abs(off)<sample(verge,1,0)+.24*random())continue
        const rules=sample(veil,4,3)/255
        if(rules<.02||sample(state,4,3)>.09||sample(state,4,0)>.39)continue
        const groundX=sample(p,3,0),groundY=sample(p,3,1)
        const fall=first?a:c
        const grade=(p[3*fall+4]-p[3*fall+1])/(p[3*fall+3]-p[3*fall])
        const edge=first?a:b
        const slope=(p[3*edge+1]-p[3*(edge+width)+1]-
          grade*(p[3*edge]-p[3*(edge+width)]))*last/TILE
        if(!(Math.abs(grade)<.58&&Math.abs(slope)<.58))continue
        const moisture=sample(veil,4,2)/255
        const gravel=sample(veil,4,0)/255
        const g=noise(groundX*.484,(s+start)*.624)
        const wind=noise(.068*groundX-.051*(s+start),.114*(s+start))
        const cover=.46*g+.26*wind+.28*moisture-.77*gravel
        const height=(.179+.36*random()+.46*smooth(.16,.66,cover))*rules*
          smooth(.025,.338,cover+.21*random())
        if(height<.134)continue
        const tint=clamp(.56*moisture+.204*g+.198*random()+.186*wind-.09)
        const idx=4*count++
        values[idx]=groundX
        values[idx+1]=groundY
        values[idx+2]=-s
        words[idx+3]=tilt(grade)|(tilt(slope)<<6)|(Math.round(height*63)<<12)|
          (Math.round(tint*31)<<18)|(Math.floor(random()*512)<<23)
      }
    }
  }
  return words.slice(0,count*4)
}
