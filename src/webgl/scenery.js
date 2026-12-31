import {makeTile} from '../tiles.js'
import {normals} from '../normals.js'
import {placements} from '../placement.js'
import {lakes} from '../basin.js'
import {boreRoof} from '../bore-roof.js'
import {bend,route,tunnels,LENGTH,crossings} from '../route.js'

// Preserve the knots at bridge crossings. The bank is the intersection
// with surveyed ground, so no current field or compute surface is needed.
function water({water,lap,key}){
  const [from,to,sign,size,height,flow]=lakes[water]
  const rows=Math.ceil((to-from)/(sign?16:3)),cols=sign?2:41
  const p=new Float32Array((rows+1)*cols*3)
  const index=new Uint16Array(rows*(cols-1)*6)
  const channels=sign?crossings.filter(c=>c.water===height):[]
  for(let i=0,k=0;i<=rows;i++){
    const s=from+(to-from)*i/rows
    const reach=channels.find(c=>s>=c.from-60&&s<=c.to+60)
    for(let j=0;j<cols;j++){
      const a=i*cols+j,b=a+cols
      const off=sign?sign*(j?size:-(reach?.span||0)):size*(2*j/(cols-1)-1)
      const station=sign?s:s+bend(off*flow,from+7)
      p.set([route(station+lap*LENGTH).x+off,height,-station],3*a)
      if(i<rows&&j+1<cols){index.set([a,a+1,b,b,a+1,b+1],k);k+=6}
    }
  }
  return {water,lap,key,p,index}
}

function strip({p,uv,idx,state,n=normals({p,idx})}){return {p,uv,idx,state,n}}
function sample(rows,max){
  const count=rows.length/8
  if(count<=max)return rows
  const result=new Float32Array(8*max)
  for(let i=0;i<max;i++){
    const at=Math.floor(count*i/max)*8
    result.set(rows.subarray(at,at+8),8*i)
  }
  return result
}
const enamel={post:[.91,.88,.79],red:[.86,.16,.052],black:[.08,.073,.061],
  wood:[.48,.39,.29],wire:[.32,.31,.28],zinc:[.66,.66,.62],rock:[.46,.41,.37]}

// Feed a few instanced attributes directly to the vertex shader. All
// roadside hardware shares one box draw, including mirrored guardrails.
function props(tile){
  const rock=[],rail=[]
  for(const [name,rows] of Object.entries(placements(tile))){
    const stone=name.startsWith('stone'),ink=stone?[.54,.51,.46]:enamel[name.split('/')[0]]
    if(!ink)continue
    const out=stone?rock:rail
    for(let j=0;j<rows.length;j+=20){
      const m=rows.subarray(j,j+20)
      if(stone&&(m[5]<.22||out.length>=512*16))continue
      const side=m[0]*m[10]-m[2]*m[8]<0?-1:1
      out.push(side*m[0],0,side*m[2],ink[0]*m[16],m[4],m[5],m[6],ink[1]*m[17],
        m[8],m[9],m[10],ink[2]*m[18],m[12],m[13]+(stone?.41*m[5]:0),m[14],1)
    }
  }
  return {rock:new Float32Array(rock),rail:new Float32Array(rail)}
}
export function scenery(job,delta){
  if(job.water!==undefined)return water(job)
  if(job.bore!==undefined)return {...job,roof:strip(boreRoof(...tunnels[job.bore]))}
  const tile=makeTile(job,true,delta,true,true)
  return {id:job,sod:tile.sod,road:strip(tile.road),ground:strip(tile.ground),...props(tile),
    grass:sample(tile.grass,1800),shrubs:sample(tile.shrubs,2700),conifers:sample(tile.conifers,3500)}
}
