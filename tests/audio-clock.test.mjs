import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {audioClock,filmClock} from '../src/audio-clock.js'

test('Audio device wakes stay within one quantum at common hardware rates',()=>{
  const worklet=readFileSync(new URL('../src/drive-clock.worklet.js',import.meta.url),'utf8')
  for(const sampleRate of [44100,48000,96000]){
    let Processor
    const sent=[]
    // The mix can already have been running when the module arrives.
    const start=173184
    const context={
      currentFrame:start,sampleRate,AudioWorkletProcessor:class{
        port={postMessage(){sent.push(context.currentFrame)}}
      },
      registerProcessor(name,f){
        assert.equal(name,'longway-drive-clock')
        Processor=f
      }
    }
    runInNewContext(worklet,context)
    const clock=new Processor()
    for(let sample=start;sample<start+20*sampleRate;sample+=128){
      context.currentFrame=sample
      assert.equal(clock.process(),true)
    }
    assert.equal(sent.length,20*120)
    sent.forEach((at,i)=>{
      const lag=at-start-i*sampleRate/120
      assert.ok(lag>=0&&lag<128)
    })
  }
})

test('Unsupported or blocked worklets leave both the film and drive on normal timers',async()=>{
  const calls=[]
  const master={connect:()=>calls.push('connect')}
  const post=()=>calls.push('pulse')
  const {signal}=new AbortController()
  await filmClock({},master,post,signal)
  await audioClock({},master,post)
  const blocked={audioWorklet:{addModule(){calls.push('load');return Promise.reject(new Error('blocked'))}}}
  await filmClock(blocked,master,post,signal)
  await audioClock(blocked,master,post)
  assert.deepEqual(calls,['load','load'])
})

test('The same device moves between the drive and film without waking both',()=>{
  let Processor
  const worklet=readFileSync(new URL('../src/drive-clock.worklet.js',import.meta.url),'utf8')
  const posted=[]
  const context={
    currentFrame:0,sampleRate:48000,
    AudioWorkletProcessor:class{port={postMessage(){posted.push('game')}}},
    registerProcessor(name,f){Processor=f}
  }
  runInNewContext(worklet,context)
  const clock=new Processor()
  function tick(){
    clock.process()
    context.currentFrame+=400
  }
  function channel(name){
    return {postMessage(){posted.push(name)},close(){posted.push('close '+name)}}
  }
  tick()
  clock.port.onmessage({data:channel('first')})
  tick()
  clock.port.onmessage({data:channel('second')})
  tick()
  clock.port.onmessage({data:null})
  tick()
  assert.deepEqual(posted,['game','first','close first','second','close second','game'])
})

test('A skip during worklet setup cannot redirect the live drive. Replays reuse one tap',async t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'AudioWorkletNode')
  const wires=[],received=[]
  t.after(()=>{
    for(const port of [...received,...wires])port?.close()
    if(original)Object.defineProperty(globalThis,'AudioWorkletNode',original)
    else delete globalThis.AudioWorkletNode
  })
  const device={start(){},postMessage(port){wires.push(port)}}
  globalThis.AudioWorkletNode=class{port=device}
  const pending=Promise.withResolvers()
  let loads=0,connections=0
  const context={audioWorklet:{addModule(){loads++;return pending.promise}}}
  const master={connect(){connections++}},pulse=()=>{}
  const listen=abort=>filmClock(context,master,port=>received.push(port),abort.signal)
  const skip=new AbortController()
  const intro=listen(skip)
  skip.abort()
  const game=audioClock(context,master,pulse)
  pending.resolve()
  await Promise.all([intro,game])
  assert.equal(received.length,0)
  assert.equal(device.onmessage,pulse)
  const unavailable=new AbortController()
  await filmClock(context,master,()=>{throw new DOMException('Cannot transfer','DataCloneError')},unavailable.signal)
  unavailable.abort()
  assert.equal(wires.length,0)
  assert.equal(device.onmessage,pulse)
  for(let i=0;i<2;i++){
    const play=new AbortController()
    await listen(play)
    assert.ok(wires.at(-1) instanceof MessagePort)
    play.abort()
    assert.equal(wires.at(-1),null)
  }
  assert.equal(received.length,2)
  assert.equal(wires.length,4)
  assert.equal(loads,1)
  assert.equal(connections,1)
})

test('A live intro or replay borrows the master without replacing the driving listener',async t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'AudioWorkletNode')
  t.after(()=>{
    if(original)Object.defineProperty(globalThis,'AudioWorkletNode',original)
    else delete globalThis.AudioWorkletNode
  })
  const port=Object.assign(new EventTarget(),{start(){}})
  globalThis.AudioWorkletNode=class{port=port}
  const pending=Promise.withResolvers()
  const context={audioWorklet:{addModule(){return pending.promise}}}
  let taps=0,frames=0
  const master={connect(){taps++}},drive=()=>{},pulse=()=>frames++
  const skipped=new AbortController()
  const first=audioClock(context,master,pulse,skipped.signal)
  skipped.abort()
  pending.resolve()
  await first
  assert.equal(port.onmessage,undefined)
  await audioClock(context,master,drive)
  for(let i=0;i<2;i++){
    const replay=new AbortController()
    await audioClock(context,master,pulse,replay.signal)
    port.dispatchEvent(new Event('message'))
    assert.equal(frames,i+1)
    replay.abort()
    port.dispatchEvent(new Event('message'))
    assert.equal(frames,i+1)
    assert.equal(port.onmessage,drive)
  }
  assert.equal(taps,1)
})
