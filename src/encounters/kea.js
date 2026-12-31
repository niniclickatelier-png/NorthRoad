import {Vector3} from 'three/webgpu'
import {band,smooth,TAU,clamp,mix,mod} from '../route.js'
import {Shape,group,tint} from './shape.js'
import {plumage,wing,fan,mantle} from './plumage.js'
import {arrival,pullCycle,pulls} from './visits.js'

const draw=.022

// The shell, buckle and other belts stay fixed. Record rest positions
// once so even an interrupted tug restores the leather exactly.
export function leather(deck){
  const {x:strapX,y:biteHeight,z:biteDepth,slope}=deck.userData.grip
  const line=y=>biteDepth+(biteHeight-y)*slope
  const w=h=>draw*band(.01,biteHeight,biteHeight+.006,.126,h)
  const patches=[]
  deck.traverse(m=>{
    if(!m.geometry?.userData.strap)return
    const {position:p,normal:n}=m.geometry.attributes
    const points=[]
    for(let i=0;i<p.count;i++){
      const y=p.getY(i),z=p.getZ(i)
      if(Math.abs(p.getX(i)-strapX)>.021||Math.abs(z-line(y))>.011||y<.01||y>.126)continue
      const slope=(w(y+.0002)-w(y-.0002))/.0004
      points.push([i,z,w(y),n.getX(i),n.getY(i),n.getZ(i),slope])
    }
    if(points.length)patches.push({p,n,points})
  })
  let last=0
  const tip=new Vector3()
  return amount=>{
    if(last!==amount){
      for(const {p,n,points} of patches){
        for(const [i,z,weight,x,y,d,slope] of points){
          p.setZ(i,z+weight*amount)
          const g=y-d*amount*slope
          const k=amount?1/Math.hypot(x,g,d):1
          n.setXYZ(i,x*k,g*k,d*k)
        }
        p.needsUpdate=n.needsUpdate=true
      }
      last=amount
    }
    deck.updateMatrix()
    return tip.set(strapX+.014,biteHeight,biteDepth+.0015+amount*draw).applyMatrix4(deck.matrix)
  }
}

const {sin,cos,min,max,exp}=Math
const slate=0x515153,black=0x181715
const hook=new Vector3(-.093,-.044,0)

// Two toes forwards, two back, with the claws curled under the rear
// chrome tube. Their pivots stay still while the body shifts its weight.
function foot(parent,skin,side){
  const ankle=group(parent,.0405*side,.075,.00125*side)
  const s=new Shape()
  s.tube([[.012*side,.093,.026,.014],[.007*side,.055,.028,.011],
    [0,.033,.027,.008],[0,.013,.009,.007],[0,.006,0,.008]],slate,13,4)
  // Small overlapping scales run down the exposed part of the tarsus.
  for(let i=0;i<9;i++){
    const k=i/8
    s.oval([.003*side*k,.011+.027*k,.01+.018*k],[.008,.004,.0082],
      i%2?0x747167:0x625f5b,[.67,0,0],9,5)
  }
  for(const sign of [-1,1]){
    for(const flank of [-1,1]){
      const x=flank*.013
      const splay=flank===side?.002:0
      const toes=[[.1*x,.007,.002*sign,.004],[.45*x,.004,.007*sign,.0046],
        [.89*x,.001,(.011+splay)*sign,.0039],[x,-.006,(.012+splay)*sign,.0036],
        [x,-.012,(.011+splay)*sign,.0029]]
      s.tube(toes,slate,9)
      s.tube([toes.at(-1),[x,-.016,.009*sign,.0024],[x,-.019,.003*sign,.0013],
        [x,-.018,.001*sign,.0001]],black,8)
      for(const [a,b,c,r] of toes.slice(1,-1))s.oval([a,b,c],[r*1.17,r*1.14,r*1.05],0x616467,null,8,6)
    }
  }
  s.add(ankle,skin,0,-.075)
  return ankle
}

function face(parent,feathers,skin,cornea){
  const head=group(parent)
  head.name='Kea head'
  const face=new Shape(),bill=new Shape(),eyes=new Shape()
  mantle(face,[.004,0,0],[.057,.05,.047],[0,0,-.38],25,37,0x59462f,0xaa9260,7)
  face.add(head,feathers)
  bill.loft('y',[
    [hook.y,0,hook.x,.0002,.0002],[-.033,0,-.092,.003,.004],
    [-.021,0,-.089,.006,.007],[-.008,0,-.081,.011,.013],
    [.004,0,-.067,.018,.021],[.016,0,-.055,.021,.021],
    [.025,0,-.045,.015,.011],[.027,0,-.041,.004,.002]
  ],slate,26,5,(p,u,v)=>{
    p[3]=tint(black,slate,smooth(.05,.76,v))
    p[4]=.65+.36*sin(52*u)**2+.45*smooth(-.065,-.081,p[0])
  })
  bill.oval([-.053,.017,0],[.014,.011,.021],0x736b60,[0,0,-.45])
  const jaw=group(head,-.044,-.007)
  new Shape().loft('x',[
    [-.038,-.005,0,.002,.003],[-.033,-.008,0,.005,.007],
    [-.024,-.009,0,.009,.011],[-.002,-.005,0,.016,.017],[.014,.002,0,.004,.012]
  ],0x35373a).add(jaw,skin)
  const lids=[]
  for(const side of [-1,1]){
    bill.oval([-.063,.021,side*.0145],[.0037,.0018,.0016],black,[0,-side*.56,.35])
    const socket=[-.026,.008,side*.042]
    const r=[0,side*-.52,-.09]
    bill.oval(socket,[.014,.011,.0037],0x5e5040,r)
    bill.oval([-.027,.008,side*.043],[.01,.0097,.0037],0x211a14,r)
    eyes.oval([-.0275,.008,side*.044],[.0078,.0078,.004],0x996b38,r,22)
    eyes.oval([-.028,.008,side*.0445],[.0065,.0067,.0043],0x100e0c,r,22)
    eyes.oval([-.0316,.010,side*.0472],[.00125,.0011,.0007],0xfff9dc,r,9)
    const lid=group(head,-.028,.017,side*.046)
    new Shape().oval([0,-.009,0],[.01,.01,.006],0x503821,r).add(lid,skin)
    lids.push(lid)
  }
  eyes.add(head,cornea)
  bill.add(head,skin)
  return {head,jaw,lids}
}

function bird(parent,light){
  const feathers=plumage(light),skin=plumage(light,.62)
  const breast=group(parent)
  const s=new Shape()
  mantle(s,[0,0,0],[.135,.075,.069],[0,0,-.46],17,27,0x93734c,0x92965a,2)
  for(const side of [-1,1]){
    mantle(s,[side*.036,-.052,-.011],[.053,.029,.031],[0,0,-1.17],
      6,10,0x887242,0x777536,side)
  }
  s.add(breast,feathers)
  const neck=group(parent)
  const throat=new Shape()
  mantle(throat,[0,0,0],[.069,.057,.054],[0,0,-1.09],18,28,0x756042,0xb39c66,4)
  throat.add(neck,feathers)
  const pair=[-1,1]
  return {...face(parent,feathers,skin,plumage(light,.17)),breast,neck,tail:fan(breast,feathers),
    feet:pair.map(i=>foot(parent,skin,i)),wings:pair.map(i=>wing(breast,feathers,i))}
}

// Two distinct pulls followed by a sideways inspection of the driver.
// Keep the point of the bill on the moving leather throughout contact.
// A throttle blip can interrupt any part of the performance.
export function create({auto,light}){
  const {deck}=auto
  const pull=leather(deck)
  deck.updateMatrix()
  const perch=new Vector3(...deck.userData.rail).applyMatrix4(deck.matrix)
  perch.y+=.0095
  const root=group()
  const {head,jaw,lids,breast,neck,tail,feet,wings}=bird(root,light)
  const mouth=new Vector3()
  function pose(event){
    const age=event.age,flight=event.leaving===null?0:age-event.leaving
    const a=min(age,event.leaving??age)
    const t=max(0,a-arrival),k=mod(t,pullCycle)
    const inAir=clamp(1-a/arrival)
    const reach=band(.94,pulls[0],1.82,2.14,k)+band(2.37,pulls[1],3.32,3.66,k)
    const contact=reach*smooth(.14,0,flight)
    const tug=(.68*band(pulls[0],1.61,1.76,1.82,k)+band(pulls[1],3,3.25,3.32,k))*smooth(.075,0,flight)
    const bob=sin(age*4.6)*.002
    const land=sin(19*t)*exp(-6*t)
    const crouch=land*.026+band(0,.075,.11,.19,flight)*.017
    const wingbeat=TAU*(3.34*age+flight*.81)+.48
    const spread=max(smooth(0,.28,inAir),smooth(.112,.318,flight))
    const flutter=sin(wingbeat)*spread
    root.position.copy(perch)
    root.position.x+=inAir**1.42*3.3
    root.position.y+=inAir**1.26*1.76+flutter*.018
    root.position.z+=inAir**1.5*2.53
    if(event.offset)root.position.add(event.offset)
    root.rotation.y=-.64*smooth(0,.38,inAir)-.45*smooth(.02,.46,flight)
    for(const f of feet)f.rotation.z=spread*.971
    breast.position.set(.021-.007*contact,.129+bob-crouch-.014*contact+.009*tug,.034+.012*tug)
    breast.rotation.set(-.082*land,-.23-.17*contact,.15*contact+.37*spread+.22*land)
    for(const open of wings)open(spread,flutter*1.04-.05,-.035+.051*land+.24*spread*cos(wingbeat))
    tail.rotation.z=-.426+.048*sin(age*4.3)-.16*contact+.16*spread
    tail.rotation.y=.094*sin(age*1.84)
    const glance=band(.26,.41,.75,1,k)+band(4.38,4.55,5.33,5.5,k)
    const study=band(3.87,4.06,5.73,5.94,k)
    const look=mix(-.33+.70*glance-.053*sin(age*2.3),.17+.27*glance,study)
    const pitch=.17+.056*sin(age*3.18)+.23*glance-.14*spread-.087*study
    head.rotation.set(.067*sin(age*3)+.27*study,.061*spread+mix(look,-.93-.11*tug,contact),
      mix(pitch,-.24+.165*tug,contact),'YXZ')
    head.position.set(-.066-.026*spread-.012*study,.221-crouch+bob*1.35-.041*spread-.012*glance,.008+.011*study)
    const aim=pull(tug)
    if(contact){
      mouth.copy(hook).applyQuaternion(head.quaternion)
      head.position.lerp(aim.sub(root.position).sub(mouth),contact)
    }
    neck.position.copy(breast.position).addScaledVector(head.position,1).multiplyScalar(.5)
    neck.position.x-=.009
    neck.position.y-=.012*contact
    neck.rotation.y=mix(-.18,look,.27)+.19*contact
    jaw.rotation.z=.067+.24*reach*(1-contact)+.15*band(4.55,4.7,4.85,4.96,k)
    for(const lid of lids)lid.scale.y=max(.03,band(0,.05,.09,.14,mod(age,2.97)))
  }
  return {group:root,pose,rest:()=>pull(0)}
}
