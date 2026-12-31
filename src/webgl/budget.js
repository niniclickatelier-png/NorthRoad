import {TILE} from '../route.js'
import {neighborhood} from '../requests.js'

// Render straight into a small RGBA8 drawing buffer. Only the canvas
// can request native AA. No HDR targets, motion vectors or DPR copies.
export function glDimensions(w=innerWidth,h=innerHeight,dpr=devicePixelRatio||1){
  const dpi=Math.min(dpr,Math.sqrt(414720/Math.max(1,w*h)),1280/Math.max(w,h))
  return {width:Math.max(2,2*Math.round(w*dpi/2)),height:Math.max(2,2*Math.round(h*dpi/2)),scale:1}
}
export function corridor(s){
  const i=Math.floor(s/TILE)
  return neighborhood(s,true).filter(job=>typeof job!=='number'||job>=i-3&&job<=i+9)
}
