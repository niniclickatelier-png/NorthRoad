import {quads} from './quads.js'
import {normals} from './normals.js'
import {extent} from './extent.js'
import {placements} from './placement.js'
import {makeTile} from './tiles.js'
import {highCrowns} from './plant-pages.js'
import {basinData} from './basin.js'
import {swardData} from './sward-data.js'
import {atDelta,deltaSurface} from './floodplain.js'
import {boreRoof} from './bore-roof.js'
import {tunnels} from './route.js'
const waiting=[]
let delta,compact=false
self.onmessage=({data})=>{
  if(data.compact){compact=true;return}
  if(data.delta){
    delta=deltaSurface(data.delta)
    for(const id of waiting)prepare(id)
    waiting.length=0
    return
  }
  if(data.bore!==undefined){
    const roof=boreRoof(...tunnels[data.bore])
    self.postMessage({...data,roof},Object.values(roof).map(a=>a.buffer))
    return
  }
  if(typeof data!=='number'){
    const result=basinData(data.water,data.lap,compact)
    result.bounds=extent(result.p)
    self.postMessage({...result,key:data.key},[result.cells.buffer,result.p.buffer,result.uv.buffer,result.depth.buffer,result.index.buffer,result.current.buffer,result.shore.buffer,result.bounds.buffer])
    return
  }
  // The starting corridor can arrive before the survey decodes.
  if(!delta&&atDelta(data)){waiting.push(data);return}
  prepare(data)
}
function prepare(data){
  const tile=makeTile(data,true,delta,compact)
  const {scrub,pine,boulders,posts,fences,rails,debris,fallen,blocks,...output}=tile
  output.placements=placements(tile)
  output.highCrowns=highCrowns(output.shrubs)
  output.sward=swardData(data,tile.ground)
  const {uv,p}=output.ground
  let cols=1
  while(uv[2*cols+1]===uv[1])cols++
  output.ground.cells=new Float32Array(quads(p,0,cols,p.length/(3*cols)-1))
  output.ground.n=normals(output.ground)
  output.road.n=normals(output.road)
  output.ground.bounds=extent(output.ground.p)
  output.road.bounds=extent(output.road.p)
  const buffers=[...Object.values(output.road),...Object.values(output.ground),...Object.values(output.placements),output.sod,output.points,output.grass,output.shrubs,output.conifers]
  self.postMessage(output,[...buffers,output.sward,output.highCrowns].map(x=>x.buffer))
}
