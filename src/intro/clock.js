import {tickerGate,stopTicker} from '../ticker.js'

// The same sleeping clock assists the historic pictures in their worker
// and the live camera on the document. Wake-ups only invite a draw. The
// film clock decides whether a frame is due, even after a delayed message.
export function wakeClock(pulse){
  let ticker,gate,unsupported=false
  function stop(){
    stopTicker(gate)
    gate=null
    if(ticker){
      ticker.onmessage=ticker.onerror=null
      ticker.terminate()
      ticker=null
    }
  }
  return function cadence(on){
    if(!on)return stop()
    if(ticker||unsupported)return
    // Browsers that disallow nested workers still supply rAF.
    function fallback(){unsupported=true;stop()}
    try{
      ticker=new Worker(new URL('../ticker.worker.js',import.meta.url),{type:'module'})
      gate=tickerGate()
      ticker.onmessage=pulse
      ticker.onerror=event=>{event.preventDefault();fallback()}
      ticker.postMessage(gate||true)
    }catch{fallback()}
  }
}
