import {arrival} from './visits.js'

// Four short effects on a single mono reel. Keep the deck separate
// from the music crossfader and the drivetrain. A muted drive fetches
// nothing and discards silent events, never playing them on unmute.
const cues={
  horn:[0,.54,.36],
  land:[.552,1.748,.31],
  fly:[2.30,1.12,.29],
  belt:[3.423,.72,.12]
}
export function foley(sound){
  let pending,buffer,bird,leaving,cycle,lastHorn=-Infinity
  const sources=new Map()
  function fade(now,birdOnly=false){
    for(const [source,{gain,name}] of sources){
      if(birdOnly&&name==='horn')continue
      gain.gain.setValueAtTime(gain.gain.value,now)
      gain.gain.linearRampToValueAtTime(0,now+.035)
      source.stop(now+.04)
      sources.delete(source)
    }
  }
  function play(name,v,now,rate=1){
    const c=sound.ctx
    if(!buffer||!c||!sound.enabled||!sound.nature||sound.screening||sound.stopped)return
    const [from,duration,volume]=cues[name]
    const gain=c.createGain(),source=c.createBufferSource()
    gain.gain.value=volume*sound.nature*(v.cockpit?.68:1)
    source.buffer=buffer
    source.playbackRate.value=rate
    source.connect(gain)
    gain.connect(sound.bus)
    sources.set(source,{gain,name})
    source.onended=()=>{sources.delete(source);gain.disconnect()}
    source.start(now,from,duration)
  }
  return {
    stop:()=>fade(sound.ctx?.currentTime),
    update(v,now=sound.ctx?.currentTime){
      if(sound.enabled&&sound.ctx&&sound.nature&&!pending){
        pending=sound.decode('wayside').then(b=>{buffer=b}).catch(()=>{})
      }
      const visits=v.visits
      if(visits.honked!==lastHorn){
        lastHorn=visits.honked
        if(v.time-lastHorn<.25)play('horn',v,now)
      }
      if(bird!==visits.kea){
        if(bird)fade(now,true)
        bird=visits.kea
        leaving=false
        cycle=-1
        if(bird&&bird.leaving===null&&bird.age<.28)play('land',v,now,.84)
      }
      if(!bird||leaving)return
      if(bird.leaving!==null){
        // A blip can interrupt the approach or the pull. Don't play
        // the sound of claws touching the rack after taking flight.
        fade(now,true)
        leaving=true
        play('fly',v,now)
      }else if(bird.age>arrival&&bird.tug!==undefined&&bird.tug!==cycle){
        cycle=bird.tug
        play('belt',v,now,cycle%2?.87:1)
      }
    }
  }
}
