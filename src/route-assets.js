import {LENGTH,TILE,mod,cataracts} from './route.js'

// The shared terrain shader always needs complete coverage. On desktops
// it starts with the small survey, then replaces each layer in place.
// The horizon map includes a channel from slopes on BC-capable devices.
export const surveyLayers=[
  ['slopes','horizon'],['ice'],['channels'],['firn'],['deposition']
]
export const surveyMaps=new Set(surveyLayers.flat())
export const regional={
  forest:['sprays']
}

// Use the same visibility interval for the draw and the fetch. One tile
// of overlap covers any station between the first frame and the next
// streaming tick, including direct links a few metres before the cut.
export const cirqueStart=LENGTH+1
export function cirqueVisible(){return false}

export const waterfallReach=1120
export const waterReach=1840
export const terrainReach=1900
// Allow three seconds at full speed. When Metal compiled slowly, include
// one more tile of landmarks. Otherwise the first riverbank can block
// the GPU just after Skip. Terrain uploads keep the shorter window.
export function imminent(distance,cold=false){return distance>=0&&distance<=90+(cold?TILE:0)}
export function nearFalls(s,lead=0){
  const station=mod(s,LENGTH)
  return cataracts.some(c=>Math.abs(c.s-station)<waterfallReach+TILE+lead)
}

export function regionsAt(){
  // The NorthRoad corridor uses a continuous broadleaf woodland pass.
  // Glacial cirque and snow-survey assets from the source game are omitted.
  return ['forest']
}

// A seek, a running tile stream and a phone rehearsal can all request
// one survey. Never decode it twice. A failed speculative read must not
// poison a later explicit visit.
export function sharedLoad(load){
  let pending
  return (...args)=>pending??=Promise.resolve().then(()=>load(...args)).catch(error=>{
    pending=null
    throw error
  })
}
