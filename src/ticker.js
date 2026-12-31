// An isolated WebView can still withhold the shared memory constructor.
// Send true to use the worker's timeout path when no gate is available.
export function tickerGate(){
  if(globalThis.crossOriginIsolated&&typeof SharedArrayBuffer==='function'){
    return new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT))
  }
}

export function stopTicker(gate){
  if(!gate)return
  Atomics.store(gate,0,1)
  Atomics.notify(gate,0)
}
