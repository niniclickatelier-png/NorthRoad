import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Estimate,downloadProgress,viewProgress} from '../src/load-progress.js'

test('The halfway mark needs every byte and every decode',()=>{
  const progress=(loaded,decoded)=>downloadProgress({loaded,total:100,decoded,count:10})
  assert.equal(progress(0,0),2)
  assert.ok(progress(20,9)<progress(80,1))
  assert.ok(progress(100,9)<50)
  assert.equal(progress(100,10),50)
})

test('Terrain, probes, mirrors, main pipelines and warmup frames share one monotone scale',()=>{
  for(const cabin of [false,true]){
    let previous=67
    for(const phase of ['chunks','probe',...cabin?['rear','wing']:[],'shaders','frame']){
      for(const n of [0,1,4]){
        const value=viewProgress(cabin,phase,n,4)
        assert.ok(value>=previous&&value<=98)
        previous=value
      }
    }
    assert.equal(previous,98)
  }
})

test('Cached bytes count toward completion without inflating throughput',()=>{
  const eta=new Estimate(20)
  eta.measure(2,0)
  eta.download({loaded:0,total:100,cached:0},0)
  eta.download({loaded:70,total:100,cached:70},1)
  assert.equal(eta.label(1),'Estimating…')
  eta.download({loaded:75,total:100,cached:70},1)
  eta.download({loaded:80,total:100,cached:70},2)
  // 5 transferred in 1s, 20 still outstanding plus 20s of warmup.
  assert.equal(eta.remaining(2),24)
  eta.download({loaded:95,total:100,cached:70},3)
  assert.ok(eta.remaining(3)>21&&eta.remaining(3)<24)
  assert.equal(eta.label(12),'12s elapsed')
})

test('A slow first packet and a stalled connection cannot produce a spurious multi-hour ETA',()=>{
  const eta=new Estimate(20)
  eta.measure(2,0)
  eta.download({loaded:0,total:1000000,cached:0},0)
  eta.download({loaded:1,total:1000000,cached:0},5)
  assert.equal(eta.label(5),'Estimating…')
  eta.download({loaded:100001,total:1000000,cached:0},6)
  eta.measure(6,6)
  assert.equal(eta.label(6),'~30s left')
  assert.equal(eta.label(14),'14s elapsed')
  eta.download({loaded:100005,total:1000000,cached:0},15)
  eta.measure(6.01,15)
  assert.equal(eta.label(15),'Estimating…')
})

test('Warmup learns the current pace, drops stale guesses and waits for the first frame',()=>{
  const eta=new Estimate(40)
  eta.measure(50,0)
  assert.equal(eta.label(0),'~40s left')
  for(let i=1;i<=15;i++){
    eta.measure(50+i*2.5,i)
    eta.label(i)
  }
  assert.ok(Math.abs(eta.remaining(15)-5)<1)
  assert.equal(eta.label(23),'23s elapsed')
  eta.measure(99,24)
  assert.equal(eta.label(24),'Almost ready')
  eta.measure(100,25)
  assert.equal(eta.label(25),'Ready')
})

test('Two preflights with the same meter position follow the observed cost per remaining shader object',()=>{
  function shaders(began){
    const eta=new Estimate(10)
    eta.measure(50,0)
    eta.compile(0,120,began)
    eta.compile(60,120,10)
    eta.measure(viewProgress(false,'shaders',60,120),10)
    const remaining=eta.remaining(10)
    assert.equal(eta.remaining(10),remaining)
    assert.equal(eta.label(10,remaining),eta.label(10))
    eta.measure(99,11)
    assert.ok(eta.remaining(11)>0)
    eta.measure(100,12)
    assert.equal(eta.remaining(12),0)
    return remaining
  }
  assert.ok(shaders(3)-shaders(8)>4.9)
})

test('The network estimate learns a sustained change without counting a cached asset',()=>{
  const eta=new Estimate(3)
  for(let t=0;t<=12;t++){
    const cached=t>=4?5e6:0
    const network=1e4+Math.min(t,5)*1e6+Math.max(t-5,0)*8e6
    eta.download({loaded:network+cached,cached,total:90e6},t)
    if(t===4)assert.equal(eta.rate,1e6)
  }
  assert.ok(eta.rate>7.7e6&&eta.rate<=8e6)
  assert.equal(eta.bytesLeft,23990000)
})

test('Two consistent slow windows replace a queued burst without overreacting to one packet',()=>{
  const eta=new Estimate()
  let loaded=0
  const sample=(t,n)=>{
    loaded+=n
    eta.download({loaded,total:45e6,cached:0},t)
    eta.measure(2+45*loaded/45e6,t)
    return eta.remaining(t)
  }
  for(let t=0;t<5;t++)sample(t,2e6)
  sample(5,13e6)
  sample(6,240000)
  assert.ok(eta.rate>1e6)
  sample(7,260000)
  assert.ok(Math.abs(eta.rate-250000)<1000)
  for(let t=8;t<13;t++)sample(t,250000)
  const expected=eta.prior+(45e6-loaded)/250000
  assert.ok(Math.abs(eta.remaining(12)-expected)<5)
})

test('A model delivered in short decoded bursts cannot set the rate for the whole valley',()=>{
  const eta=new Estimate(),total=18e6,steady=220000
  let loaded=2000
  for(let i=0;i<=100;i++){
    // Progress events on four parallel phone requests. A couple of
    // responses advance much farther than the steady link in 200 ms.
    if(i)loaded+=steady/20
    if(i>2&&i<=6)loaded+=45000
    if(i>47&&i<=51)loaded+=95000
    eta.download({loaded,cached:0,total},i/20)
    eta.measure(2+45*loaded/total,i/20)
    const seconds=eta.remaining(i/20)
    if(i>=20){
      const expected=eta.prior+(total-loaded)/steady
      assert.ok(Math.abs(seconds-expected)<5,'The first packets skewed the clock at '+i/20)
    }
  }
})

test('Sustained acceleration replaces the early rate even with frequent progress events',()=>{
  const eta=new Estimate()
  for(let i=0;i<=200;i++){
    const t=i/20
    const loaded=500+Math.min(5,t)*2e5+Math.max(0,t-5)*4e6
    eta.download({loaded,cached:0,total:36e6},t)
  }
  assert.ok(eta.rate>3.8e6&&eta.rate<=4.01e6)
})
