import dimensions from './coachwork.json' with {type:'json'}

// Right lamp in body space, in metres. Mirror X for the driver's side.
// This is the same frame as lampFrame() in the coachwork generator.
const {centre,axis,radii,nominalRadius,glassDepth}=dimensions.headlamp
const unit=a=>{
  const length=Math.hypot(...a)
  return a.map(x=>x/length)
}
export const normal=unit(axis)
export const across=unit([-normal[2],0,normal[0]])
export const up=[
  -across[2]*normal[1],
  across[2]*normal[0]-across[0]*normal[2],
  across[0]*normal[1]
]
export const scale=radii.map(r=>r/nominalRadius)
export const lens=centre.map((v,i)=>v+normal[i]*glassDepth)
