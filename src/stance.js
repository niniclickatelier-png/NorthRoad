import dimensions from './coachwork.json' with {type:'json'}
import {wheelbase} from './steering.js'
import {sealHeight,crossfall} from './road-profile.js'

// LWB chassis on the optional 6J x 15 forged wheels. The rolling
// radius drives spin and shutter integration. The extended crown
// and the sprung hub height determine road contact separately.
export const {frontTrack,rearTrack,hub,tread,rollingRadius}=dimensions

// The road builder samples horizontal X offsets on sections of constant
// station. In a bend the road's uphill direction generally isn't parallel
// to the car. Rotate that surface normal into the heading of the car.
export function stance(r,offset=0,steer=0){
  const yaw=r.yaw+steer
  const sine=Math.sin(yaw),cosine=Math.cos(yaw)
  const dx=-Math.tan(r.yaw)
  const dh=Math.tan(r.pitch)/Math.cos(r.yaw)
  const across=cosine-dx*sine,along=sine+dx*cosine
  // Ease through the crown between the two lanes over the actual span
  // of the contact patch. Each upright follows its own side below.
  const half=(frontTrack+rearTrack)*.25*Math.abs(across)+wheelbase*.5*Math.abs(along)
  const slope=-crossfall*Math.max(-1,Math.min(1,offset/half))
  const longitudinal=dh*cosine-slope*along
  const transverse=dh*sine+slope*across
  const pitch=Math.atan(longitudinal)
  const bank=Math.atan2(transverse,Math.hypot(1,longitudinal))
  const lift=sealHeight(offset)
  return {yaw,pitch,bank,dx,dh,offset,lift,base:r.h+lift-.003}
}

// p is the bottom of the tyre in road-aligned world axes relative to the
// chassis. Keep 8 mm of compression as it travels across the crowned seal.
export function uprightHeight({dx,dh,offset,lift},p){
  const distance=offset+p.x+dx*p.z
  const rise=-dh*p.z+sealHeight(distance)-lift
  return hub+rise+(hub-tread)-p.y
}
