// A single camera and a single left-hand bend. The sprite road, the
// faceted 3D road and the final WebGPU shot use the same metre scale.
import {frame,LANE} from '../route.js'
import {sealHeight} from '../road-profile.js'
import {stance} from '../stance.js'
import {limit} from './timeline.js'

export const station=6340
const start=frame(station)
const {cos,sin,hypot,tan,atan,PI}=Math
const cx=cos(start.yaw),sx=sin(start.yaw)
export const lens={back:9.23,height:2.65,side:1.43,aim:.45,tilt:.065,fov:36}
const {back,height,side,aim,tilt}=lens
export const gate=16/9
const mm=PI/360
const x=side-aim,y=back*tilt
const base=hypot(x,back),dist=hypot(base,y)
export const right=[back/base,0,-x/base],up=[-x*y/(base*dist),base/dist,-back*y/(base*dist)],axis=[-x/dist,-y/dist,-back/dist]
export const centre=[side,height,back]
export const focal=.5/tan(lens.fov*mm)
export function shot(aspect=gate){
  return {...lens,fov:atan(.5/focus(aspect))/mm}
}
export function focus(aspect){
  return focal*Math.min(1,Math.sqrt(aspect/1.28))
}
export function pixels(w,h){
  const f=focus(w/h)*h
  return [w*.5,h*.5,f]
}
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export function project(p,[mx,my,f]){
  const v=[p[0]-side,p[1]-height,p[2]-back],d=dot(v,axis)
  return [mx+f*dot(v,right)/d,my-f*dot(v,up)/d,d]
}
// Art direction for the skyline is measured in the 16:9 negative. Points
// on it can be turned back into positions on a ridge in world space.
export function unproject(u,v,d){
  const x=(u-.5)*gate/focal,y=(.5-v)/focal
  return centre.map((o,i)=>o+d*(axis[i]+right[i]*x+up[i]*y))
}

// Cache the lake survey once. Beyond this the mountains are the skyline.
const step=2,steps=281
const samples=Array.from({length:steps},(_,i)=>frame(station+i*step-20))
export function road(s,offset=0,rise=0){
  const t=limit((s+20)/step,0,steps-1.00001)
  const i=Math.floor(t),p=t-i
  const a=samples[i],b=samples[i+1]
  const x=a.x-start.x+(b.x-a.x)*p+offset-LANE
  const y=a.h-start.h+(b.h-a.h)*p+sealHeight(offset)+rise
  return [cx*x+sx*s,y,sx*x-cx*s]
}
// Use the same right-lane contact plane and YXZ rotation as the live car.
// The yaw is already accounted for in the road and camera coordinates.
const plane=stance(start,LANE)
const cb=cos(plane.bank),sb=sin(plane.bank),cp=cos(plane.pitch),sp=sin(plane.pitch)
export function carPoint(x,y,z){
  const rise=sb*x+cb*y
  return [cb*x-sb*y,plane.base-start.h+cp*rise-sp*z,sp*rise+cp*z]
}
export const alpine=[
  [-.35,.298],[-.03,.195],[.07,.243],[.138,.14],[.206,.189],[.26,.104],[.32,.142],[.352,.19],[.383,.166],[.407,.222],
  [.438,.162],[.457,.217],[.476,.209],[.486,.175],[.51,.194],[.53,.162],[.541,.158],[.552,.132],[.564,.143],[.58,.176],
  [.59,.178],[.615,.204],[.632,.192],[.658,.23],[.68,.213],[.716,.177],[.735,.206],[.763,.187],[.793,.245],
  [.815,.23],[.847,.195],[.882,.222],[.913,.181],[.937,.148],[.96,.172],[1.023,.104],[1.16,.177],[1.34,.1]
]
export const foothill=[
  [-.35,.21],[.42,.26],[.475,.313],[.513,.34],[.53,.358],[.553,.315],[.57,.325],[.61,.291],[.63,.27],
  [.668,.21],[.682,.205],[.703,.178],[.72,.198],[.754,.211],[.793,.243],[.839,.205],[.867,.22],[.91,.169],
  [.931,.19],[.966,.16],[1,.132],[1.055,.201],[1.1,.177],[1.25,.215],[1.36,.25]
]
export const spur=[
  [-.35,.155],[.05,-.28],[.16,-.14],[.23,-.164],[.286,-.04],[.32,.002],[.357,.032],[.39,.102],[.407,.111],[.414,.163],
  [.432,.201],[.439,.178],[.448,.192],[.461,.251],[.473,.312],[.484,.357],[.51,.402],[.546,.419]
]
export const roll=(x,span)=>x-span*Math.floor(x/span)
export const dice=i=>roll(Math.sin(i*137.427+.864)*25703.03,1)
export function roadside(t,range=175){
  const list=[]
  for(const sign of [-1,1]){
    const spread=sign<0?12:26
    for(let i=0;i<Math.ceil(range/spread);i++){
      const n=i+Math.floor((t+12)/spread)
      const s=n*spread+2+dice(n+83)*spread*.42-t
      if(s<0-8||s>range)continue
      const distance=dice(n-10*sign)
      // Open sight lines to the lake between groups of trees.
      if(sign>0&&distance<.7||sign<0&&distance<.22)continue
      const h=(3.2+5.1*dice(n*13-4))*(sign>0?.64:1)
      list.push({kind:'pine',side:sign,s,x:sign*(sign<0?5.8+distance*2.6:5.12+distance*.84),h,id:n})
    }
    for(let i=0;i<range/18;i++){
      const s=roll(i*18-t+7,Math.ceil(range/18)*18)-8
      list.push({kind:'post',side:sign,s,x:sign*4.01,h:1.02,id:i})
    }
  }
  return list.sort((a,b)=>b.s-a.s)
}
