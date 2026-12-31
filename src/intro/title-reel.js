import {filmClock} from '../audio-clock.js'
import {compactGraphics as compact} from '../picture.js'

// Own the transferable surfaces. The WebGPU canvas always stays on the
// document thread and remains the first canvas in the DOM.
export function titleReel(root,sound,artwork){
  let plot=root.querySelector('.plot'),solid=root.querySelector('.solid')
  let worker,local,closed=false,latest,serial=0
  const waiting=new Map()
  let session
  function listen(active){
    if(!active){
      session?.abort()
      session=null
    }else if(!session){
      session=new AbortController()
      filmClock(sound.ctx,sound.master,beats=>{
        if(worker)worker.postMessage({beats},[beats])
        else beats.onmessage=()=>local?.beat()
      },session.signal)
    }
  }
  function complete(ticket){
    for(const [k,resolve] of waiting)if(k<=ticket){resolve();waiting.delete(k)}
  }
  function notify(event){
    if(closed)return
    if(event.type==='artwork')return artwork?.(event)
    if(event.type==='fallback'){
      console.warn('Intro running in raster mode.',event.message)
      return
    }
    // Leave the 3D surface composited behind the opaque raster until
    // its first exposure has reached the document.
    plot.hidden=event.solid
    root.classList.add('exposed')
    complete(event.ticket)
  }
  async function fallback(){
    listen(false)
    worker?.terminate()
    worker=null
    const {animator}=await import('./animation.js')
    if(closed)return
    // A transferred canvas cannot be taken back, even after a worker
    // import failed. Replace the pair before drawing the local version.
    const renew=canvas=>{
      const fresh=canvas.cloneNode(false)
      canvas.replaceWith(fresh)
      return fresh
    }
    plot=renew(plot);solid=renew(solid)
    local=animator({plot,solid,compact},notify)
    if(latest)await local.sync(latest)
  }
  try{
    if(!plot.transferControlToOffscreen)throw Error('Local canvas')
    worker=new Worker(new URL('./eras.worker.js',import.meta.url),{type:'module'})
    worker.onmessage=({data})=>notify(data)
    worker.onerror=event=>{event.preventDefault();fallback()}
    const a=plot.transferControlToOffscreen(),b=solid.transferControlToOffscreen()
    worker.postMessage({plot:a,solid:b,compact},[a,b])
  }catch{fallback()}
  return {
    sync(clock,wait=false){
      if(closed)return
      listen(!clock.hold&&sound.enabled&&sound.ctx)
      latest={...clock,ticket:++serial}
      const painted=wait?new Promise(resolve=>waiting.set(serial,resolve)):null
      if(worker)worker.postMessage(latest)
      else local?.sync(latest)
      return painted
    },
    finish(){
      if(closed)return
      closed=true
      listen(false)
      // Give the worker a chance to explicitly release its GL context.
      // A busy, failed or not-yet-imported worker must never delay Skip.
      if(worker){
        const timeout=setTimeout(()=>worker.terminate(),300)
        worker.onerror=null
        worker.onmessage=({data})=>{
          if(data.stopped){clearTimeout(timeout);worker.terminate()}
        }
        worker.postMessage({stop:true})
      }
      local?.stop()
      plot.remove();solid.remove()
      complete(Infinity)
    }
  }
}
