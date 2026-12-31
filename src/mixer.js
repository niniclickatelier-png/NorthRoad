export function envelope(param,value,time,ramp=.15) {
  param.setTargetAtTime(value,time,ramp)
}
export function fader(c,destination,value=1){
  const gain=c.createGain()
  gain.gain.value=value
  gain.connect(destination)
  return gain
}
export function band(c,destination,type,cutoff,q=.7){
  const filter=c.createBiquadFilter()
  filter.type=type
  filter.frequency.value=cutoff
  filter.Q.value=q
  filter.connect(destination)
  return filter
}
export function loop(c,buffer,dest,offset=0,rate=1,at=0){
  const node=c.createBufferSource()
  node.buffer=buffer
  node.loop=true
  node.playbackRate.value=rate
  node.connect(dest)
  node.start(at,offset)
  return node
}

// Leave normal listening levels untouched. Allow for simultaneous music
// crossfades, tunnel reflections and clutch hits with all sliders at 100%.
export function output(c){
  const ceiling=c.createWaveShaper()
  ceiling.curve=Float32Array.from({length:8193},(_,i)=>{
    const x=(i-4096)/2048,a=Math.abs(x)
    return a<.64?x:Math.sign(x)*(.64+.22*Math.tanh((a-.64)/.22))
  })
  ceiling.connect(c.destination)
  return fader(c,ceiling,.5)
}
