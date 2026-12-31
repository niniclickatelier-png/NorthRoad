// The clock sleeps on a dedicated thread. It never occupies the graphics
// device or spins on the main thread. If a host does not offer isolation,
// a basic timeout supplies the exact same fixed-step simulation.
const period=1000/120
let start,n,timer
function pulse(){
  const t=performance.now()
  const step=Math.max(n,Math.floor((t-start)/period))
  postMessage(step)
  n=step+1
  return start+n*period-performance.now()
}
function timeout(){timer=setTimeout(timeout,Math.max(0,Math.round(pulse())))}
self.onmessage=ev=>{
  clearTimeout(timer)
  if(!ev.data)return
  start=performance.now()
  n=0
  if(ev.data===true){timeout();return}
  const wake=ev.data
  // A coalescing timer can stretch a requested 8 ms sleep past an
  // entire exposure. Probe with short sleeps first, then return to a
  // single wait on punctual hosts. Always post at the original deadline,
  // never once per slice. A stop notification interrupts any wait.
  let cap=.75,punctual=0
  while(Atomics.load(wake,0)===0){
    const now=performance.now()
    const delay=start+n*period-now
    if(delay<=0){pulse();continue}
    const sleep=Math.min(delay,cap)
    Atomics.wait(wake,0,0,sleep)
    if(performance.now()-now>2*sleep+.5){
      cap=.75
      punctual=0
    }else if(++punctual===16){
      cap=Math.min(period,cap*2)
      punctual=0
    }
  }
}
