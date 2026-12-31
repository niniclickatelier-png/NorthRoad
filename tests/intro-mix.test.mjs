import test from 'node:test'
import assert from 'node:assert/strict'
import {diskSound,soundtrack} from '../src/intro/sound.js'
import {boot,cabinSeconds,crank,diskCue,glass,contacts,pullback,length,maxStep} from '../src/intro/timeline.js'

function createBuffer(channels,size,rate){
  assert.equal(channels,1)
  const data=new Float32Array(size)
  return {name:'disk',sampleRate:rate,duration:size/rate,getChannelData:()=>data}
}

// Record every start on a silent graph, including its source slice.
// Use a non-zero context origin to check the distinction between the two clocks.
async function cueSheet(samples){
  const starts=[],stops=[],levels=[]
  const control={setTargetAtTime(){},linearRampToValueAtTime(){},setValueAtTime(){}}
  const node=()=>({connect(other){return other},gain:{...control},frequency:{...control},Q:{},playbackRate:{...control},
    start(when,offset,duration){if(this.buffer)starts.push({name:this.buffer.name,rate:this.playbackRate.value,when,offset,duration,loop:this.loop})},
    stop(when){if(this.buffer)stops.push({name:this.buffer.name,when})},disconnect(){}})
  const ctx={currentTime:63,createBuffer,createGain:node,createBufferSource:node,createOscillator:node,createBiquadFilter:node}
  ctx.createGain=()=>({...node(),context:ctx,gain:{...control,setTargetAtTime(value,at){levels.push({value,at})}}})
  const audio={ctx,master:node(),enabled:true,titles(){},pause(){},async decode(name){return {name}}}
  if(samples)audio.preloadEngine=async()=>samples
  const actual=globalThis.document
  let track
  try{
    globalThis.document={hidden:false}
    track=soundtrack(audio,new AbortController().signal,()=>{})
  }finally{
    if(actual)globalThis.document=actual
    else delete globalThis.document
  }
  await track.prepare()
  return {starts,stops,levels,audio,mix:t=>track.mix(t,t,t+ctx.currentTime),suspend:track.suspend}
}

test('Disk seeks and speaker pulses end before the white dot',()=>{
  const b=diskSound({createBuffer})
  assert.equal(b.duration,boot)
  const data=b.getChannelData(0)
  const peak=(a,z)=>data.subarray(a*b.sampleRate,z*b.sampleRate).reduce((p,x)=>Math.max(p,Math.abs(x)),0)
  assert.equal(peak(0,.08),0)
  for(const at of [.084,diskCue.enter,diskCue.read,diskCue.ready])assert.ok(peak(at,at+.05)>.02)
  assert.ok(peak(0,boot)<.18)
  assert.equal(peak(boot-.25,boot),0)
})

test('An audio gesture joins the disk read in progress without replaying it after the cut',async()=>{
  const {audio,starts,stops,mix,suspend}=await cueSheet()
  audio.enabled=false
  mix(0)
  assert.equal(starts.length,0)
  audio.enabled=true
  mix(.8)
  mix(1.1)
  suspend(true)
  assert.deepEqual(stops,[{name:'disk',when:audio.ctx.currentTime}])
  suspend(false)
  mix(1.5)
  mix(boot)
  assert.deepEqual(starts.map(s=>[s.name,s.offset,s.duration]),[['disk',.8,boot-.8],['disk',1.5,boot-1.5]])
  const late=await cueSheet()
  late.mix(boot+.2)
  assert.equal(late.starts.length,0)
})

test('Foreground stalls leave the disk voice on its original audio clock',async()=>{
  const {starts,stops,mix}=await cueSheet()
  for(const t of [.11,.58,1.06,1.90,2.37,boot])mix(t)
  assert.deepEqual(starts.map(s=>[s.name,s.offset]),[['disk',.11]])
  assert.deepEqual(stops,[])
})

test('Without the optional film loop, the arcade bed fades with the phone and clears the key sounds',async()=>{
  const {starts,levels,mix}=await cueSheet()
  const times=[13,glass[0].at,pullback-1,pullback+1,pullback+2]
  for(const t of times)mix(t)
  const [early,middle,late,away,gone]=times.map(t=>
    Math.max(...levels.filter(p=>p.at===63+t).map(p=>p.value)))
  assert.ok(early>middle&&middle===late&&late>away&&away>0)
  assert.equal(gone,0)
  assert.ok(starts.every(voice=>!voice.loop))
})

test('The phone uses the driving bank until the key takes over, with one starter',async()=>{
  const {starts,mix,levels}=await cueSheet({cruise:{name:'flat-four',duration:10}})
  for(let i=0;i<length*24;i++)mix(i/24)
  const loops=starts.filter(v=>v.loop)
  assert.equal(loops.length,1)
  assert.equal(loops[0].name,'flat-four')
  assert.equal(loops[0].offset,0)
  assert.ok(loops[0].when<63+24)
  assert.ok(levels.some(p=>p.at===63+glass[2].at&&p.value>0))
  assert.ok(levels.filter(p=>p.at===63+pullback+2.5).every(p=>!p.value))
  const starters=starts.filter(v=>v.name==='turnover')
  assert.equal(starters.length,1)
  assert.equal(starters[0].rate,1)
  assert.ok(Math.abs(starters[0].when-starters[0].offset-63-pullback-crank)<1e-6)
})

function impact({when,rate,offset}){
  const i=Math.floor(offset*2)
  const peak=[.036,.038,.035,.035,.111,.119,.126,.107][i]
  return when+(i*.5+peak-offset)/rate-63
}

test('Unmuting just before a detent preserves the next hit without repeating the last one',async()=>{
  const {starts,audio,mix}=await cueSheet()
  audio.enabled=false
  mix(glass[0].at-.1)
  audio.enabled=true
  mix(glass[0].at-.08)
  mix(glass[0].at)
  audio.enabled=false
  mix(glass[1].at)
  audio.enabled=true
  mix(glass[1].at+.02)
  const clicks=starts.filter(v=>v.name==='detents')
  assert.equal(clicks.length,1)
  assert.ok(Math.abs(impact(clicks[0])-glass[0].at)<1e-6)
})

test('Each modern lens and ignition movement has one detent, including late exposures',async()=>{
  const times=[...glass.map(g=>g.at),...['touch','unlock','ignition','crank','release'].map(k=>pullback+cabinSeconds(contacts[k]))]
  for(const dt of [1/60,1/24,maxStep]){
    const {starts,mix}=await cueSheet()
    for(let i=0;i*dt<length;i++)mix(i*dt)
    const clicks=starts.filter(({name})=>name==='detents')
    assert.equal(clicks.length,times.length)
    for(let i=0;i<times.length;i++){
      const actual=impact(clicks[i])
      assert.ok(Math.abs(actual-times[i])<1/24,'impact '+actual+' for '+times[i])
    }
    assert.equal(starts.filter(({name})=>name==='turnover').length,1)
  }
})
