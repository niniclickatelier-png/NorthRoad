import {Euler,Quaternion,Vector3} from 'three/webgpu'
import {driverView} from '../director.js'
import {handset,lock} from './grasp.js'
import {ease,limit,contacts} from './timeline.js'

const {sin,cos,atan,atan2,PI}=Math
const V=(...coords)=>new Vector3(...coords)
const Q=(tilt=0,turn=0,bank=0)=>new Quaternion().setFromEuler(new Euler(tilt,turn,bank,'YXZ'))
const mix=(a,b,t)=>a+t*(b-a)
const normalEye=V(-.322,1.126,.189)
const start=V(-.336,.92,-.038)
const path=normalEye.clone().sub(start)
const distance=path.length()
const turn=atan2(path.x,path.z)
const tilt=-Math.asin(path.y/distance)
const lap=V(-.362,.666,-.034)
const resting=Q(-1.497,.073,-.151)
const keyEye=V(-.488,1.014,.102)
const binnacle=V(-.379,1.096,.204),needles=V(-.381,.804,-.282)
const radians=PI/360

// Parametric hand arcs allow the elbow to lead the hand around the rim.
// Use the same wrist pivot as the finger targets and forearm solver.
function arc(a,b,c,d,t){
  const u=1-t
  return a.clone().multiplyScalar(u*u*u).addScaledVector(b,3*u*u*t)
    .addScaledVector(c,3*t*t*u).addScaledVector(d,t*t*t)
}
function attached(centre,rotation,grip){
  return {wrist:grip.wrist.clone().applyQuaternion(rotation).add(centre),
    axes:rotation.clone().multiply(grip.axes)}
}

export function starter(t){
  const {unlock,ignition,crank,fire,release}=contacts
  const turn=(at,d)=>ease(at-d,at+.014,t)
  const spring=ease(release-.12,release,t)
  const catchTime=Math.max(0,t-release)
  const angle=.568-.634*turn(unlock,.337)-.51*turn(ignition,.228)
    -.643*turn(crank,.305)+.643*spring+.073*sin(53*catchTime)*Math.exp(-14*catchTime)
  const compression=ease(crank-.016,crank+.12,t)*ease(fire+.09,fire,t)
  const age=Math.max(0,t-fire)
  const run=ease(fire-.041,fire+.246,t)
  const rpm=226*compression+run*(884+670*Math.exp(-1.97*age)+21*sin(9.41*age)*Math.exp(-.55*age))
  const spark=sin(34.1*age)*Math.exp(-5.44*age)
  const beat=sin(41*t+sin(12.6*t))+.44*sin(27.5*t)
  const tremor=compression*beat+spark*2.37+.12*run*sin(72*t)
  return {time:t,angle,run,compression,rpm,tremor,power:t>=ignition,age}
}

function actions(state,t){
  // Only cinematic poses carry these channels. The running Drive and
  // its shifter, steering input and engine state never own a phone pose.
  const motor=starter(t)
  const intro=state.intro={ignition:motor}
  state.rpm=motor.rpm
  state.bob=.00076*motor.tremor
  state.roll=-.00145*motor.tremor
  state.nod=.00095*motor.tremor
  const reveal=ease(.048,1.82,t)
  const lower=ease(2.18,3.89,t)
  const sway=reveal*(1-lower)
  const centre=arc(start,V(-.365,.884,-.025),V(-.391,.692,-.027),lap,lower)
  centre.add(V(-.004+.002*sin(4.16*t),-.008+.002*cos(2.46*t),.003*sin(3*t)).multiplyScalar(sway))
  const axes=Q(tilt+.047*sway,turn+.038*sway,(-.056+.018*sin(3.7*t))*sway).slerp(resting,lower)
  // Leave the dark handset on the thigh until the lower edge of even
  // the portrait framing has risen past it.
  const hand=attached(centre,axes,handset)
  // The fingers let go underneath the phone. Its last few centimetres
  // onto the thigh are independent of the hand as it rises to the key.
  centre.y-=.059*ease(4.26,4.46,t)
  intro.device=t<13.3?{centre,axes,reveal,power:ease(3.57,3.32,t)}:null
  const key=attached(lock.centre,Q(0,0,motor.angle),lock)
  const reach=ease(3.87,6.08,t)
  const release=ease(8.86,10.65,t)
  const open=ease(3.7,4.44,t)
  const pinch=ease(5.32,6.11,t)*ease(9.4,8.83,t)
  const strength=ease(10.95,9.92,t)
  if(!strength)return
  const flex=V(1-open,open-pinch,pinch)
  flex.y*=ease(10.38,9.95,t)
  if(t>8.86){
    // Retract the fingertips before rising around the outside of the rim.
    hand.wrist=arc(key.wrist,V(-.594,.64,.057),V(-.586,.844,-.015),V(-.52,.846,-.116),release)
    hand.axes=key.axes.slerp(Q(0,.056,.24).multiply(lock.axes),release)
  }else if(t>3.87){
    hand.wrist=arc(hand.wrist,V(-.524,.746,.086),V(-.587,.635,-.057),key.wrist,reach)
    hand.axes.slerp(key.axes,ease(3.72,5.42,t))
  }
  // Slide the fingers out to the left, clear of the edge, before the
  // palm turns up towards the dash. Local -Z is behind the handset.
  const slide=ease(3.79,4.35,t)*ease(5.04,4.32,t)
  const withdraw=ease(3.7,4.29,t)*ease(4.74,4.27,t)
  hand.wrist.add(V(-.064*slide,0,-.022*withdraw).applyQuaternion(axes))
  intro.leftHand={...hand,flex,strength}
}

// Only shorten the far plane if the complete cone of rays is below
// the windows. Intersect the four corner rays with the beltline, a
// convex rectangle inside the closed body. A wide or rising shot fails
// this test as soon as a corner could see the road or a side mirror.
function enclosed(head,gaze,fov,aspect){
  const v=Math.tan(fov*radians)
  const ray=V()
  for(const x of [-1,1])for(const y of [-1,1]){
    ray.set(x*v*aspect,y*v,-1).applyQuaternion(gaze)
    if(ray.y>=0)return false
    ray.multiplyScalar((.858-head.y)/ray.y).add(head)
    if(Math.abs(ray.x)>.643||ray.z<-.612||ray.z>.51)return false
  }
  return true
}

// At frame zero the display exactly fills the cropped negative. The
// camera retreats optically first. Only then does the wrist lower the
// handset, the gaze precede the hand, and the head rise to the road.
export function reveal(state,t,aspect){
  actions(state,t)
  const narrow=limit((1.52-aspect)/.94)
  const final=driverView(aspect,state)
  if(t>=13.7)return final
  const pull=ease(.02,2.53,t)
  const down=ease(2.31,3.6,t)
  const lean=ease(3.38,5.69,t)
  const read=ease(7.19,8.24,t)
  const rise=ease(9.95,12.92,t)
  const returning=ease(9.19,11.72,t)
  const breath=pull*(1-rise)
  const head=normalEye.clone().lerp(keyEye,lean).lerp(binnacle,read).lerp(V(final.side,final.height,final.back),returning)
  head.y+=breath*(.0021*sin(2.13*t)-.017*down*(1-lean))
  const forward=ease(.63,2.69,t)*(1-lean)
  head.z-=(.041+.051*narrow)*forward
  head.x-=.016*narrow*forward
  const K=keyEye.clone().sub(lock.centre)
  const keyTilt=-Math.asin(K.y/K.length())
  const keyTurn=atan2(K.x,K.z)
  const tremor=state.intro.ignition.tremor
  const focusEye=head.clone().sub(needles)
  const check=-Math.asin(focusEye.y/focusEye.length())
  const pitch=mix(mix(mix(tilt-.038*pull-(.017-.078*narrow)*down,keyTilt,lean),check,read),final.tilt,rise)
  const yaw=mix(mix(mix(turn+.027*down,keyTurn,lean),atan2(focusEye.x,focusEye.z),read),final.turn,returning)
  const gaze=Q(pitch+breath*(.0031*sin(2.31*t)-.0026*tremor),
    yaw+breath*.0037*sin(3.8*t),breath*(-.022-.028*lean+.045*read+.0031*tremor))
  const panel=Math.min(handset.height,handset.width/aspect)
  const fill=atan(panel*.5*handset.crop/distance)/radians
  const wide=Math.max(44,Math.min(78,42.6/aspect))
  const insert=Math.max(18.8,Math.min(53,19/aspect))
  const rack=ease(7.16,8.29,t)
  const dial=Math.max(22.5,Math.min(62,28.2/aspect))
  const zoom=mix(mix(fill,wide,pull),mix(insert,dial,rack),ease(3.65,5.71,t))
  const fov=mix(zoom,final.fov,ease(9.02,12.64,t))
  const focus=mix(distance,.43,down)
  return {cockpit:true,tilt:final.tilt,turn:final.turn,gaze,settle:ease(12.23,13.7,t),side:head.x,height:head.y,back:head.z,
    displayDistance:state.intro.device?.centre.distanceTo(head),
    fov,enclosed:!rise&&enclosed(head,gaze,fov,aspect),
    depth:{distance:mix(mix(focus,K.length(),lean),focusEye.length(),rack),pupil:0,spread:(.0069-.002*pull)*(1-rise)}}
}
