import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {tickerGate,stopTicker} from '../src/ticker.js'

const source=readFileSync(new URL('../src/ticker.worker.js',import.meta.url),'utf8')

test('An isolated page with shared memory disabled can still use the timeout clock',t=>{
  const shared=globalThis.SharedArrayBuffer
  const isolation=Object.getOwnPropertyDescriptor(globalThis,'crossOriginIsolated')
  t.after(()=>{
    globalThis.SharedArrayBuffer=shared
    if(isolation)Object.defineProperty(globalThis,'crossOriginIsolated',isolation)
    else delete globalThis.crossOriginIsolated
  })
  globalThis.crossOriginIsolated=false
  assert.equal(tickerGate(),undefined)
  globalThis.crossOriginIsolated=true
  const gate=tickerGate()
  assert.equal(Atomics.load(gate,0),0)
  stopTicker(gate)
  assert.equal(Atomics.load(gate,0),1)
  globalThis.SharedArrayBuffer=undefined
  assert.equal(tickerGate(),undefined)
  stopTicker(tickerGate())
})

// The isolated worker's clock can be tested with exact, late and
// interrupted OS sleeps, without depending on the host test scheduler.
function clock(stretch){
  const events=[],sleeps=[],gate={}
  let t=0
  const self={}
  const context={
    self,clearTimeout(){},performance:{now:()=>t},
    postMessage(step){events.push({step,t})},
    Atomics:{
      load(){return +(t>=4000)},
      wait(word,index,expected,ms){
        assert.equal(word,gate)
        assert.ok(ms>0&&Number.isFinite(ms))
        if(sleeps.length>5000)assert.fail('Excessive timer wakes')
        sleeps.push({t,ms})
        t+=stretch(t)*ms+.005
        return 'timed-out'
      }
    }
  }
  runInNewContext(source,context)
  self.onmessage({data:gate})
  return {events,sleeps}
}

test('A punctual device sleeps once per 120 Hz pulse after calibration',()=>{
  const {events,sleeps}=clock(()=>1)
  assert.equal(events.length,480)
  assert.equal(sleeps.filter(s=>s.t>1000).length,360)
  for(const [i,{step,t}] of events.entries()){
    assert.equal(step,i)
    assert.ok(Math.abs(t-i*1000/120)<.1)
  }
})

test('Coalescing an eight millisecond wait to 72 ms still wakes the silent film on time',()=>{
  const {events,sleeps}=clock(()=>9)
  assert.equal(events.length,480)
  assert.ok(sleeps.length<3*events.length)
  for(const [i,{step,t}] of events.entries()){
    assert.equal(step,i)
    assert.ok(Math.abs(t-i*1000/120)<1000/120)
  }
})

test('The worker recovers from a policy change without a burst of obsolete ticks',()=>{
  const {events,sleeps}=clock(t=>t>1000&&t<2500?9:1)
  assert.equal(sleeps.filter(s=>s.t>3100).length,108)
  assert.ok(events.length>=470)
  assert.equal(events.at(-1).step,479)
  assert.ok(events.every((e,i)=>!i||e.step>events[i-1].step&&e.t>events[i-1].t))
})
