import * as T from 'three/webgpu'
import {texture,vec2,uv,positionWorld} from 'three/tsl'
import {PAGES,SOIL_W,SOIL_H,SPAN} from './sod.js'
import {TILE,mod} from './route.js'

// Each row maps to a fixed position in road space, independent of camera
// direction, lens cuts and world recentering.
export function shade(renderer,light){
  const map=new T.DataTexture(new Uint8Array(SOIL_W*SOIL_H*PAGES*2),SOIL_W,SOIL_H*PAGES,T.RGFormat)
  map.name='Meadow / crown contact'
  map.wrapT=T.RepeatWrapping
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  renderer.initTexture(map)
  const gpu=renderer.backend.get(map).texture
  const {device}=renderer.backend
  const seen=[]
  const v=uv(),st=vec2(v.x.div(SPAN).add(.5),v.y.div(TILE*PAGES))
  const shadow=vec2(light.dir.x,light.dir.z.negate()).mul(vec2(.393/SPAN,.393/(TILE*PAGES)))
  const fade=positionWorld.z.sub(light.axle.z).abs().smoothstep(87,152).oneMinus().mul(v.x.abs().smoothstep(29,37).oneMinus())
  light.imprint=vec2(texture(map,st).r,texture(map,st.add(shadow)).g).mul(fade)
  return (s,corridor)=>{
    const tile=Math.floor(s/TILE)
    for(let i=tile-1;i<=tile+2;i++){
      const page=mod(i,PAGES)
      const image=corridor.get(i)?.sod
      if(!image||seen[page]===image)continue
      seen[page]=image
      device.queue.writeTexture({texture:gpu,origin:[0,page*SOIL_H,0]},image,{bytesPerRow:SOIL_W*2},[SOIL_W,SOIL_H])
    }
  }
}
