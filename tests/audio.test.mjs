import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Sound,playlist} from '../src/audio.js'

function radio(){
  const sound=new Sound()
  const param={setTargetAtTime(){},cancelAndHoldAtTime(){},linearRampToValueAtTime(){}}
  sound.ctx={
    currentTime:0,
    createBufferSource:()=>({connect(){},start(){},stop(){}}),
    createGain:()=>({connect(){},gain:param})
  }
  sound.enabled=true
  const decoded=[]
  sound.decode=async name=>{decoded.push(name);return {duration:120}}
  sound.env={drive(){}}
  sound.speaker=sound.bus={frequency:param}
  return {sound,decoded,tick(time){sound.ctx.currentTime=time;sound.update({},{})}}
}

test('Audio retains one decoded song until the next crossfade approaches',async()=>{
  const {sound,decoded,tick}=radio()
  await sound.play(4)
  tick(2);tick(98)
  assert.deepEqual(decoded,[playlist[4][0]])
  tick(103);tick(104)
  await sound.tracks.get(0)
  assert.deepEqual(decoded,[playlist[4][0],playlist[0][0]])
  tick(115)
  await Promise.resolve()
  assert.equal(sound.index,0)
  assert.equal(sound.tracks.size,1)
  assert.equal(decoded.length,2)
})
test('Muting or pausing the radio never preloads music and a manual skip still starts immediately',async()=>{
  const {sound,decoded,tick}=radio()
  await sound.play(0)
  sound.enabled=false;tick(105)
  sound.enabled=true;sound.stopped=true;tick(106)
  sound.stopped=false;sound.musicToggle();tick(109)
  assert.equal(decoded.length,1)
  sound.next(-1)
  await sound.tracks.get(4)
  assert.deepEqual(decoded,[playlist[0][0],playlist[4][0]])
  assert.equal(sound.tracks.size,1)
  assert.equal(sound.live.since,109)
})

test('The loading radio can crossfade without an engine and continue into the first drive update',async()=>{
  const {sound,decoded,tick}=radio()
  const road=sound.env
  sound.env=null
  await sound.play(0)
  sound.ctx.currentTime=116
  sound.advanceRadio()
  await sound.tracks.get(1)
  assert.equal(sound.title,'Slow Water')
  const playing=sound.live
  sound.env=road
  tick(117)
  assert.equal(sound.live,playing)
  assert.deepEqual(decoded,['daybreak','drift'])
})

test('The extra detent is manual, loops, and remembers its position across radio pauses',async()=>{
  const {sound,decoded,tick}=radio()
  await sound.play(4)
  await sound.next()
  assert.equal(sound.title,'First Light · 1984')
  assert.equal(sound.retro,true)
  assert.equal(sound.live.source.loop,true)
  tick(111);tick(242)
  assert.deepEqual(decoded,['ebb','1984'])
  sound.musicToggle()
  assert.equal(sound.offset,2)
  assert.equal(sound.retro,true)
  tick(292);sound.musicToggle()
  await sound.tracks.get(5)
  assert.equal(sound.live.since,290)
  await sound.next(-1)
  assert.equal(sound.title,'Afterglow')
  assert.equal(sound.retro,false)
  assert.equal(sound.live.source.loop,false)
  await sound.next();await sound.next()
  assert.equal(sound.title,'First Light')
  assert.equal(sound.retro,false)
})

test('The image follows the audible station even when tuning is interrupted',async()=>{
  const {sound}=radio()
  await sound.play(4)
  let complete
  sound.decode=async name=>name==='1984'?new Promise(r=>{complete=r}):{duration:120}
  const waiting=sound.next()
  assert.equal(sound.retro,false)
  await sound.next()
  complete({duration:96})
  await waiting
  assert.equal(sound.title,'First Light')
  assert.equal(sound.retro,false)
  let errors=0
  sound.error=()=>errors++
  await sound.play(4)
  sound.decode=async()=>{throw Error('Offline')}
  await sound.next()
  assert.equal(errors,1)
  assert.equal(sound.title,'Afterglow')
  assert.equal(sound.retro,false)
})

test('Muting a replay before its first handoff still prepares the drive on subsequent unmute',()=>{
  const {sound,decoded,tick}=radio()
  const mixer=sound.env
  sound.env=null
  sound.radio=false
  sound.ctx.state='running'
  sound.adjust=()=>{}
  sound.open=()=>{sound.env=mixer}
  sound.titles(true)
  sound.toggle(true)
  sound.toggle(false)
  assert.equal(sound.env,null)
  sound.titles(false)
  assert.equal(sound.enabled,false)
  assert.deepEqual(decoded,[])
  sound.toggle(true)
  tick(1)
  assert.equal(sound.env,mixer)
})

test('An unavailable track leaves the playing song and title intact without per-frame retries',async()=>{
  const {sound,tick}=radio()
  let errors=0
  sound.error=()=>errors++
  await sound.play(1)
  const playing=sound.live
  sound.decode=async()=>{throw Error('Offline')}
  sound.ctx.currentTime=115
  sound.next()
  await sound.tracks.get(2).catch(()=>{})
  tick(116);tick(117)
  assert.equal(errors,1)
  assert.equal(sound.live,playing)
  assert.equal(sound.title,'Slow Water')
  assert.equal(sound.loading,false)
  assert.equal(sound.tracks.size,1)
})
