import {listeners} from './platform.js'

// One optional clock on the master the driver already opened. The
// opening, live drive and later replays all share the same device.
const clocks=new WeakMap()
async function connect(context,master){
  try{
    await context.audioWorklet.addModule(new URL('./drive-clock.worklet.js',import.meta.url))
    const node=new AudioWorkletNode(context,'longway-drive-clock',{
      numberOfInputs:1,numberOfOutputs:0,channelCount:1,channelCountMode:'explicit'
    })
    master.connect(node)
    node.port.start()
    return node.port
  }catch{
    // The worker, animation callbacks and frame timer remain available
    // when a browser or content policy disallows worklets.
  }
}
function clock(context,master){
  if(!context.audioWorklet)return
  if(!clocks.has(master)){
    clocks.set(master,connect(context,master).then(port=>{
      if(!port)clocks.delete(master)
      return port
    }))
  }
  return clocks.get(master)
}
export async function audioClock(context,master,pulse,signal){
  const port=await clock(context,master)
  if(!port||signal?.aborted)return
  // The driving listener owns the port for the lifetime of the mix.
  // A live film can borrow it, including on replay, until skip or close.
  if(signal)listeners(signal)(port,'message',pulse)
  else port.onmessage=pulse
}

// A transferred canvas can keep drawing through long terrain and GPU
// setup tasks. Route wake-ups directly to it, bypassing the document.
// The main port stays attached for an immediate handoff or skip.
export async function filmClock(context,master,receive,signal){
  const port=await clock(context,master)
  if(!port||signal.aborted)return
  const {port1,port2}=new MessageChannel()
  try{
    receive(port2)
    port.postMessage(port1,[port1])
    signal.addEventListener('abort',()=>port.postMessage(null),{once:true})
  }catch{
    // A browser may support the worklet but not the port transfer.
    port1.close()
    port2.close()
  }
}
