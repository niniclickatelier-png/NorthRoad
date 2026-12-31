import {LENGTH,route,tunnels,smooth} from './route.js'

// Metres in the local cross-section. All real lamps and their photometric
// profiles share these centres. Every lap and origin shift spans whole bays.
export const mount={x:1.976,y:5.19,first:10,spacing:18}
const profiles=[
  {name:'granite',light:[1,.461,.127],paint:.88,glass:[19.1,12.9,6.14]},
  {name:'forest',light:[.681,.779,.806],paint:2.87,glass:[13.2,15.7,16.4]},
  {name:'gallery',light:[1.07,.352,.076],paint:3.22,glass:[18.4,9.67,3.46]}
]
// Only one tunnel is visible in a streaming window. Pick it well
// before approaching either end. d is the station on the current lap.
export function lining(d){
  for(let i=1;i<tunnels.length;i++){
    if(d<(tunnels[i-1][1]+tunnels[i][0])*.5)return profiles[i-1]
  }
  return profiles[profiles.length-1]
}

export function* stations(from,to){
  const {first,spacing}=mount
  const start=Math.ceil((from-first)/spacing)*spacing+first
  for(let s=start;s<to;s+=spacing)yield s
}

export function bay(r,origin){
  if(!r.tunnel)return
  const {first,spacing,y}=mount
  const next=Math.round((r.d-first)/spacing)*spacing+first
  if(!tunnels.some(([start,end])=>next>=start&&next<end))return
  const station=next+Math.round((r.s-next)/LENGTH)*LENGTH
  const centre=route(station)
  // The wider bounced component spans the bore. Fade the direct lobe
  // to zero halfway to the next lamp so switching never produces a step.
  return {x:centre.x,y:centre.h+y,z:origin-station,weight:smooth(spacing*.5,4.36,Math.abs(station-r.s))}
}
