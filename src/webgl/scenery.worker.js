import {deltaSurface} from '../floodplain.js'
import {scenery} from './scenery.js'

let delta
self.onmessage=({data})=>{
  if(data.delta){delta=deltaSurface(data.delta);return}
  const output=scenery(data,delta),buffers=[]
  for(const item of Object.values(output)){
    if(ArrayBuffer.isView(item))buffers.push(item.buffer)
    else if(typeof item==='object')for(const view of Object.values(item))buffers.push(view.buffer)
  }
  self.postMessage(output,buffers)
}
