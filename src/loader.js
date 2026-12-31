import {checkAbort,listeners} from './platform.js'
import {screening} from './intro/screening.js'
import {wantsIntro,resumeOpening} from './intro/timeline.js'
import {Sound} from './audio.js'
import {chapters,chapterAt,clamp,LENGTH} from './route.js'
import {routeNotes} from './route-notes.js'
import {loadingRadio} from './loading-radio.js'
import {Estimate,downloadProgress,viewProgress} from './load-progress.js'
import {mobile} from './picture.js'
import {GraphicsError,graphicsDetail,guardOpening,highTrial,lowRetryURL,previousGraphicsFailure,restartGraphics} from './graphics.js'

const stages={
  webgl:[1,'Initializing WebGL 2'],
  webgpu:[1,'Initializing WebGPU'],
  landscape:[51,'Raising the mountains'],
  lighting:[57,'Setting the valley light'],
  road:[62,'Building the road'],
  car:[65,'Assembling the 912 Targa'],
  plants:[66,'Planting the roadside'],
  camera:[67,'Setting up the camera'],
  first:[99,'Preparing the first frame'],
  ready:[100,'Ready to drive']
}
const work={
  chunks:'Streaming terrain',
  probe:'Compiling reflection probes',
  rear:'Preparing the rear-view mirror',
  wing:'Preparing the wing mirror',
  shaders:'Compiling shaders',
  frame:'Rendering warmup frame'
}
const text=(node,value)=>{if(node.textContent!==value)node.textContent=value}
function memory(){
  try{return JSON.parse(localStorage.getItem('longway.prefs'))||{}}
  catch{return {}}
}
export const valid=q=>['high','medium','low'].includes(q)

export function loader(params,context){
  const root=document.querySelector('#loader')
  const get=selector=>root.querySelector(selector)
  const status=get('#loadstatus'),detail=get('#load-detail'),eta=get('#eta')
  const percent=get('#percent'),line=get('#loadingline'),select=get('#picture select')
  const events=new AbortController(),{signal}=events
  const on=listeners(signal)
  const prefs=memory()
  const trial=highTrial(context?null:undefined)
  // A retry can carry the preference that failed. Older links use 1.
  const recovering=document.documentElement.classList.contains('recovering')&&(params.get('gpuRetry')||'1')
  const previousFailure=recovering&&previousGraphicsFailure()
  const selected=context||trial.interrupted||recovering?'low':params.get('quality')||prefs.quality
  let quality=valid(selected)?selected:mobile?'low':'high'
  if(recovering||context)select.disabled=true
  if(context)get('#picture').hidden=true
  // Timings from the former five-view preflight are not comparable.
  const historyKey=()=>'longway.opening.'+(context?'webgl':quality)
  function previous(){
    try{return Number(localStorage.getItem(historyKey()))}catch{return 0}
  }
  const estimate=new Estimate(previous())
  function showQuality(){
    trial.begin(quality)
    select.value=quality
    get('#picture span').textContent=quality[0].toUpperCase()+quality.slice(1)
  }
  showQuality()
  on(select,'change',()=>{
    if(context)return
    quality=select.value
    showQuality()
    estimate.setPrior(previous())
    try{localStorage.setItem('longway.prefs',JSON.stringify({...prefs,quality}))}catch{}
  })
  const start=clamp(+params.get('s')||0,0,LENGTH*10)
  const sound=new Sound()
  for(const k of ['gain','nature','level'])if(typeof prefs[k]==='number')sound[k]=clamp(prefs[k])
  let intro,releaseRadio,artwork=0
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  const opening=!recovering&&wantsIntro(params,reduced)
  const presented=opening||recovering?guardOpening(window,!!recovering,recovering&&params.get('gpuCut')):undefined
  const resume=recovering&&resumeOpening(params,reduced,presented?.phase)
  if(opening||resume){
    intro=screening({prefs,sound,params,quality,select,resume,commit:presented?.commit,traffic:bytes=>{artwork=bytes}})
  }else{
    const cover=get('#cover')
    cover.src=cover.dataset.src
    routeNotes(root,start,signal)
    releaseRadio=loadingRadio(root,sound,!prefs.muted&&!params.has('paused'),signal)
  }
  document.querySelector('#leader').remove()

  // Exclude background time from both the live prediction and future runs.
  let hidden=document.hidden?performance.now():null,away=0,lastPaint=0,lastStage=''
  const now=()=>((hidden??performance.now())-away)/1000
  on(document,'visibilitychange',()=>{
    if(document.hidden)hidden=performance.now()
    else if(hidden!==null){away+=performance.now()-hidden;hidden=null}
  })
  // Coalesce bursts of byte and material callbacks. Flush any final
  // sample on the clock even if there is a long wait for the next one.
  let pending,preparedAt,lakeBytes
  function predict(time){
    const seconds=estimate.remaining(time)
    text(eta,estimate.label(time,seconds))
    intro?.estimate(seconds,estimate.rate,lakeBytes)
  }
  function paint(time,label,note){
    pending=null
    lastPaint=time;lastStage=label
    const n=Math.floor(estimate.progress)
    line.setAttribute('aria-valuenow',n)
    line.style.setProperty('--progress',estimate.progress/100)
    text(percent,n+'%')
    text(status,n+'%  /  '+label)
    text(detail,note)
    predict(time)
    intro?.progress(estimate.progress,label)
  }
  const tick=setInterval(()=>{
    if(document.hidden)return
    sound.advanceRadio()
    if(pending)paint(now(),...pending)
    else if(preparedAt===undefined)predict(now())
  },500)
  function show(value,label,note=''){
    if(signal.aborted)return
    const time=now()
    estimate.measure(value,time)
    if(label===lastStage&&time-lastPaint<.1)pending=[label,note]
    else paint(time,label,note)
  }
  function download(data){
    const {loaded,total,decoded,count,cached}=data
    lakeBytes=data.lakeBytes
    estimate.download(data,now(),artwork)
    const mb=n=>(n/1e6).toFixed(1)
    if(loaded<total){
      const verb=loaded>cached?'Downloading':'Loading'
      const saved=cached?'  ·  '+mb(cached)+' MB cached':''
      show(downloadProgress(data),verb+' terrain & 912 Targa',mb(loaded)+' / '+mb(total)+' MB'+saved)
    }else show(downloadProgress(data),'Decoding textures & models',decoded+' / '+count+' files')
  }
  // Yield between expensive synchronous batches, not on every byte, tile
  // or shader. Leave a paint opportunity before the next batch starts.
  let lastYield=0
  async function yieldForInput(){
    checkAbort(signal)
    if(performance.now()-lastYield<12||document.hidden)return
    await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(()=>{
      lastYield=performance.now()
      resolve()
    },0)))
    checkAbort(signal)
  }
  function stage(name){
    checkAbort(signal)
    if(name==='ready')preparedAt=now()
    if(name==='webgpu'&&recovering)return show(1,'Retrying graphics in Low quality')
    show(...stages[name])
    if(name!=='webgpu'&&name!=='ready')return yieldForInput()
  }
  function view(s,shot){
    const place=chapters[chapterAt(s)].name
    return (phase,n,total)=>{
      if(phase==='shaders')estimate.compile(n,total,now())
      const unit=phase==='chunks'?' sections':' objects'
      const count=total?'  ·  '+n+' / '+total+unit:''
      show(viewProgress(shot.cockpit,phase,n,total,!!context),work[phase],place+count)
      if(n===undefined)return yieldForInput()
    }
  }
  function stop(){
    clearInterval(tick)
    events.abort()
    releaseRadio?.()
    intro?.close()
  }
  on(window,'pagehide',event=>{
    if(!event.persisted)stop()
  })
  function dismiss(){
    // Exclude any time the player spends watching the rest of the film.
    const duration=(preparedAt??now())-estimate.warmAt
    if(duration>0&&duration<300)try{localStorage.setItem(historyKey(),String(duration))}catch{}
    if(intro)root.hidden=true
    if(recovering){
      const url=new URL(location.href)
      url.searchParams.delete('gpuRetry')
      url.searchParams.delete('gpuCut')
      history.replaceState(history.state,'',url)
    }
    stop()
    root.inert=true
    root.classList.add('dismissed')
    setTimeout(()=>root.remove(),950)
  }
  function fail(title='Unable to start',detail=''){
    trial.clear()
    stop()
    sound.toggle(false)
    text(status,'Unable to start the drive')
    root.classList.add('failed')
    const heading=get('#journal h2'),retry=get('#retry')
    text(heading,title)
    text(document.querySelector('#problem'),detail)
    retry.hidden=false
    retry.onclick=()=>{
      presented?.allowRetry()
      location.reload()
    }
    get('#journal').replaceChildren(heading,document.querySelector('#problem'),retry)
    retry.setAttribute('aria-describedby','problem')
    // Some browsers expose WebGPU but cannot grant any adapter. Keep
    // the driver diagnostic and let the player request a fresh GL canvas.
    if(!context&&(title.startsWith('Graphics')||title==='WebGPU needed')){
      const alternate=document.createElement('button')
      alternate.id='try-webgl'
      alternate.type='button'
      alternate.textContent='Try WebGL 2'
      alternate.onclick=()=>{
        presented?.allowRetry()
        const url=new URL(location.href)
        url.searchParams.set('renderer','webgl2')
        url.searchParams.delete('gpuRetry')
        url.searchParams.delete('gpuCut')
        location.replace(url)
      }
      retry.after(alternate)
    }
    retry.focus({preventScroll:true})
  }
  function retryGraphics(error,preference){
    const retry=!recovering&&lowRetryURL(location.href,undefined,preference,presented?.phase)
    const detail=graphicsDetail(error)
    quality='low'
    if(retry){
      trial.clear()
      // Leave the resume prompt over the document between tearing
      // down the film and replacing the page, including on slow links.
      document.documentElement.classList.add('recovering')
      const leader=document.createElement('div')
      leader.id='leader'
      document.body.append(leader)
      stop()
      text(status,'Retrying graphics in Low quality')
      return restartGraphics(retry,detail)
    }
    const reason=previousFailure&&!detail.includes(previousFailure)?detail+'\n\nFirst attempt — '+previousFailure:detail
    if(error instanceof GraphicsError)fail('Graphics unavailable',reason)
    else fail('Graphics interrupted','Graphics setup stopped in Low quality. '+reason)
  }
  return {start,sound,prefs,trial,signal,intro,context,stop,recovering,resume,presented,get quality(){return quality},download,stage,view,yieldForInput,dismiss,fail,retryGraphics}
}
