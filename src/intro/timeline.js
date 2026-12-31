import {lastMatch} from '../platform.js'
// Edit points in the 24 fps master. Only the historical pictures can
// stretch. The disk, lens detents and cabin use real seconds.
export const boot=2.5
export const diskCue={enter:.75,read:1,ready:50/24}
export const eras=[
  {at:boot,year:'1976', title:'White phosphor', ink:boot+1.4},
  {at:8.5,  year:'1984', title:'Eight-bit sprites'},
  {at:13.75,year:'1989', title:'Raster highways'},
  {at:19,   year:'1992', title:'Flat polygons'},
  {at:24.25,year:'1995', title:'Texture mapping'},
  {at:29.5, year:'2001', title:'Filtered textures'},
  {at:34.75,year:'2010', title:'Real-time lighting'}
]
export const glass=[
  {at:40,    title:'Physical materials'},
  {at:41.625,title:'Glass & chrome'},
  {at:43.25, title:'Alpine shadows'},
  {at:44.875,title:'Haze & lake shimmer'},
  {at:46.5,  title:'Film colour'}
]
export const modern=glass[0].at, pullback=48.5, length=57
// Resume 1x before the sound mixer's 170 ms lookahead can reach the first click.
export const preroll=.4
export const prepareAt={lake:eras[1].at,polygons:eras[1].at+1,live:eras[3].at,roll:modern-1.7}

// The glove, gauges and key share an authored pose clock. Run the
// gestures at double speed but give the engine its real compression
// strokes and the spring its full travel. Keep the last pose on the cut.
export const contacts={
  touch:5.92,unlock:6.39,ignition:6.79,crank:7.27,fire:8.525,release:8.69
}
export function cabinSeconds(pose){
  const contact=limit(pose-contacts.crank,0,contacts.release-contacts.crank)
  return (pose+contact)/2
}
export const crank=cabinSeconds(contacts.crank)
export function poseTime(seconds){
  const contact=limit(seconds-crank,0,contacts.release-contacts.crank)
  return Math.min(15,2*seconds-contact)
}
export const captions=eras.concat(glass.map((g,i)=>({...g,year:'TODAY',number:i+1})))
export function limit(x,min=0,max=1){return Math.max(min,Math.min(max,x))}
export function ease(start,end,t){
  const a=limit((t-start)/(end-start))
  return a*a*(3-2*a)
}
// Quantise the absolute playhead, never the time since the last paint.
// A 60 Hz display then presents a steady 3:2 cadence at 24 exposures/s.
export const fps=24,maxStep=.191
// Milliseconds in the animation worker's clock. Absorb ordinary jitter,
// recover up to half a frame, and discard any longer time debt.
export function nextTitleDeadline(now,due){
  const period=1000/fps
  return now-due>=period*2?now+period:Math.max(now+period*.5,due+period)
}
export const liveFrame=t=>modern+Math.floor((limit(t,modern,length)-modern+.0008)*fps)/fps
// Recover one missed frame if the GPU is free or the latest interval
// has only just begun. Longer stalls return directly to the audio clock.
export function nextExposure(t,painted,pending){
  const current=liveFrame(t)
  const due=Math.round((current-painted)*fps)
  const fresh=t-current<.35/fps
  return due===2&&(!pending||fresh)?current-1/fps:current
}
export const chapter=t=>lastMatch(eras,c=>t>=c.at)
export const layer=t=>lastMatch(glass,c=>t>=c.at)+1
export function caption(t){
  const index=lastMatch(captions,c=>t>=c.at)
  if(index<0)return {index,title:'',year:'',opacity:0}
  const card=captions[index],age=t-(card.ink??card.at)
  const [fade,hold,end]=card.number?[.1,1.44,1.57]:
    index===0?[.28,4.27,4.54]:[.28,4.91,5.16]
  return {...card,index,opacity:ease(0,fade,age)*ease(end,hold,age)}
}
// The detent is the instant of maximum defocus. A small rebound of the
// focus helicoid follows it. No screen shake or white flash.
export function snap(t){
  const hit=glass.find(c=>t>=c.at-.1&&t<c.at+.28)
  if(!hit)return {blur:0,zoom:1}
  const d=(t-hit.at)*1.8
  const blur=ease(-.17,0,d)*ease(.29,.015,d)
  return {blur,zoom:1+.021*blur-.0038*ease(.05,.23,d)*ease(.47,.23,d)}
}

// On a slow transfer the road keeps moving even if the edit must wait.
// There is no timer that can unlock a skip or expose an unfinished frame.
export function playhead(seconds,progress,warm=false){
  if(warm)return Math.min(seconds,modern)
  // All bytes and decodes occupy the first half of the meter. A slow
  // download may span almost all seven eras before setup starts.
  const free=eras[2].at+2.5
  return Math.min(seconds,free+limit((progress-2)/48)*(modern-2-free))
}
// The road keeps moving through a long browser stall. Only the document
// can cut to a new era, since it also owns that era's title and sound.
export function projectionLimit(t,progress,warm,prepared){
  const next=eras[chapter(t)+1]?.at??modern
  return Math.min(next-.001,playhead(prepared?modern:modern-preroll,progress,warm))
}
// The worker keeps drawing through long main-thread tasks. On the next
// message the caption clock may have advanced only maxStep. Keep the
// drawing already on screen and spend new motion on the same style.
// At a download ceiling discard the excess instead of banking it for a
// jump when the next bytes arrive. Only the document can change styles.
export function projectTitle(clock,now,previous){
  const dt=Math.max(0,(now-clock.at)*.001)
  const motion=Math.max(previous?.motion??0,clock.motion+dt)
  const rate=clock.rate??1
  let t=clock.t+dt*rate
  if(previous&&chapter(previous.t)===chapter(clock.t))
    t=Math.max(t,previous.t+(motion-previous.motion)*rate)
  return {t:Math.min(t,clock.limit),motion}
}
export function advanceTitle(t,dt,progress,warm,prepared,rate=1){
  // The disk voice and the worker continue through first-load tasks.
  // Catch up with them, but never consume the first phosphor exposure.
  if(t<boot)return Math.min(boot,t+Math.max(0,dt))
  const ceiling=prepared?modern:modern-preroll
  return Math.max(t,Math.min(ceiling,playhead(t+limit(dt*rate,0,maxStep),progress,warm)))
}
export function wantsIntro(params,reduced=false){
  return !params.has('gpuRetry')&&wantsOpening(params,reduced)
}
function wantsOpening(params,reduced){
  if(params.has('rehearse'))return true
  if(params.has('intro'))return params.get('intro')!=='0'
  return !reduced&&!['s','view','paused','clean','debug'].some(k=>params.has(k))
}
// A resume of an existing drive includes its route station. Never send
// it back to the car park or play another starter over a running engine.
export function resumeOpening(params,reduced,phase){
  if(params.has('s')||params.has('rolling')||!wantsOpening(params,reduced))return 'drive'
  if(phase==='running'||phase==='skip')return phase
  return 'key'
}
