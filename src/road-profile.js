import {smooth} from './math.js'

// Metres above the road datum. The last two strips slope down into
// the gravel. Interpolate the surveyed heights just like the triangles.
const lip=3.47,joint=3.565,edge=3.627
const notch=.049*smooth(3.51,edge,joint)
export const sealSteps=[0,1.62,3.25,lip,joint,edge]
export const crossfall=.012
export function sealHeight(offset){
  const a=Math.abs(offset)
  const grade=.064-crossfall*a
  if(a<=lip)return grade
  if(a<=joint)return grade-notch*(a-lip)/(joint-lip)
  return grade-notch-(.049-notch)*Math.min(1,(a-joint)/(edge-joint))
}
