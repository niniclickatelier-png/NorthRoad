// Non-uniform grid of diffuse light probes following the road. One 180 m
// streaming tile covers sixty rows. The centre pitch is 1.51 m, the outer
// probes see some 145 m on either side. Heights and colours are sampled in
// the generation worker, in exactly the same cross sections as the ground.
import {route,section,mix,smooth,TILE} from './route.js'

export const COLS=35, ROWS=60, SLOTS=5, PITCH=TILE/ROWS
export const offsetAt=i=>Math.sign(i)*(2**(Math.abs(i)*.25)-1)*8

export function lightGrid(id){
  const sites=new Float32Array(ROWS*COLS*4)
  const uint=new Uint32Array(sites.buffer)
  const rgb=(r,g,b)=>Math.round(r*255)|Math.round(g*255)<<8|Math.round(b*255)<<16
  for(let i=0;i<ROWS;i++){
    const r=route(id*TILE+i*PITCH)
    for(let j=0;j<COLS;j++){
      const offset=offsetAt(j-(COLS-1)/2),a=Math.abs(offset)
      const q=section(r,offset),road=a<3.64
      const submerge=Math.max(q.river,q.wet*smooth(6,14,a))
      const bank=smooth(4,6.1,a)
      const rock=Math.min(1,q.rock*1.5+.55*(1-bank))
      const snow=r.snow*(1-q.gravel)*bank
      const tint=(dry,pines,stone,ice,water)=>
        mix(mix(mix(mix(dry,pines,r.wood),stone,rock),ice,snow),water,submerge)
      const color=road?rgb(.266,.267,.268):rgb(
        tint(.282,.092,.172,.78,.205),
        tint(.218,.127,.177,.85,.292),
        tint(.088,.036,.184,.92,.318))
      const index=4*(i*COLS+j)
      sites[index]=r.x+offset
      sites[index+1]=road?r.h+.064-a*.012:q.y
      sites[index+2]=r.x
      uint[index+3]=color|Math.round(127*r.tunnel*smooth(8,4,a))<<24
    }
  }
  return sites
}
