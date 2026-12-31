// Two surface masks follow the positions of individual crowns. R measures
// ground contact, G stores undergrowth density for short directional shade.
import {TILE} from './route.js'
export const SOIL_W=512,SOIL_H=960,SPAN=80,PAGES=4
export function imprint(stamps,width=SOIL_W,height=SOIL_H){
  const data=new Uint8Array(width*height*2)
  const sx=width/SPAN,sy=height/TILE
  for(let i=0;i<stamps.length;i+=4){
    const u=width*.5+stamps[i]*sx-.5
    const v=stamps[i+1]*sy-.5
    const r=Math.min(4.3,stamps[i+2])
    const seed=stamps[i+3]
    const rx=.68+sx*r,ry=.68+sy*r
    const l=Math.max(0,Math.floor(u-rx)),t=Math.max(0,Math.floor(v-ry))
    const rr=Math.min(width-1,Math.ceil(u+rx)),b=Math.min(height-1,Math.ceil(v+ry))
    for(let y=t;y<=b;y++){
      const dy=(y-v)/ry
      let k=(y*width+l)*2
      for(let x=l;x<=rr;x++,k+=2){
        const dx=(x-u)/rx
        const a=1-dx*dx-dy*dy
        if(a<0)continue
        const w=a*a*seed
        data[k]=Math.round(data[k]+(255-data[k])*w)
        data[k+1]=Math.round(data[k+1]+(255-data[k+1])*a*seed*Math.min(1,r*1.731))
      }
    }
  }
  return data
}
