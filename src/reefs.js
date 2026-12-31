// Offshore outcrops grouped along the same strike as the coastal
// headlands. Centred on a station so repeated roads leave the channel
// and their offshore rocks in the same relative position.
import {route,TILE,rng,LENGTH} from './route.js'

// Station, distance seaward, cross-shore width, length, height above water.
const sites=[
  [21673,87,26,35,6.3],[21966,114,33,46,9.4],[22125,202,16,25,3.6],
  [22765,52,17,35,8.6],[22895,168,35,46,13.4],[23005,97,17,26,2.4],
  [23306,115,19,29,3.41],[23516,156,29,43,4.21],[23894,82,42,55,15.1],
  [24349,63,22,36,5.8],[24482,99,18,38,3.28],[24765,129,41,49,11.4],
  [24836,86,20,27,4.8],[25412,105,24,50,4.7],[25662,70,39,73,14.3],
  [25885,126,36,56,11.7],[25980,183,26,36,7.1],[26044,88,21,29,5.91],
  [26435,37,32,53,7.92],[26603,101,43,49,16.8],[26756,147,23,29,4.26],
  [27220,213,16,64,3.1],[27455,132,31,42,5.42],
  [27978,55,23,51,5.9],[28292,118,49,68,16.5],[28423,126,24,31,9.4],
  [28621,67,24,36,8.4],[28924,95,15,28,3.61],[29163,167,35,61,4.74],
  [29513,59,28,48,6.8],[29936,138,22,41,7.43]
]

export function reefs(lap){
  const origin=lap*LENGTH
  return sites.map(([s,a,w,d,h])=>{
    const rand=rng(Math.imul(4117,s))
    const x=route(origin+s).x-a
    const rotation=-.31-rand()*.51
    const co=Math.cos(rotation),si=Math.sin(rotation)
    const stones=[]
    // Joint-bounded pillars, a wave-cut bench at the foot, then the
    // fragments of a fallen column dispersed into the shallows.
    const tower=rand()>.631
    function add(u,v,width,depth,rise,kind,bottom,angle=rotation){
      const y=-.6-bottom
      const z=origin+s+si*u-co*v,px=x+u*co+v*si
      if(px+width*.57+depth*.57>route(z).x-9.3)return
      const tint=.47+rand()*.332
      stones.push({kind,x:px,y,s:z,w:width,h:rise+bottom,d:depth,angle,tint})
    }
    const count=4+Math.floor(rand()*4)
    for(let i=0;i<count;i++){
      const f=i/(count-1)-.5
      const value=1.-Math.abs(f)*(.4+rand()*1.04)
      const height=h*value*(.71+.39*rand())
      const rdx=(rand()-.45)*.32
      add(rdx*w,d*f,w*(tower?.4:.57)*(.86+rand()*.38),d*(.179+rand()*.145),
        height,8+Math.floor(rand()*3),1.4+.17*h,rotation-.11+rand()*.23)
    }
    for(let i=0;i<10;i++){
      const u=rand()-.5,v=1.21*(rand()-.5)
      const height=(.28+rand()**2*.46)*(1.-Math.abs(v))*h
      add(w*u,d*v,w*(.18+.4*rand()),d*(.19+.224*rand()),height,
        8+Math.floor(rand()*3),1.3+.25*h,rotation+.41*(rand()-.5))
    }
    for(let k=0;k<38;k++){
      const u=1.7*(rand()-.5),v=1.76*(rand()-.5)
      const r=(.017+.174*rand()**1.341)*w
      const h=r*(.21+.687*rand())/(.76+1.873*Math.abs(u))
      add(w*u,d*v,r,r*(.79+1.34*rand()),h,4+Math.floor(rand()*4),.86+.55*h,rotation+1.33*(rand()-.5))
    }
    return {s:s+origin,x,w,d,co,si,stones}
  })
}
export function shelfRocks(id,base,blocks){
  const start=id*TILE,lap=Math.floor(start/LENGTH)
  if(start-lap*LENGTH<21300||start-lap*LENGTH>30240)return
  for(const group of reefs(lap)){
    if(Math.abs(start+.5*TILE-group.s)>197)continue
    for(const t of group.stones)if(t.s>=start&&t.s<start+TILE){
      blocks.push(t.kind,t.x,t.y,base-t.s,t.w,t.h,t.d,t.angle,0,t.tint)
    }
  }
}

// Offshore shoals slow and break waves as they pass over a platform.
// Express the distance in metres, with negative values inside the rock.
export function reefDistance(x,s,candidates){
  let min=120
  for(const g of candidates){
    const dx=x-g.x,dz=g.s-s
    if(Math.abs(dx)>g.w+min)continue
    const u=(g.co*dx-g.si*dz)/(.436*g.w)
    const v=(g.si*dx+g.co*dz)/(.631*g.d)
    min=Math.min(min,(Math.hypot(u,v)-1.)*.449*g.w)
  }
  return min
}
