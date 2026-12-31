import {animator} from './animation.js'
let reel
self.onmessage=({data})=>{
  if(data.plot)reel=animator(data,msg=>postMessage(msg))
  else if(data.stop)Promise.resolve(reel.stop()).then(()=>postMessage({stopped:true}))
  else if(data.beats)data.beats.onmessage=reel.beat
  else reel.sync(data)
}
