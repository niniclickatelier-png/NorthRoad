import {clockOrigin} from '../platform.js'
import {projector} from './projector.js'
import {projectTitle,nextTitleDeadline} from './timeline.js'
import {wakeClock} from './clock.js'

// This module runs in the animation worker, or on the UI thread on a
// browser without transferable canvases. Use the document's time origin
// to keep moving while the main thread is assembling terrain batches.
export function animator({plot,solid,compact},notify){
  let display=projector(plot,solid,undefined,compact,data=>notify({type:'artwork',...data}))
  let clock,exposure,due=0,frame,version=null,tail,width,height,stopped=false
  const elapsed=()=>clockOrigin+performance.now()
  const cadence=wakeClock(pulse)
  let lastBeat=-Infinity
  async function paint(msg,t,motion,hold){
    if(stopped)return
    if(width!==msg.width||height!==msg.height){
      width=msg.width;height=msg.height
      display.resize(width,height)
    }
    display.prepare(t)?.catch(()=>{})
    let canvas
    try{
      canvas=await display.render(t,motion,hold)
    }catch(error){
      // If WebGL cannot share the GPU, keep the raster drive moving.
      // Paint the very same frame so a paused inspection also completes.
      if(!solid)throw error
      notify({type:'fallback',message:error.message})
      display.dispose()
      solid=null
      display=projector(plot,null)
      display.resize(width,height)
      canvas=await display.render(t,motion,hold)
    }
    if(stopped)return
    if(hold||canvas!==version){
      await display.presented(canvas,hold)
      if(stopped)return
      version=canvas
      notify({type:'expose',solid:canvas!==plot,ticket:msg.ticket})
    }
  }
  function render(msg,t,motion,hold){
    // A held frame may arrive while an earlier one is compiling.
    // Serialize requested exposures, without backlogging the live clock.
    const draw=()=>paint(msg,t,motion,hold)
    const job=tail?tail.then(draw):draw()
    const done=job.finally(()=>{if(tail===done)tail=null})
    tail=done
    return done
  }
  // A transferred canvas can get sparse rAFs on an otherwise still page.
  // If that happens, supplement them until the next pause. The two wake
  // sources share a single deadline and never queue a second live draw.
  function pulse(){
    if(stopped||!clock||clock.hold||tail)return
    const now=elapsed()
    if(now<due-1)return
    if(due&&now>due+26&&now-lastBeat>88)cadence(true)
    due=nextTitleDeadline(now,due)
    exposure=projectTitle(clock,now,exposure)
    render(clock,exposure.t,exposure.motion,false)
  }
  function tick(){
    frame=requestAnimationFrame(tick)
    pulse()
  }
  function pause(){
    cadence(false)
    cancelAnimationFrame(frame)
    frame=null
    due=0
  }
  return {
    beat(){
      // Retire the backup timer when the audio device starts waking
      // us. Its ticks never set the playhead or enqueue extra pictures.
      const now=elapsed()
      if(now-lastBeat>88)cadence(false)
      lastBeat=now
      pulse()
    },
    sync(msg){
      if(stopped)return
      clock=msg
      if(!msg.hold){
        if(frame==null)tick()
        return
      }
      pause()
      if(!msg.hidden){
        // Explicit inspection can seek back within a style.
        exposure=null
        return render(msg,msg.t,msg.motion,true)
      }
    },
    stop(){
      stopped=true
      pause()
      return display.dispose()
    }
  }
}
