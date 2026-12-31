import {clamp,mod,rng,smooth} from './route.js'
import {engine,readEngine} from './engine.js'
import {band,envelope,fader,loop,output} from './mixer.js'
import {media} from './media.js'

// All masters are local, original recordings generated for Endless Road.
export const playlist=[
  ['daybreak','First Light'],['drift','Slow Water'],['pass','Above the Pass'],
  ['needles','Through the Pines'],['ebb','Afterglow']
]
// The mechanical dial has one more detent than the automatic changer.
const overrun=playlist.length
const record=i=>i===overrun?['1984','First Light · 1984']:playlist[i]
const fadeTime=5.8
const preloadTime=20
const volumes={gain:.72,level:.55,nature:.82}

function scenery(c,destination,volume){
  const env=fader(c,destination,volume)
  const buffer=c.createBuffer(2,c.sampleRate*7,c.sampleRate)
  const rand=rng(73429)
  for(let h=0;h<2;h++){
    const p=buffer.getChannelData(h)
    for(let i=0;i<p.length;i++)p[i]=rand()*2-1
  }
  const wash=(cut,q,offset)=>{
    const gain=fader(c,env,0)
    const focus=band(c,gain,'bandpass',cut,q)
    const pan=c.createStereoPanner()
    pan.connect(focus)
    const source=loop(c,buffer,pan,offset)
    return {gain:gain.gain,tone:focus.frequency,pan:pan.pan,source}
  }
  const breeze=wash(1260,.52,.6)
  const air=wash(200,.89,4.21)
  const river=wash(852,.36,3.2)
  const hiss=wash(2600,.64,5.58)
  const swash=wash(340,.64,2)
  let motor
  return {road:env,gain:env.gain,start(samples){
    motor=engine(c,samples,env,buffer)
  },drive(v,r,t,rejoin){
    const speed=v.speed,run=speed/18
    const set=(p,n)=>envelope(p,n,t,.128)
    const outside=v.cockpit?(v.open?.67:.36):1
    const wind=1+.187*Math.sin(t*.41)+.045*Math.sin(t*2.86)
    motor?.(v,r,t,rejoin)
    set(breeze.gain,(.009+.039*run**1.7)*outside*wind*(1-r.tunnel*.81))
    set(breeze.tone,841+351*run)
    set(air.gain,(.016+.113*run**1.66)*wind*outside*(1-r.tunnel*.78))
    set(air.tone,90+run*128)
    const distance=r.cataract?r.cataract.s-r.d:200
    const spray=1/(1+(distance/19)**2)
    const roar=r.crossing?smooth(85,4,Math.max(r.crossing.from-r.d,r.d-r.crossing.to)):0
    set(river.gain,(roar*.128+spray*.267)*outside)
    set(river.tone,497+spray*601+roar*440)
    set(river.pan,clamp(-.73*spray+(r.crossing?.flow||0)*.22*roar,-1,1))
    set(hiss.gain,(spray*.083+roar*.028)*outside)
    set(hiss.pan,-.72*spray)
    const wave=(.78+.22*Math.sin(t*1.36))
    set(swash.gain,(r.coast*.096+r.lake*.033)*outside*wave)
    set(swash.pan,.72*r.lake-.72*r.coast)
  }}
}

export class Sound {
  constructor(onSong=()=>{},error=console.warn) {
    this.onSong=onSong
    this.error=error
    this.enabled=false
    this.rejoin=false
    this.radio=true
    Object.assign(this,volumes)
    this.index=0
    this.offset=0
    this.version=0
    this.stopped=false
    this.tracks=new Map()
  }
  get title(){return record(this.index)[1]}
  get retro(){return this.index===overrun}
  get groove(){
    const elapsed=this.ctx.currentTime-this.live.since
    return this.retro?mod(elapsed,this.live.duration):clamp(elapsed,0,this.live.duration-.01)
  }
  async decode(name,signal) {
    return media('sound/'+name+'.mp3',async blob=>this.ctx.decodeAudioData(await blob.arrayBuffer()),undefined,signal)
  }
  track(i){
    if(!this.tracks.has(i)){
      const result=this.decode(record(i)[0]).catch(e=>{this.tracks.delete(i);throw e})
      this.tracks.set(i,result)
    }
    return this.tracks.get(i)
  }
  // The loading radio and the car share a single context, music bus and
  // playing source. Don't run wind, tyres and engine loops under the cover.
  openRadio(context){
    if(this.ctx)return
    const c=this.ctx=context||new AudioContext({latencyHint:'interactive'})
    const master=this.master=fader(c,output(c),0)
    this.bus=band(c,master,'lowpass',17000)
    this.speaker=band(c,this.bus,'highpass',49)
    this.music=fader(c,this.speaker,this.level*.692)
  }
  listen(context){
    // The explicit play gesture can restore silent sliders. Don't
    // override a saved zero when deciding whether to auto-start.
    this.gain ||= volumes.gain
    this.level ||= volumes.level
    this.openRadio(context)
    this.toggle(true)
    // A permitted loading-radio gesture can fetch the starter in time
    // for ignition. Leave the car completely silent under the cover.
    this.preloadEngine()
  }
  // The phone, loading radio and drive share one decode. Failure before
  // the car starts is nonfatal. Opening the drive retries that bank.
  preloadEngine(){
    return this.samples??=readEngine(this.ctx).catch(()=>null)
  }
  open(context){
    this.openRadio(context)
    if(this.ready)return this.ready
    this.env??=scenery(this.ctx,this.master,this.nature)
    const samples=this.samples
    this.samples=samples?samples.then(b=>b||readEngine(this.ctx)):readEngine(this.ctx)
    this.ready=this.samples.then(b=>this.env.start(b)).catch(e=>{
      // Keep the radio and wind alive. A new sound-on gesture can
      // retry just the failed bank without spawning another mix.
      this.ready=this.samples=null
      this.error(e)
    })
    this.adjust()
    return this.ready
  }
  adjust(){
    if(!this.ctx)return
    this.bark?.adjust()
    const t=this.ctx.currentTime
    envelope(this.master.gain,this.enabled&&!this.stopped?this.gain:0,t,.036)
    envelope(this.music.gain,this.level*.692,t)
    if(this.env)envelope(this.env.gain,this.screening?0:this.nature,t)
  }
  // The prologue and drive share a master and a single unlocked
  // AudioContext. Park a playing record at its current groove on replay.
  titles(on){
    this.screening=on
    if(on){
      this.version++
      this.pending=undefined
      if(this.live)this.offset=this.groove
      this.stopOld(.18)
    }else if(this.ctx){
      // A muted replay may have opened the shared context for the
      // first time. The next unmute must find a complete driving mix.
      this.open()
      if(this.enabled&&this.radio&&!this.live&&!this.loading)this.play(this.index,this.offset,1.7)
    }
    this.adjust()
  }
  toggle(on=!this.enabled) {
    if(!on&&this.enabled)this.rejoin=true
    this.enabled=on
    if(on){
      if(!this.ctx||this.env&&!this.ready)this.open()
      if(!this.stopped&&this.ctx.state!=='running')this.ctx.resume().catch(e=>this.error(e))
      if(!this.screening&&!this.live&&this.radio&&!this.loading)this.play(this.index,this.offset,.9)
    }
    this.adjust()
    this.suspend()
  }
  suspend(){
    clearTimeout(this.idle)
    if(this.ctx&&(this.stopped||!this.enabled))this.idle=setTimeout(()=>{
      if(this.stopped||!this.enabled)this.ctx.suspend().catch(e=>this.error(e))
    },180)
  }
  pause(stop){
    this.stopped=stop
    if(!this.ctx)return
    if(!stop&&this.enabled)this.ctx.resume().catch(e=>this.error(e))
    this.adjust()
    this.suspend()
  }
  stopOld(seconds){
    const old=this.live
    if(!old)return
    this.live=null
    const now=this.ctx.currentTime
    old.gain.cancelAndHoldAtTime(now)
    old.gain.linearRampToValueAtTime(0,now+seconds)
    old.source.stop(now+seconds+.02)
  }
  async play(index,offset=0,cross=.54){
    const version=++this.version
    this.pending=index
    const c=this.ctx
    try{
      const buffer=await this.track(index)
      if(version!==this.version)return
      const now=c.currentTime
      this.stopOld(cross)
      const source=c.createBufferSource()
      source.buffer=buffer
      source.loop=index===overrun
      const channel=fader(c,this.music,0)
      source.connect(channel)
      channel.gain.linearRampToValueAtTime(1,now+cross)
      source.start(now,offset)
      this.live={source,gain:channel.gain,since:now-offset,duration:buffer.duration}
      this.offset=0;this.index=index
      this.onSong(this.title)
      // Crossfading sources keep their own references. Hold only the
      // playing master for most of the drive, especially at startup.
      for(const key of this.tracks.keys())if(key!==index)this.tracks.delete(key)
    }catch(e){
      if(version!==this.version)return
      // A failed skip shouldn't silence or relabel the playing song,
      // or trigger another download on every frame of a crossfade.
      if(this.live)this.live.retryAt=c.currentTime+10
      this.error(e)
    }finally{if(version===this.version)this.pending=undefined}
  }
  get loading(){return this.pending!==undefined}
  next(step=1){
    if(!this.enabled)this.toggle(true)
    this.radio=true
    const from=this.pending??this.index
    const to=step===1&&from===overrun-1?overrun:
      from===overrun&&step>0?0:mod(from+step,playlist.length)
    return this.play(to,0,.72)
  }
  musicToggle(){
    if(!this.enabled&&this.radio){this.toggle(true);return}
    this.radio=!this.radio
    if(this.radio){
      if(!this.enabled)this.toggle(true)
      if(!this.loading)this.play(this.index,this.offset,.35)
    }else{
      this.version++
      this.pending=undefined
      if(this.live)this.offset=this.groove
      this.stopOld(.22)
    }
  }
  // The film recorder supplies the presentation time of each picture
  // when scheduling the same mix into an OfflineAudioContext.
  update(v,r,at=this.ctx?.currentTime){
    this.bark?.update(v,at)
    if(!this.ctx||!this.enabled||this.stopped)return
    this.env.drive(v,r,at,this.rejoin)
    this.rejoin=false
    envelope(this.speaker.frequency,v.cockpit?97:47,at)
    envelope(this.bus.frequency,v.cockpit?9130:17500,at)
    this.advanceRadio(at)
  }
  advanceRadio(at=this.ctx?.currentTime){
    if(!this.enabled||this.stopped||this.retro)return
    const live=this.live
    if(live&&this.radio&&!this.loading&&!(at<live.retryAt)){
      const remaining=live.duration-(at-live.since)
      const next=(this.index+1)%playlist.length
      if(remaining<fadeTime)this.play(next,0,fadeTime)
      else if(remaining<preloadTime&&!live.preloaded){
        live.preloaded=true
        this.track(next).catch(()=>{}) // Retry at the actual transition.
      }
    }
  }
}
