import {boot,diskCue,eras,glass,modern,pullback,cabinSeconds,poseTime,crank,ease,limit,chapter,contacts,maxStep} from './timeline.js'

const clicks=[
  ...glass.map(({at},i)=>[at,[0,1,3,2,0][i],.67,1+.024*(i-2)]),
  [pullback+cabinSeconds(contacts.touch),4,.154,1.41],
  [pullback+cabinSeconds(contacts.unlock),5,.366,1.16],
  [pullback+cabinSeconds(contacts.ignition),6,.51,1.05],
  [pullback+crank,7,.637,.98],
  [pullback+cabinSeconds(contacts.release),4,.49,.95]
]
// Peak of each half-second recording. On the key clips a soft initial
// scrape leads the louder latch by as much as 90 ms.
const strike=[.036,.038,.035,.035,.111,.119,.126,.107]

// A small PC speaker and the damped knocks of a stepper motor. Render
// locally so the disk is audible even with every download still pending.
// The whole cue is seekable when the player grants sound partway in.
export function diskSound(ctx){
  const rate=24000
  const buffer=ctx.createBuffer(1,rate*boot,rate)
  const data=buffer.getChannelData(0)
  const wave=(hz,t)=>Math.sin(2*Math.PI*hz*t)
  function write(start,duration,sample){
    const offset=Math.round(start*rate)
    for(let i=0;i<duration*rate;i++)data[offset+i]+=sample(i/rate)
  }
  const beep=(at,duration)=>write(at,duration,t=>
    .052*ease(0,.004,t)*ease(duration,duration-.019,t)*(wave(898,t)+.21*wave(2694,t)))
  beep(.084,.062)
  beep(diskCue.ready,.092)
  let seed=912
  for(const [at,steps] of [[diskCue.enter,5],[diskCue.read,3],[1.37,4],[1.76,2],[1.97,1]]){
    for(let step=0;step<steps;step++){
      write(at+.024*step+.002*step**2,.061,t=>{
        seed=(Math.imul(seed,1664525)+1013904223)>>>0
        const tick=(seed/2147483648-1)*Math.exp(-650*t)
        const ring=wave(1520,t)*Math.exp(-314*t)+wave(315,t)*Math.exp(-119*t)
        return .064*(tick+ring)*(step?.53:1)
      })
    }
  }
  return buffer
}

// All effects route into the same user-controlled audio master. A short
// scheduling horizon is important when the framebuffer is still warming.
export function soundtrack(sound,signal,update){
  let session,bus,candidate,engine,foley,disk,scheduledThrough,last=0
  const sources=new Set()
  const before=sound.stopped
  sound.titles(true)
  sound.pause(document.hidden)
  function closeCandidate(){
    if(!candidate)return
    candidate.onstatechange=null
    candidate.close().catch(()=>{})
    candidate=null
  }
  function stop(){
    for(const node of sources)node.stop()
    sources.clear()
    engine=foley=disk=null
  }
  function track(source){
    sources.add(source)
    source.onended=()=>sources.delete(source)
    return source
  }
  function sample(buffer,destination,offset,duration,gain,rate,wait,at){
    const {context:c}=destination
    const voice=track(c.createBufferSource()),out=c.createGain()
    voice.buffer=buffer
    voice.playbackRate.value=rate
    voice.connect(out).connect(destination)
    const when=at+Math.max(0,wait)
    const end=when+duration/rate
    out.gain.setValueAtTime(0,when)
    out.gain.linearRampToValueAtTime(gain,when+.005)
    out.gain.setValueAtTime(gain,Math.max(end-.061,when+.006))
    out.gain.linearRampToValueAtTime(0,end)
    voice.start(when,offset,duration)
    return voice
  }
  function start(){
    if(session)return session.ready
    const c=sound.ctx
    bus=c.createGain()
    bus.connect(sound.master)
    const cut=c.createBiquadFilter()
    cut.type='lowpass'
    cut.Q.value=.49
    cut.connect(bus)
    const synth=['square','sawtooth','triangle'].map(type=>{
      const osc=track(c.createOscillator()),fader=c.createGain()
      osc.type=type
      fader.gain.value=0
      osc.connect(fader).connect(cut)
      osc.start()
      return {freq:osc.frequency,volume:fader.gain}
    })
    session={c,cut,synth}
    const clips=['detents','turnover'].map(name=>
      sound.decode(name).then(buffer=>{if(!signal.aborted)session[name]=buffer}).catch(sound.error))
    // Reuse the loop boundaries already cut for the car. Only the phone
    // voice is connected here, before the live engine takes over.
    if(sound.preloadEngine)clips.push(sound.preloadEngine().then(bank=>{
      if(!signal.aborted)session.boxer=bank?.cruise
    }).catch(sound.error))
    return session.ready=Promise.all(clips)
  }
  function enable(){
    try{
      if(candidate)candidate.onstatechange=null
      sound.openRadio(candidate)
      candidate=null
      sound.gain||=.72
      sound.toggle(true)
      start()
      sound.ctx.onstatechange=update
      update()
    }catch(err){sound.error(err)}
  }
  function permitted(){
    if(sound.enabled)return enable()
    if(sound.ctx||document.hidden||!sound.gain)return
    try{
      // Observe an already-permitted browser, never await autoplay.
      candidate??=new AudioContext({latencyHint:'interactive'})
      candidate.onstatechange=()=>{
        if(candidate?.state==='running'&&!document.hidden&&!signal.aborted)enable()
      }
      candidate.onstatechange()
    }catch{closeCandidate()}
  }
  function toggle(){
    if(sound.enabled&&sound.ctx.state==='running'){
      sound.toggle(false)
      park()
      update()
    }else enable()
  }

  // Muting advances the picture while the AudioContext can stop. Retire
  // sampled voices under the master fade and re-cue at the new playhead.
  function park(){
    if(!session)return
    const {c,detents,disk:read}=session
    for(const voice of sources)if(voice.buffer){
      const immediate=voice.buffer===detents||voice.buffer===read
      voice.stop(c.currentTime+(immediate?0:.139))
    }
    engine=foley=disk=null
    scheduledThrough=undefined
  }

  // An explicit audio time lets the offline film use this same mix.
  function mix(t,moving,at=session?.c.currentTime){
    const previous=last
    last=t
    if(!session||!sound.enabled||sound.stopped){
      scheduledThrough=undefined
      return
    }
    const {c,detents,turnover,boxer,cut,synth}=session
    // The disk and the worker follow wall time through foreground
    // loading stalls. A late callback here is not a seek.
    if(t<previous||(previous>=boot&&t-previous>.69)){
      engine?.stop()
      foley?.stop()
      disk?.stop()
      engine=foley=disk=null
      scheduledThrough=undefined
    }
    if(t<boot){
      if(!disk&&t<diskCue.ready+.09){
        session.disk??=diskSound(c)
        disk=sample(session.disk,bus,t,boot-t,1,1,0,at)
      }
      return
    }
    // The same small engine changes from a pulse counter to a filtered
    // sampled loop. No song is played on top of the ignition foley.
    const epoch=chapter(t)
    const rev=(moving-boot)%6.56
    const pitch=limit(rev*.27)*.35+.78-.226*ease(5.76,6.56,rev)
    const base=(pitch+.027*Math.sin(moving*5.33))*64
    // When the optional loop isn't in the build, carry the existing
    // arcade texture quietly under the later titles until the phone
    // moves away. It must be silent before the hand reaches the key.
    const pose=poseTime(t-pullback)
    const bed=boxer?0:.32*ease(3.78,.06,pose)
    const on=ease(eras[0].ink,boot+3.3,t)*(bed+(1-bed)*ease(eras[4].at+2,eras[3].at-1,t))
    const set=(param,x)=>param.setTargetAtTime(x,at,.052)
    set(cut.frequency,[295,518,1100,1400][Math.min(3,epoch)])
    for(const [i,voice] of synth.entries()){
      const f=base*[1,1.51,2.02][i]
      set(voice.freq,epoch===0?Math.round(f/12)*12:epoch===1?Math.round(f/4)*4:f)
      set(voice.volume,on*(i===0?.036:epoch>=i?.047:0))
    }
    const loopAt=eras[2].at+2
    if(boxer&&t>loopAt&&pose<4&&!engine){
      const speaker=c.createBiquadFilter(),gain=c.createGain()
      speaker.type='highpass'
      gain.gain.value=0
      const voice=track(c.createBufferSource())
      voice.buffer=boxer
      voice.loop=true
      voice.connect(speaker).connect(gain).connect(cut)
      voice.start(at,0)
      engine={gain:gain.gain,pitch:voice.playbackRate,small:speaker.frequency,stop:()=>{voice.stop();gain.disconnect()}}
    }
    if(engine){
      const away=ease(.06,2.71,pose)
      set(engine.pitch,pitch*.84)
      set(engine.gain,.182*ease(loopAt,eras[3].at+4,t)*(1-.62*away)*ease(3.78,1.9,pose))
      set(engine.small,42+away*771)
      set(cut.frequency,835+ease(eras[3].at+3,modern-1.5,t)*2820)
    }
    // On a late frame or an unmute, trim the lead-in instead of delaying
    // the impact. Preserve at least the 5 ms gain ramp before the hit.
    if(detents){
      const horizon=t+.17
      for(const [time,i,gain,rate] of clicks){
        if(time>horizon||time<t-maxStep)continue
        if(scheduledThrough==null?time<t:time<=scheduledThrough)continue
        const delay=time-t-strike[i]/rate
        const skip=limit(-delay*rate,0,strike[i]-.008)
        sample(detents,bus,i*.5+skip,(i<4?.238:.405)-skip,gain,rate,delay,at)
      }
      scheduledThrough=horizon
    }
    const turn=t-pullback-crank
    if(turnover&&!foley&&turn>=-.04&&turn<7.26){
      const skip=Math.max(0,turn)
      foley=sample(turnover,bus,skip,7.56-skip,.82,1,-turn,at)
    }
  }
  function suspend(hidden){
    if(hidden)park()
    sound.pause(hidden)
    if(!hidden&&!session&&candidate)permitted()
  }
  function finish(){
    closeCandidate()
    if(sound.ctx)sound.ctx.onstatechange=null
    if(bus){
      bus.gain.setTargetAtTime(0,bus.context.currentTime,.052)
      setTimeout(()=>{stop();bus.disconnect()},380)
    }
    sound.pause(before||document.hidden)
    sound.titles(false)
  }
  return {toggle,permitted,mix,suspend,finish,prepare:start}
}
