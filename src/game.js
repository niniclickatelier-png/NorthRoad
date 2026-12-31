import {deferred,checkAbort} from './platform.js'
import {allocationFailure} from './gpu-allocation.js'
import {Drive} from './drive.js'
import {Director,lenses} from './director.js'
import {Cadence,Adaptive,ExposureQueue} from './cadence.js'
import {hud} from './hud.js'
import {followPrompt} from './follow.js'
import {valid} from './loader.js'
import {audioClock} from './audio-clock.js'
import {tickerGate,stopTicker} from './ticker.js'
import {input} from './input.js'
import {mod,clamp,chapters,chapterAt,LENGTH} from './route.js'
import {atRest,take} from './intro/take.js'
import {length as filmLength} from './intro/timeline.js'
import {screening} from './intro/screening.js'
import {compileView} from './gpu.js'
import {graphicsDetail,graphicsFailure,offerRestart} from './graphics.js'
import {dashboardTap} from './encounters/dashboard.js'
import {Visits} from './encounters/visits.js'
import {cast} from './encounters/cast.js'
import {foley} from './encounters/foley.js'
import {paintwork} from './paint.js'

export async function game(canvas,params,loading,{realtime,dimensions}){
  const start=performance.now()
  const {prefs,quality,sound,trial}=loading
  const gl=!!loading.context
  let presented=loading.presented
  const resumeCabin=loading.resume==='key'||loading.resume==='running'
  const view=resumeCabin?2:clamp(Math.floor(+params.get('view')||0),0,lenses.length-1)
  const drive=new Drive(loading.start)
  const v=drive.state
  // Single entry point for a stationary start. Cuts into the route and
  // chapter seeks are already moving and must never replay the starter.
  if(loading.resume==='running')atRest(drive,filmLength)
  else if(!loading.start&&!params.has('rolling')&&!(loading.resume&&params.has('s')))drive.ignite()
  v.shake=typeof prefs.shake==='number'?clamp(prefs.shake):+!matchMedia('(prefers-reduced-motion: reduce)').matches
  const director=new Director(view)
  const cadence=new Cadence()
  const paint=paintwork(v,gl?{...prefs,wishes:false}:prefs,window)
  v.open=!!prefs.open
  const app={started:false,paused:params.has('paused'),drive,director,sound,quality,action,redraw,camera,preset,seek,cadence}
  const follow=followPrompt(window)
  const ui=hud(app,()=>app.started&&!busy&&!document.hidden&&follow.claim())
  window.addEventListener('pagehide',follow.save)
  if(params.has('debug'))ui.debug()
  function save(){
    try{localStorage.setItem('longway.prefs',JSON.stringify({...paint.prefs(),open:app.requestedRoof??v.open,quality:gl?prefs.quality:loading?.quality??app.quality,
      encounters:gl?prefs.encounters:v.visits?.enabled??prefs.encounters,
      ...(gl&&prefs.wishes?{wishes:true,color:prefs.color}:{}),
      gain:sound.gain,nature:sound.nature,level:sound.level,shake:v.shake,muted:sound.ctx?!sound.enabled:prefs.muted}))}catch{}
  }
  window.addEventListener('pagehide',save)
  const dims=dimensions(quality)
  const adaptive=new Adaptive(dims.scale)
  let controls,ticker,timer,resizeTimer,stopped=false,repeat,pickup
  function halt(){
    stopped=true
    app.started=false
    app.paused=true
    clearTimeout(timer)
    clearTimeout(resizeTimer)
    ticker?.terminate()
    controls?.dispose()
    repeat?.close()
    cancelPickup()
    app.rt?.world.renderer.setAnimationLoop(null)
    sound.pause(true)
  }
  let preference
  loading.onAdapter=hint=>{preference=hint}
  function disconnect(info){
    if(app.disconnected)return
    app.disconnected=true
    if(!stopped)halt()
    app.quality='low'
    trial.clear()
    if(loading)return loading.retryGraphics(info,preference)
    save()
    offerRestart(v.s,graphicsDetail(info),preference)
  }
  loading.onDeviceLost=disconnect
  const rt=app.rt=await realtime(canvas,dims.width,dims.height,loading,quality)
  const {world,profile}=rt
  const {auto}=world
  // A tab can leave Safari's shared GPU process alive for the next page.
  // Release our device on departure, preserving back/forward snapshots.
  window.addEventListener('pagehide',event=>{
    if(event.persisted)return
    app.disconnected=true
    if(!stopped)halt()
    world.dispose()
  },{signal:world.signal})
  const sounds=foley(sound)
  let dirty=true,busy=false,wanted,priorCruise=true,refining=false
  let jump,redirect
  let stillView=null,renderingStill=null,epoch=0,unseen=0
  async function nextPaint(){
    await new Promise(resolve=>requestAnimationFrame(resolve))
    checkAbort(loading.signal)
  }
  let clock
  let wakeAt=Infinity
  function disarm(){
    clearTimeout(timer)
    wakeAt=Infinity
  }
  function timekeeper(){
    disarm()
    stopTicker(clock)
    const active=app.started&&!document.hidden&&!app.paused
    clock=ticker&&active&&tickerGate()
    ticker?.postMessage(clock||active)
  }
  const fail=e=>{
    if(stopped)return
    // WebKit may reject an in-flight GPU readback before resolving
    // device.lost. Both paths must reach the same restart prompt.
    if(graphicsFailure(e))return disconnect(e)
    halt()
    console.error(e)
    document.querySelector('#problem').textContent='The drive stopped. '+e.message+' Reload the page to restart.'
  }
  let pendingPicture=false
  function adjust(){
    const {width,height,scale}=dimensions(app.quality)
    adaptive.reset(scale)
    epoch++
    rt.resize(width,height)
    rt.scale?.(scale)
    redraw()
  }
  function queuePicture(){
    // Coalesce taps and resizes. Stop submitting frames until all work
    // using the old history, shadows, cloud chart and probe has retired.
    pendingPicture=true
    epoch++
    ui.update()
  }
  window.addEventListener('resize',()=>{
    if(!app.started)return
    clearTimeout(resizeTimer)
    resizeTimer=setTimeout(queuePicture,168)
  })
  function preset(q){
    if(stopped||gl||!valid(q)||q===app.quality)return
    trial.begin(q)
    app.quality=q
    queuePicture()
  }
  function redraw(){
    dirty=true
    ui.update();save()
  }
  function cancelPickup(){
    pickup?.abort()
    pickup=null
    v.boarding=false
    sound.bark?.stop()
  }
  // Opt in as a pair. Never hold up preflight or the intro for the
  // download, and start the animation and bark clocks together.
  async function board(){
    if(auto.companions||pickup)return
    const request=pickup=new AbortController()
    const signal=AbortSignal.any([world.signal,request.signal])
    v.boarding=true
    try{
      const {passengers,puppyVoice}=await import('./wishes/passengers.js')
      if(signal.aborted)return
      const crew=passengers(auto.body,world.light,auto.coachwork,signal)
      if(await crew.prepare(rt.prepareVisitor)){
        auto.companions=crew
        sound.bark=puppyVoice(sound)
        dirty=true
        return
      }
    }catch(error){
      if(signal.aborted)return
      if(graphicsFailure(error))throw error
      console.warn('Could not load the passengers',error)
    }finally{
      // A quick off/on can already have started another request.
      if(pickup===request){
        pickup=null
        v.boarding=false
      }
    }
    if(signal.aborted)return
    request.abort()
    paint.toggle()
    ui.notice('Passengers unavailable. Try the switch again.')
    redraw()
  }
  function camera(i=director.next(v)){
    director.set(i)
    const active=director.active(v)
    const label=lenses[director.mode]
    ui.notice(active===director.mode?label:label+' on cruise','camera')
    // Director.set schedules a cut. A moving camera can stay on the
    // previous pose while shaders finish, without blocking the clock.
    if(app.paused)redraw()
    else ui.update()
  }
  function pause(on=!app.paused){
    if(on===app.paused)return
    app.paused=on
    epoch++
    stillView=null
    dirty=true
    unseen=0
    if(!on)rt.scale?.(adaptive.scale)
    if(app.started)timekeeper()
    if(!on&&document.activeElement?.tagName==='BUTTON')document.activeElement.blur()
    cadence.reset()
    controls.clear()
    sound.pause(on||document.hidden||busy)
    ui.resumeHud()
  }
  app.pause=pause
  // Submit at most one stationary exposure at a time. A new camera,
  // paint, quality or size invalidates the sequence on the next pulse.
  // A resume never waits for a sequence to finish.
  function stillFrame(shot){
    if(shot){
      dirty=false
      const count=gl?1:{high:16,medium:12,low:8}[app.quality]
      stillView={shot,index:0,count}
    }
    const still=stillView
    if(!still||still.index===still.count)return
    const job=rt.freeze(v,still.shot,still.index+1,still.count)
    renderingStill=job.then(()=>{
      still.index++
      renderingStill=null
    })
    return renderingStill
  }
  function arrive(shot){
    dirty=false
    stillView=null
    if(app.paused)return stillFrame(shot)
    return rt.render(v,shot,1/24,true,true)
  }
  async function coverCut(){
    const next=director.imminent(v,profile.width/profile.height)
    if(next)await compileView(world.renderer,()=>rt.render({...v},next,1/24,true,true,1,0,()=>{}))
  }
  async function coveredArrival(shot){
    if(gl)return arrive(shot)
    await coverCut()
    const created=await compileView(world.renderer,()=>arrive(shot))
    if(created){
      rt.temporal.discard()
      await arrive(shot)
    }
    await rt.preparation.arrival(world,v.s,profile.cold)
  }
  Object.defineProperty(app,'settled',{get(){
    return app.paused&&!busy&&!dirty&&!refining&&!pendingPicture&&app.requestedRoof===undefined&&
      (!v.wishes||!!auto.companions?.ready)&&!!stillView&&stillView.index===stillView.count
  }})
  function seek(s){
    if(!app.started||!Number.isFinite(s))return
    wanted=Math.max(0,s)
    if(busy){
      redirect?.resolve()
      return jump
    }
    return jump=relocate()
  }
  async function relocate(){
    busy=true
    disarm()
    epoch++
    unseen=0
    ui.close()
    canvas.classList.add('changing')
    sounds.stop()
    sound.pause(true)
    controls.clear()
    let unavailable=false
    try{
      await rt.suspend()
      while(wanted!==undefined){
        const pos=wanted
        wanted=undefined
        await renderingStill
        await rt.streaming
        if(wanted!==undefined)continue
        // Keep the current stretch intact until we can build the new
        // one. A later request can supersede a slow fetch. The shared
        // download stays available for other destinations.
        redirect=deferred()
        try{
          await Promise.race([world.requireRegion?.(pos),redirect.promise])
        }catch(error){
          if(world.signal.aborted||allocationFailure(error))throw error
          if(wanted!==undefined)continue
          console.warn('Keeping the current stretch of road',error)
          unavailable=true
          break
        }finally{redirect=null}
        if(wanted!==undefined)continue
        await rt.stream(pos)
        if(stopped)return
        drive.seek(pos)
        director.reset()
        const {shot}=director.frame(v,0,profile.width/profile.height)
        await coveredArrival(shot)
        if(stopped)return
      }
      priorCruise=v.cruise
      rt.resume(v.s)
      ui.wake();ui.update()
      ui.notice(unavailable?'Couldn’t load that section. Try again.':chapters[chapterAt(v.s)].name,'pin')
      canvas.classList.remove('changing')
      cadence.reset()
      busy=false
      sound.pause(app.paused||document.hidden)
    }catch(err){fail(err)}
  }
  function previousNext(step){
    const d=mod(v.s,LENGTH),idx=chapterAt(d)
    const next=mod(idx+step,chapters.length)
    const lap=Math.max(0,Math.floor(v.s/LENGTH)+Math.floor((idx+step)/chapters.length))
    seek(lap*LENGTH+chapters[next].start)
  }
  function action(key,ev){
    if(!app.started)return false
    if(key==='tap'&&v.cockpit&&!busy)key=dashboardTap(world,ev)
    switch(key){
      case 'Space':case 'KeyP':pause();break
      case 'KeyR':
        drive.pilot()
        ui.notice(v.cruise?'Scenic Cruise':'Manual driving','steering')
        redraw();break
      case 'KeyQ':case 'KeyE':
        if(app.paused||busy)break
        if(!drive.shift(key==='KeyQ'?-1:1)&&v.shift===1&&key==='KeyQ'&&v.gear>1)
          ui.notice('Slow down before downshifting')
        break
      case 'Digit0':case 'Digit1':case 'Digit2':case 'Digit3':case 'Digit4':case 'Digit5':
        if(!app.paused&&!busy&&!drive.select(+key.slice(-1))&&v.shift===1)
          ui.notice('Too fast for that gear')
        break
      case 'KeyC':camera();break
      case 'KeyI':replay().catch(fail);break
      case 'KeyM':sound.toggle();break
      case 'KeyN':case 'tuneBack':sound.next(key==='tuneBack'||ev?.shiftKey?-1:1);break
      case 'KeyJ':sound.musicToggle();break
      case 'KeyB':
        if(!busy&&!app.paused&&v.visits.honk(v))sounds.update(v)
        return true
      case 'KeyL':
        if(!busy&&!app.paused)v.visits.flash(v)
        return true
      case 'encounters':
        if(gl)return false
        v.visits.toggle(v.s)
        sounds.stop();redraw();break
      case 'wishes':
        if(gl)return false
        paint.toggle()
        if(v.wishes)board().catch(fail)
        else cancelPickup()
        redraw();break
      case 'paint':paint.choose(ev);redraw();break
      case 'KeyH':ui.toggleLock();return true
      case 'KeyG':
        app.requestedRoof=!(app.requestedRoof??v.open)
        ui.notice(app.requestedRoof?'Roof open':'Roof closed','roof')
        if(app.requestedRoof===v.open)app.requestedRoof=undefined
        else rt.preparation?.expedite()
        save()
        break
      case 'KeyF':
        if(document.fullscreenElement)document.exitFullscreen()
        else if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>ui.notice('Full screen unavailable'))
        else ui.notice('Full screen unavailable')
        break
      case 'Escape':
        if(ui.active)ui.close()
        else{director.look.reset();dirty=true}
        break
      case 'Slash':ui.help();break
      case 'Backquote':ui.debug();break
      case 'BracketLeft':previousNext(-1);break
      case 'BracketRight':previousNext(1);break
      case 'driving':if(app.paused)pause(false);break
      case 'look':
        if(app.paused)dirty=true
        ui.dismissHint()
        return true
      default:return false
    }
    ui.wake();ui.update()
    return true
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)follow.save()
    if(!app.started)return
    timekeeper()
    cadence.reset()
    sound.pause(document.hidden||app.paused||busy)
  })
  // Keep latency bounded if another GPU client briefly monopolises the
  // device. Input continues on the simulation clock. The next exposure
  // covers the actual distance travelled since the previous submission.
  const queue=new ExposureQueue()
  let openingUntil=0
  let observingMix=false
  function draw(dt){
    // Only the live cadence calls draw. Count motion before skipped
    // exposures are carried into the next render, never a chapter seek.
    if(v.speed>0&&!ui.active)follow.drive(dt)
    const now=performance.now()
    const age=queue.age(now,profile.gpu)
    if(age&&!app.paused){
      const change=adaptive.relieve(age,now<openingUntil)
      if(change){
        // Completions still pending at the previous scale must retire
        // their queue entries without driving this sample window.
        epoch++
        rt.scale?.(change)
      }
    }
    if(!app.paused&&queue.full(now)){
      unseen+=dt
      sound.update(v,drive.road)
      return false
    }
    dt+=unseen
    unseen=0
    const {shot,cut}=director.frame(v,dt,profile.width/profile.height,rt.waitForCamera)
    const reset=cut||dirty
    const version=epoch
    dirty=false
    const rendering=rt.render(v,shot,dt,reset,false,1,queue.length)
    if(v.visits.other)v.visits.observe(dt,!ui.active&&world.auto.visitors.inView(world.camera))
    const done=queue.submit(now)
    sound.update(v,drive.road)
    sounds.update(v)
    if(!observingMix&&sound.enabled&&sound.ctx){
      observingMix=true
      // Timer coalescing can leave a long gap between worker callbacks.
      // An active audio mix gets regular deadlines from the device. Its
      // messages can wake the same clock but never set simulation time.
      audioClock(sound.ctx,sound.master,()=>{
        if(sound.enabled&&!app.paused&&!busy&&!document.hidden)pulse()
      })
    }
    ui.update()
    if(priorCruise!==v.cruise){
      if(v.cruise)ui.notice('Scenic Cruise','steering')
      priorCruise=v.cruise
    }
    rendering.then(({ms,gpu,cpu})=>{
      done()
      if(stopped||reset||busy||document.hidden||app.paused||version!==epoch)return
      if(presented?.())presented=null
      const load=gpu===null?ms:Math.max(gpu,cpu)
      rt.budget?.sample(load)
      const change=adaptive.sample(load)
      if(change)rt.scale?.(change)
      if(profile.frame%6===0)ui.diagnostics(profile,cadence)
    }).catch(fail)

  }
  function frame(t){
    try{
      if(!stopped&&!busy&&!document.hidden){
        // A user may change camera or roof in the first seconds of
        // compilation. Do not show an incomplete new view mid-batch.
        if((dirty||pendingPicture)&&rt.preparation?.active)return
        if(pendingPicture){
          if(queue.length||renderingStill)return
          pendingPicture=false
          rt.preset?.(app.quality)
          adjust()
          cadence.reset()
          trial.running()
        }
        if(app.requestedRoof!==undefined&&!rt.preparation?.expedite()){
          v.open=app.requestedRoof
          app.requestedRoof=undefined
          dirty=true
        }
        const sample=controls.read()
        if(!app.paused)cadence.step(t,drive,sample,draw)
        else if(!renderingStill&&!queue.length){
          const next=dirty?director.frame(v,0,profile.width/profile.height,rt.waitForCamera):null
          if(!next?.pending)stillFrame(next?.shot)?.catch(fail)
        }
      }
    }catch(e){fail(e)}
  }

  function movie(first){
    const size=()=>dimensions(app.quality)
    async function restore(){
      await rt.suspend()
      adjust()
      await rt.stream(v.s)
      director.reset()
      const {shot}=director.frame(v,0,profile.width/profile.height)
      await coveredArrival(shot)
    }
    async function start(s,time){
      if(!params.has('s'))drive.seek(s)
      if(!params.has('view'))director.set(2)
      atRest(drive,time)
      const {width,height,scale}=size()
      if(v.s!==s||app.paused||director.mode!==2||v.color||v.open||v.wishes||
          width!==profile.width||height!==profile.height)return restore()
      // Same driver pose and parked car. Retain temporal history, probe,
      // stream and scale across this cut so the first pulse can roll out.
      adaptive.reset(scale)
      adaptive.scale=profile.scale
      director.reset()
      director.frame(v,0,width/height)
      v.cockpit=true
      stillView=null
      dirty=false
    }
    const opening=gl?rt.opening:take
    return opening(rt,{size,restore:!first,arrive:restore,start:first?start:null,origin:v.s})
  }
  async function replay(){
    if(!app.started||busy||repeat||stopped)return
    busy=true
    app.started=false
    epoch++
    clearTimeout(resizeTimer)
    controls.dispose()
    timekeeper()
    ui.cover()
    sounds.stop()
    repeat=screening({prefs:{muted:!sound.enabled},sound,params,quality:app.quality})
    try{
      await rt.suspend()
      await renderingStill
      if(!gl)await world.renderer.backend.device.queue.onSubmittedWorkDone()
      if(stopped)return
      const replayScene=movie(false)
      let interrupted=false
      try{
        await repeat.run(replayScene)
      }catch(e){
        if(stopped||e.name==='AbortError'||allocationFailure(e))throw e
        // A failed replay can still return to an intact drive. Restore
        // once with its saved camera. A second failure reaches fail().
        console.warn('Returning to the road after a replay error',e)
        interrupted=true
        await replayScene.finish(false)
      }
      if(stopped)return
      controls=input(canvas,action,ui.gesture,director.look)
      cadence.reset()
      unseen=0
      app.started=true
      ui.enable()
      ui.wake(3400)
      ui.update()
      if(interrupted)ui.notice('Replay interrupted')
    }finally{
      repeat.close()
      repeat=null
      busy=false
      if(app.started){
        rt.resume(v.s)
        timekeeper()
      }
    }
  }

  // A skip must land on a fully drawn frame at the requested station.
  // Warm that same corridor, with its real roof, camera and reflections.
  function pictureChanged(){
    const {width,height}=dimensions(loading.quality)
    return app.quality!==loading.quality||width!==profile.width||height!==profile.height
  }
  function applyPicture(){
    // A selector or rotation can change mid-compile. Resize only between
    // complete views, when no pipeline is using the previous targets.
    app.quality=loading.quality
    rt.preset?.(app.quality)
    adjust()
  }
  try{
    await nextPaint()
    applyPicture()
    const first=director.frame(v,0,profile.width/profile.height).shot
    await rt.preflight({...v},first,loading.view(v.s,first))
    await loading.stage('first')
    do{
      applyPicture()
      const {shot}=director.frame(v,0,profile.width/profile.height)
      await coveredArrival(shot)
      checkAbort(loading.signal)
      if(!app.paused)await rt.render(v,shot)
      await nextPaint()
    }while(pictureChanged())
  }catch(error){
    world.dispose()
    throw error
  }
  app.loadingMs=performance.now()-start
  loading.stage('ready')
  if(!loading.intro)rt.resume(v.s)
  // A parked photograph gets a new accumulation once the final levels
  // land. Input and the first usable image never wait for the survey.
  if(world.refine){
    refining=true
    app.detail=world.refine(()=>loading?.intro?.survey).finally(()=>{
      refining=false
      if(app.paused)dirty=true
    })
  }
  let watched=false
  if(loading.intro){
    try{
      watched=await loading.intro.run(movie(true))
      checkAbort(loading.signal)
    }catch(error){
      world.dispose()
      throw error
    }
  }
  if(!gl)ticker=new Worker(new URL('./ticker.worker.js',import.meta.url),{type:'module'})
  loading.dismiss()
  loading=null
  rt.resume(v.s)
  v.visits=gl?new Visits(v.s,false):new Visits(v.s,prefs.encounters!==false,cast(world,rt.prepareVisitor))
  controls=input(canvas,action,ui.gesture,director.look)
  function tune(){
    v.station=sound.index
    v.retro=sound.retro
    canvas.classList.toggle('retro',v.retro)
  }
  tune()
  if(v.retro)dirty=true
  sound.onSong=title=>{
    if(app.paused&&(v.station!==sound.index||v.retro!==sound.retro))dirty=true
    tune()
    ui.notice(title,'radio')
    ui.update()
  }
  sound.error=e=>{
    console.warn('Sound unavailable',e)
    ui.notice('Audio unavailable')
  }
  if(sound.ctx)sound.open()
  app.started=true
  if(v.wishes)board().catch(fail)
  trial.running()
  openingUntil=performance.now()+1800
  const clearView=watched&&!app.paused&&!params.has('clean')&&!trial.interrupted?2400:0
  ui.enable(clearView)
  ui.update()
  if(params.has('clean'))ui.toggleLock()
  else{
    if(!clearView)ui.wake(5400)
    if(trial.interrupted&&app.quality==='low')ui.notice('Resumed in Low quality','settings')
  }
  if(app.paused)sound.pause(true)
  // On a busy desktop the compositor and OS timers can stall
  // independently. Both wake a *single* monotonic film clock. A late
  // notification cannot advance the vehicle a second time.
  // A delayed worker message and a missed animation callback can arrive
  // together. Arm one independent timer on the next exposure boundary.
  // All three wake sources still pass through the same elapsed-time gate.
  function wake(){
    wakeAt=Infinity
    pulse()
  }
  const pulse=()=>{
    if(stopped)return
    const now=performance.now()
    if(pendingPicture||cadence.last===null||now-cadence.last>=1.25||app.paused||now>=cadence.deadline-.8)frame(now)
    if(pendingPicture||app.paused||document.hidden||busy||cadence.last===null)return
    const due=cadence.deadline
    if(Math.abs(due-wakeAt)<.1)return
    clearTimeout(timer)
    wakeAt=due
    timer=setTimeout(wake,Math.max(1,Math.ceil(due-performance.now())))
  }
  world.renderer.setAnimationLoop(pulse)
  if(ticker)ticker.onmessage=pulse
  timekeeper()
  return app
}
