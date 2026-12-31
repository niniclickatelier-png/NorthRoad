import {deferred,clockOrigin,listeners} from '../platform.js'
import {icon} from '../icons.js'
import {compactGraphics} from '../picture.js'
import {titleReel} from './title-reel.js'
import {wakeClock} from './clock.js'
import {audioClock} from '../audio-clock.js'
import {soundtrack} from './sound.js'
import {IntroPace} from './pace.js'
import {boot,caption,chapter,modern,pullback,cabinSeconds,length,prepareAt,advanceTitle,projectionLimit,limit,snap,liveFrame,nextExposure,fps,maxStep} from './timeline.js'

const template=resume=>`
  ${resume?'<div class="leader" aria-hidden="true"></div>':`
  <canvas class="solid" aria-hidden="true"></canvas>
  <div class="leader" aria-hidden="true"></div>
  <canvas class="plot" aria-hidden="true"></canvas>`}
  <div class="supers" aria-live="polite" aria-atomic="true">
    <div><span></span><i></i><b></b></div>
    <p></p>
  </div>
  <div class="foot">
    <div class="switches">
      <button type="button" id="intro-audio" aria-pressed="false"></button>
      <label class="format">${icon('settings')}<span></span></label>
    </div>
    <div class="arrival">
      <span class="eta" role="timer" aria-label="Time left in the intro"></span>
      <div class="transfer">
        <div><span>Loading the Alps</span><b>0%</b></div>
        <progress max="100" value="0" aria-label="Preparing the drive"></progress>
      </div>
      <button type="button" id="intro-skip" aria-label="Skip intro" title="Skip intro (Space)" hidden>Skip intro ${icon('next')}</button>
    </div>
  </div>`

export function screening({prefs,sound,params,quality,select,traffic,resume,commit}){
  const root=document.createElement('section')
  root.id='screening'
  root.setAttribute('aria-label','Endless Road opening film')
  if(resume)root.dataset.resume=resume
  root.innerHTML=template(resume)
  document.documentElement.classList.add('projecting')
  document.body.append(root)
  const get=q=>root.querySelector(q)
  const card=get('.supers'),format=get('.format')
  const skip=get('#intro-skip'),audio=get('#intro-audio'),meter=get('progress')
  const eta=get('.eta')
  // Settings replay and the capture tools use the complete master.
  const pace=!resume&&select&&!params.has('rehearse')?new IntroPace(compactGraphics?1.8:0):null
  eta.hidden=!pace
  const abort=new AbortController(),{signal}=abort
  const done=deferred()
  const measure=params.has('rehearse')||params.has('introStats')
  let clock=0,motion=0,progress=0,prior,raf,synced=-1,serial=-1
  let scene,preparing,prepared=false,ready=false,leaving=false,closed=false
  let survey,prepareAfter=0
  const exit=deferred()
  const inFlight=new Set()
  let painted=-Infinity,shown=false,paused=!resume&&params.has('rehearse'),resized=true
  let wakeAt=0,completed=-Infinity,timer,deadline=Infinity
  const reel=resume?null:titleReel(root,sound,({loaded,transferred})=>{
    pace?.artwork(loaded)
    traffic?.(transferred)
  })
  let listening=false,lastBeat=-Infinity
  const wakeDue=()=>{if(performance.now()>=deadline-.8)pulse()}
  const cadence=wakeClock(wakeDue)
  function beat(){
    if(clock<modern||paused||leaving||closed||document.hidden)return
    const now=performance.now()
    if(now-lastBeat>88)cadence(false)
    lastBeat=now
    wakeDue()
  }
  function label(){
    const on=!!(sound.enabled&&sound.ctx?.state==='running')
    // Register at audio unlock, before the first live exposure. The
    // historic worker gets the beats directly until it returns its port.
    if(on&&!listening){
      listening=true
      audioClock(sound.ctx,sound.master,beat,signal)
    }
    const title=on?'Mute sound':'Enable sound'
    audio.setAttribute('aria-pressed',String(on))
    audio.setAttribute('aria-label',title)
    audio.title=title+' (M)'
    audio.innerHTML=icon(on?'sound':'mute')+'<span>Sound '+(on?'on':'off')+'</span>'
  }
  const listen=listeners(signal)
  const mix=soundtrack(sound,signal,label)
  label()
  if(!prefs.muted&&(!resume||resume==='key'))mix.permitted()
  if(select&&!select.disabled){
    const qualityMenu=select.cloneNode(true)
    format.append(qualityMenu)
    function pick(){
      get('.format span').textContent=qualityMenu.value
      if(qualityMenu.value===select.value)return
      select.value=qualityMenu.value
      select.dispatchEvent(new Event('change'))
    }
    qualityMenu.value=quality
    listen(qualityMenu,'change',pick)
    pick()
  }else format.remove()

  function update(value,detail){
    if(closed)return
    progress=Math.max(progress,value)
    meter.value=progress
    get('.transfer b').textContent=Math.floor(progress)+'%'
    get('.transfer').title=detail
  }
  function wake(){
    wakeAt=performance.now()+4100
    root.classList.remove('quiet')
  }
  function style(t){
    const c=resume?{index:-1,opacity:0}:caption(t)
    if(serial!==c.index){
      serial=c.index
      get('.supers span').textContent=c.year
      get('.supers b').textContent=c.number?'0'+c.number+' / 05':''
      get('.supers p').textContent=c.title
    }
    card.style.opacity=c.opacity
    if(pace){
      const left=pace.remaining
      const line=left==null?'Estimating…':'~'+Math.max(1,Math.round(left))+'s left'
      if(eta.textContent!==line)eta.textContent=line
    }
    root.classList.toggle('boot',t<boot)
    root.classList.toggle('visible',t>boot+.95)
    root.classList.toggle('quiet',ready&&performance.now()>wakeAt)
    root.classList.toggle('digital',chapter(t)===4)
    root.classList.toggle('cabin',t>=pullback)
    const {zoom,blur}=snap(t)
    root.style.setProperty('--snap',zoom)
    // A full-screen CSS blur makes WebKit composite another high-DPR
    // backing surface over WebGPU. Preserve the optical zoom on phones.
    const filter=blur&&!compactGraphics
    root.style.setProperty('--blur',filter?(blur*3.9)+'px':'0px')
    if(prepared){
      const road=document.getElementById('road')
      road.style.transform=blur||zoom!==1?'scale('+zoom+')':''
      road.style.filter=filter?'blur('+blur*3.9+'px)':''
    }
    root.classList.toggle('live',t>=modern&&prepared)
  }
  function sync(force=false,wait=false){
    const now=performance.now()
    if(!reel||shown||(!force&&now-synced<276&&!resized&&clock<modern))return
    synced=now
    const ratio=Math.min(2,window.devicePixelRatio||1,Math.sqrt((compactGraphics?540000:2304000)/Math.max(1,innerWidth*innerHeight)))
    const hidden=document.hidden||clock>=modern
    const painted=reel.sync({t:Math.min(clock,modern),motion,width:Math.max(1,Math.round(innerWidth*ratio)),
      height:Math.max(1,Math.round(innerHeight*ratio)),at:clockOrigin+now,
      limit:projectionLimit(clock,progress,ready,prepared),rate:pace?.rate??1,
      hold:hidden||paused,hidden},wait&&!hidden)
    resized=false
    return painted
  }
  function close(){
    if(closed)return
    closed=true
    exit.resolve()
    cadence(false)
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    abort.abort()
    scene?.release()
    reel?.finish()
    root.remove()
    document.documentElement.classList.remove('projecting')
    const road=document.getElementById('road')
    road.style.filter=road.style.transform=''
    mix.finish()
    if(window.roadIntro===api)delete window.roadIntro
    // A device loss can close the film while depart awaits the GPU.
    // Settlement is idempotent even after a normal handoff.
    done.resolve(false)
  }
  function error(e){
    leaving=true
    done.reject(e)
  }
  async function depart(played,skipped=false){
    if(!ready||leaving||closed)return
    leaving=true
    exit.resolve()
    cadence(false)
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    skip.disabled=true
    if(!played){
      if(skipped)commit?.('skip')
      root.classList.add('leaving')
      reel?.finish()
    }
    try{
      await Promise.all(inFlight)
      await preparing
      if(closed)return
      await scene.finish(played)
      done.resolve(played)
    }catch(e){error(e)}
  }
  // A fresh WebContent process has no scene to seek through. Stay on
  // the current disk prompt while the *one* starting camera warms, then
  // join the unmodified real-time cut just before the hand reaches out.
  async function resumeKey(){
    const join=pullback+cabinSeconds(4.6)
    await scene.ignite(join)
    if(closed||leaving)return
    prepared=true
    prior=undefined
    clock=motion=painted=completed=join
    shown=true
    reel?.finish()
    style(clock)
    pulse()
  }
  async function prime(roll=false){
    if(!preparing||roll){
      const preload=!params.has('rehearse')||params.has('preroll')
      const cancelled=()=>closed||leaving
      // Run a spare handset exposure about every tenth of a second.
      // Even on a late download, avoid submitting the entire phone film
      // back-to-back on the same device that's presenting the title.
      const interval=()=>params.has('rehearse')?0:clock<modern-15?100:compactGraphics?50:0
      pace?.preparing()
      prepared=false
      const work=roll?scene.roll(cancelled):
        scene.prepare(()=>preload&&!cancelled()&&clock<modern-1.5,cancelled,interval,exit.promise,
          fraction=>pace?.camera(fraction))
      preparing=work.then(result=>{
        if(result===false){
          if(!cancelled())return resumeKey()
          return
        }
        prepared=true
        completed=painted=modern
      })
    }
    return preparing
  }
  async function expose(t,cut=false,fixed=false){
    if(closed||leaving)return
    const delta=cut?1/fps:limit(t-painted,.001,.16)
    const frame=scene.paint(t,delta,cut,inFlight.size,fixed)
    painted=t
    inFlight.add(frame)
    try{
      const sample=await frame
      completed=fixed?t:Math.max(completed,t)
      if(commit&&scene.ignition?.run===1){
        commit('running')
        commit=null
      }
      if(measure)api.onFrame?.(t,sample)
    }finally{inFlight.delete(frame)}
    // A late exposure may be waiting for a queue slot. A completion is
    // an opportunity to draw now, even when rAF is still coalesced.
    if(!fixed&&liveFrame(clock)>painted)pulse(true)
  }
  function advance(){
    if(closed||leaving)return
    raf=requestAnimationFrame(advance)
    pulse()
  }
  // Canvas presentation and timer callbacks can stall independently,
  // especially while the GPU is retiring the last OffscreenCanvas.
  // Both read the same monotonic clock and test the same exposure number.
  function wakeFrame(){
    timer=null
    deadline=Infinity
    pulse()
  }
  function pulse(retired=false){
    if(document.hidden||paused||closed||leaving)return
    if(resume&&!prepared)return
    const time=performance.now()
    if(!retired&&time-prior<3&&time<deadline-.6)return
    const dt=prior===undefined?0:Math.max(0,(time-prior)*.001)
    prior=time
    const rate=pace?.step(clock,dt,prepared)??1
    if(clock<modern){
      motion+=dt
      const last=clock
      clock=advanceTitle(clock,dt,progress,ready,prepared,rate)
      const mayPrepare=ready&&time>=prepareAfter
      if(mayPrepare&&clock>=prepareAt.lake&&!survey){
        const request=scene.prefetch(data=>pace?.survey(data))
        survey=Promise.race([request,exit.promise])
      }
      if(mayPrepare&&clock>=prepareAt.live&&!preparing)prime().catch(error)
      // Bring the main camera up to speed while the HD era is visible.
      if(prepared&&last<prepareAt.roll&&clock>=prepareAt.roll)prime(true).catch(error)
      sync(chapter(last)!==chapter(clock))
      // Some compositors coalesce callbacks when only the transferred
      // canvas changes. Keep the titles and sound running on those hosts.
      if(clock<modern&&!timer){
        const delay=clock>modern-.32?1000/(2*fps):80
        deadline=time+delay
        timer=setTimeout(wakeFrame,delay)
      }
    }else{
      clock=Math.min(length,clock+Math.min(dt,maxStep))
      motion+=dt
    }
    if(clock>=modern&&prepared){
      // The first live frame was presented behind the title in prime.
      if(!shown&&!params.has('rehearse')){
        shown=true
        reel?.finish()
      }
      // A silent, blocked or suspended device still has the worker.
      if(time-lastBeat>88)cadence(true)
      if(clock>=length&&painted>=length-1/fps-.001){depart(true);return}
      // Queue at most one picture behind the current one. If the GPU is
      // busy, resume on the correct frame for the sound and the captions.
      const sample=nextExposure(clock,painted,inFlight.size)
      if(sample>painted&&inFlight.size<2)expose(sample).catch(error)
      const due=time+Math.max(.004,sample+1/fps-clock)*1000
      if(Math.abs(due-deadline)>.05){
        clearTimeout(timer)
        deadline=due
        timer=setTimeout(wakeFrame,Math.max(1,Math.ceil(due-performance.now())))
      }
    }
    style(clock)
    mix.mix(clock,motion)
  }
  listen(audio,'click',()=>{mix.toggle();wake()})
  listen(skip,'click',()=>depart(false,true))
  listen(window,'pointermove',wake)
  listen(window,'pointerdown',wake)
  listen(window,'resize',()=>{resized=true;sync(true)})
  listen(document,'visibilitychange',()=>{
    prior=undefined
    if(document.hidden){
      cadence(false)
      clearTimeout(timer);timer=null;deadline=Infinity
    }
    sync(true)
    mix.suspend(document.hidden)
  })
  listen(window,'keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.repeat)return
    wake()
    if(e.target.matches('select,button')&&['Space','Enter'].includes(e.code))return
    if(e.code==='KeyM')mix.toggle()
    else if(ready&&['Space','Enter','Escape'].includes(e.code))depart(false,true)
    else return
    e.preventDefault()
  })
  const api={close,progress:update,
    estimate:(seconds,bandwidth,bytes)=>{
      if(resume&&!ready){
        eta.hidden=seconds==null
        eta.textContent='~'+Math.max(1,Math.round(seconds))+'s left'
      }
      pace?.estimate(seconds,bandwidth,bytes)
    },
    run(live){
      scene=live
      // A cold phone may already be in the HD era when Skip appears.
      // Give it a chance to leave before requesting a second corridor
      // and the waterfall geometry, which can otherwise outlive Skip.
      if(compactGraphics&&!params.has('rehearse'))prepareAfter=performance.now()+1800
      pace?.ready()
      ready=true
      if(resume){
        eta.hidden=true
        if(resume!=='key'){
          depart(false)
          return done.promise
        }
        preparing=resumeKey()
        preparing.catch(error)
      }
      get('.transfer').hidden=true
      skip.hidden=false
      format.hidden=true
      wake()
      style(clock)
      sync(true)
      return done.promise
    },
    get time(){return clock},get frame(){return completed},get ready(){return ready},
    get ignition(){return scene?.ignition},
    get survey(){return survey},
    get remaining(){return pace?pace.remaining:length-clock},
    get duration(){return length},skip:()=>depart(false,true)}
  // Explicit frame inspection for the capture tools. A normal visit has
  // no scrub clock and cannot force an early handoff.
  if(measure)api.metrics=()=>scene?.profile
  if(!resume&&params.has('rehearse')){
    api.seek=async (time,step=false)=>{
      paused=true
      cadence(false)
      const t=limit(time,0,length)
      await Promise.all(inFlight)
      if(t>=modern){
        if(!ready)throw Error('Wait for the graphics preflight before seeking into the car.')
        await prime()
        if(closed||leaving)return clock
        await expose(t,!step||t<=painted||t-painted>.1,true)
      }else if(prepared)painted=completed=-Infinity
      clock=motion=t
      prior=undefined
      const visible=sync(true,true)
      style(clock)
      await visible
      return clock
    }
    api.play=()=>{prior=undefined;paused=false;sync(true)}
  }
  window.roadIntro=api
  if(resume){
    root.classList.add('visible','boot')
    card.hidden=true
    format.hidden=true
    get('.transfer span').textContent='Resuming the drive'
  }else style(0)
  sync(true)
  raf=requestAnimationFrame(advance)
  return api
}
