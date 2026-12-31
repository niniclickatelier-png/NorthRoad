import {pixels,project,road,roll,alpine,spur,gate,focal} from './bend.js'
import {ease,limit} from './timeline.js'
import {outline} from './sprite.js'

export function framing(w,h){
  const lens=pixels(w,h)
  const scale=lens[2]/focal
  return {lens,scale,
    u:x=>.5*w+(x-.5)*gate*scale,
    v:y=>.5*h+(y-.5)*scale,
    point:(s,x,y)=>project(road(s,x,y),lens)}
}
export function phosphor(c,t,motion){
  const {width:w,height:h}=c.canvas
  const {scale,u,v,point}=framing(w,h)
  c.fillStyle='#000'
  c.fillRect(0,0,w,h)
  const spread=ease(1.48,3.65,t)
  const flight=ease(1.42,2.25,t)
  const dot=point(208,0,0)
  const x=w/2+(dot[0]-w/2)*flight,y=h/2+(dot[1]-h/2)*flight
  const thickness=Math.max(1.18,scale/558)
  if(t<3.2){
    c.fillStyle='#fff'
    c.beginPath();c.arc(x,y,Math.max(.01,5*ease(3.2,2.2,t)),0,Math.PI*2);c.fill()
  }
  if(!spread)return
  c.lineJoin='round'
  c.lineCap='round'
  const path=(ps)=>{
    c.moveTo(...ps[0].slice(0,2))
    for(const p of ps.slice(1))c.lineTo(p[0],p[1])
  }
  const ink=(opacity,size=1)=>{
    c.lineWidth=thickness*size*3.7
    c.strokeStyle='rgba(188,233,255,'+.095*opacity+')'
    c.stroke()
    c.lineWidth=thickness*size
    c.strokeStyle='rgba(246,253,255,'+opacity+')'
    c.stroke()
  }
  const range=1/(.004+.111*spread)-13.2
  c.beginPath()
  for(const side of [-1,1]){
    const track=[]
    for(let z=210;z>range;z-=Math.max(1,z*.075)){
      const p=point(z,3.25*side)
      track.push(p)
    }
    track.push(point(range,3.25*side))
    path(track)
  }
  ink(.89)
  // Fastening pairs of delineators to the diverging white lines signals
  // forward motion before any surface or mountain has appeared.
  c.beginPath()
  for(let i=0;i<17;i++){
    const z=roll(i*12-motion,204)-7
    if(z<range)continue
    for(const side of [-1,1]){
      const bottom=point(z,side*3.93,0),tip=point(z,side*3.93,1.25)
      path([bottom,tip,point(z,side*4.05,1.25),point(z,side*4.05,0),bottom])
    }
  }
  ink(ease(2.6,4,t),1.9)
  c.beginPath()
  for(let i=0;i<19;i++){
    const z=roll(i*12-motion,228)-7
    if(z>range)path([point(z,0),point(z+3,0)])
  }
  ink(ease(3.45,4.8,t),1.42)
  if(t>5.1){
    const progress=limit((t-5.1)/3.5)
    c.beginPath()
    for(const points of [alpine.slice(14),spur]){
      const n=1+Math.ceil(progress*(points.length-1))
      path(points.slice(0,n).map(([a,b])=>[u(a),v(b)]))
    }
    path([[u(.491),v(.413)],[u(.493+progress*.66),v(.413)]])
    ink(ease(5.1,6.7,t)*.7,.94)
    c.beginPath()
    for(let n=0;n<4;n++)path([[u(.545+n*.062),v(.423+n*.009)],[u(.58+n*.1),v(.423+n*.009)]])
    ink(.42*ease(8,10,t),.76)
  }
  const build=ease(8.3,11.55,t)
  if(build){
    const width=.346*scale,px=u(.333),py=v(.55)
    if(build>.22){
      c.fillStyle='#000'
      c.beginPath()
      path([[0,.77],[.2,.43],[.31,.14],[.43,0],[.74,0],[.99,.39],[.96,.7],[.86,.92],[.06,.92]].map(([a,b])=>[px+width*a,py+width*b]))
      c.fill()
    }
    c.strokeStyle='#f3fbff'
    c.lineWidth=thickness*1.24
    outline(c,px,py,width,build)
  }
}
