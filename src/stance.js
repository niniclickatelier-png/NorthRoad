import dimensions from './coachwork.json' with {type:'json'}
import {wheelbase} from './steering.js'
import {sealHeight,crossfall} from './road-profile.js'

// Default geometry belongs to the procedural fallback and the original
// source chassis. Imported vehicles can supply their own measured anchors.
export const {frontTrack,rearTrack,hub,tread,rollingRadius}=dimensions
const defaultGeometry={
  frontTrack,rearTrack,wheelbase,hub,tread,
  longitudinalExtent:wheelbase*.5
}

// Derive suspension geometry from the four actual wheel hubs. GLB object
// origins are not guaranteed to be symmetric around the vehicle root.
export function axleGeometry(anchors,tyreRadius=tread){
  const lf=anchors.LF,rf=anchors.RF,lb=anchors.LB,rb=anchors.RB
  for(const [name,p] of Object.entries({LF:lf,RF:rf,LB:lb,RB:rb})){
    if(!p||![p.x,p.y,p.z].every(Number.isFinite)){
      throw new Error('Missing or invalid Peugeot axle anchor '+name)
    }
  }
  const frontZ=(lf.z+rf.z)*.5
  const rearZ=(lb.z+rb.z)*.5
  const geometry={
    frontTrack:Math.abs(rf.x-lf.x),
    rearTrack:Math.abs(rb.x-lb.x),
    wheelbase:Math.abs(rearZ-frontZ),
    hub:(lf.y+rf.y+lb.y+rb.y)*.25,
    tread:tyreRadius,
    rollingRadius:tyreRadius,
    // Wheelbase centred footprint; the GLB model origin is offset from its axle midpoint.
    longitudinalExtent:Math.abs(rearZ-frontZ)*.5
  }
  if(!(geometry.frontTrack>0&&geometry.rearTrack>0&&geometry.wheelbase>0&&
    Number.isFinite(tyreRadius)&&tyreRadius>0)){
    throw new Error('Invalid imported vehicle axle geometry')
  }
  return geometry
}

// p is a position on the road-aligned surface. In a bend the road's
// uphill direction generally isn't parallel to the car.
export function stance(r,offset=0,steer=0,geometry=defaultGeometry){
  const yaw=r.yaw+steer
  const sine=Math.sin(yaw),cosine=Math.cos(yaw)
  const dx=-Math.tan(r.yaw)
  const dh=Math.tan(r.pitch)/Math.cos(r.yaw)
  const across=cosine-dx*sine,along=sine+dx*cosine
  const extent=geometry.longitudinalExtent??geometry.wheelbase*.5
  const half=(geometry.frontTrack+geometry.rearTrack)*.25*Math.abs(across)+extent*Math.abs(along)
  const slope=-crossfall*Math.max(-1,Math.min(1,offset/half))
  const longitudinal=dh*cosine-slope*along
  const transverse=dh*sine+slope*across
  const pitch=Math.atan(longitudinal)
  const bank=Math.atan2(transverse,Math.hypot(1,longitudinal))
  const lift=sealHeight(offset)
  return {yaw,pitch,bank,dx,dh,offset,lift,base:r.h+lift-.003}
}

// p is the bottom of the tyre in road-aligned world axes relative to the
// chassis. Hub height and radius are vehicle-specific for imported models.
export function uprightHeight({dx,dh,offset,lift},p,geometry=defaultGeometry){
  const distance=offset+p.x+dx*p.z
  const rise=-dh*p.z+sealHeight(distance)-lift
  return geometry.hub+rise+(geometry.hub-geometry.tread)-p.y
}


// The supplied Peugeot model is authored with its wheel hubs already on
// the correct contact circle. Preserve that vertical anchor; only the
// procedural fallback should be moved by the legacy suspension solver.
export function wheelHubHeight(authoredY,plane,contact,geometry,preserveAuthored=false){
  return preserveAuthored?authoredY:uprightHeight(plane,contact,geometry)
}
