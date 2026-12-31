// Sample the actual two triangles in a terrain cell. On a rough bank the
// continuous height function and a decimated grid can differ by metres.
// Keep the same diagonal as the index generator in tiles.js. UV.x is the
// surveyed offset before lateral displacement of the cliff.
import {TILE,clamp} from './route.js'
export function footing(ground,id){
  const {p,uv}=ground
  const start=id*TILE
  let cols=1
  while(uv[2*cols+1]===uv[1])cols++
  const rows=p.length/(cols*3)-1
  return function contact(s,off){
    let left=0,right=cols-1
    while(right-left>1){
      const i=(left+right)>>>1
      if(uv[2*i]<off)left=i
      else right=i
    }
    const f=clamp((s-start)/TILE)*rows,row=Math.min(rows-1,Math.floor(f))
    const v=f-row,u=clamp((off-uv[2*left])/(uv[2*right]-uv[2*left]))
    const a=(row*cols+left)*3,b=a+3,c=a+3*cols,d=c+3
    const edge=1-u-v
    const x=edge>=0?edge*p[a]+u*p[b]+v*p[c]:(1-v)*p[b]+(1-u)*p[c]-edge*p[d]
    const y=edge>=0?edge*p[a+1]+u*p[b+1]+v*p[c+1]:(1-v)*p[b+1]+(1-u)*p[c+1]-edge*p[d+1]
    return {x,y}
  }
}
