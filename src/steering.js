import dimensions from './coachwork.json' with {type:'json'}

// Shaft travel for the continuous two-handed grip. Positive yaw points
// left, local x runs to the right and the car advances along -Z.
export const {wheelbase}=dimensions
export const steeringRatio=14.7,gripLimit=1.13

export function curvature(wheel,base=wheelbase){
  return Math.tan(wheel/steeringRatio)/base
}

export function wheelAngle(wheel,x,base=wheelbase){
  // Both front wheels follow circles about a common point on the rear
  // axle. Imported vehicles pass their measured wheelbase here.
  const k=curvature(wheel,base)
  return Math.atan2(base*k,1+x*k)
}
