import {play} from './play.js'
import {fader} from '../mixer.js'

// Three little woofs cut into 350 ms slots. Route through the same
// Road and Master faders as the motor, independent of radio playback.
export function puppyVoice(sound){
  let pending,buffer,active,called=false,attempt=-1
  function fade(){
    if(!active)return
    const now=sound.ctx.currentTime
    const {level,source}=active
    level.gain.setValueAtTime(level.gain.value,now)
    level.gain.linearRampToValueAtTime(0,now+.018)
    source.stop(now+.024)
    active=null
  }
  function stop(){
    called=false
    attempt=-1
    pending?.abort()
    pending=null
    fade()
  }
  function audible(){
    return sound.enabled&&sound.gain&&sound.nature&&!sound.screening&&!sound.stopped&&sound.ctx&&sound.env
  }
  return {
    stop,
    adjust(){if(!audible())fade()},
    update(v,at){
      if(!v.wishes||v.boarding)return stop()
      const {cue,call,trip,take}=play(v)
      // Consume the entire cue even if muted, decoding or braking.
      // Crossing the lean threshold twice must not retrigger a bark.
      const start=call&&!called
      called=cue
      if(!audible())return fade()
      if(!buffer&&!pending&&attempt!==trip){
        attempt=trip
        const request=pending=new AbortController()
        sound.decode('bark',request.signal).then(data=>{
          if(!request.signal.aborted)buffer=data
        }).catch(()=>{}).finally(()=>{
          if(pending===request)pending=null
        })
      }
      if(!start||!buffer)return
      const ctx=sound.ctx
      const source=ctx.createBufferSource()
      const pan=ctx.createStereoPanner()
      pan.pan.value=v.cockpit?.34:.08
      pan.connect(sound.env.road)
      const level=fader(ctx,pan,v.cockpit?.18:.145)
      source.buffer=buffer
      source.connect(level)
      active={source,level}
      source.onended=()=>{
        if(active?.source===source)active=null
        level.disconnect()
        pan.disconnect()
      }
      source.start(at,take*.35,.35)
    }
  }
}
