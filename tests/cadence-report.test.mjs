import test from 'node:test'
import assert from 'node:assert/strict'
import {report} from '../tools/cadence-report.mjs'
import {LENGTH} from '../src/route.js'

function trace(){
  const samples=[25,60,184,196,232].map((t,i)=>({
    s:LENGTH-1.5+i*.77,t,width:960,gpu:i===2?null:20+i,
    cpu:6,ms:31,draws:254,cut:i===3,repeated:i===3
  }))
  return {samples,seconds:[{dropped:1,MB:975,visibility:'visible'}],
    duration:270,calls:5,acquired:4,overwrites:1,loadingMs:6200}
}

test('A gap at the loop boundary counts once, including overwritten acquisitions and the trailing interval',()=>{
  const data=report(trace())
  const [first,second]=data.sections
  assert.equal(data.sections.length,2)
  assert.equal(first.name,'Caspian Sea')
  assert.equal(second.lap,2)
  assert.equal(first.seconds,.06)
  assert.equal(second.seconds,.21)
  assert.equal(data.all.tileCrossings,1)
  assert.equal(data.all.gpu.n,4)
  assert.equal(data.all.gap.peak,124)
  assert.equal(data.worstGaps[0].tileChange,true)
  assert.equal(data.all.intervalsOverTwoFrames,1)
  assert.equal(data.all.cuts,1)
  assert.equal(data.all.fps,14.815)
  assert.equal(first.acquired+second.acquired,data.all.acquired)
  assert.equal(data.overwrites,1)
})

test('Queue-only timings survive without reporting zero GPU costs',()=>{
  const rec=trace()
  for(const r of rec.samples)r.gpu=null
  assert.equal(report(rec).all.gpu,null)
  rec.calls++
  assert.throws(()=>report(rec),/canvas count/)
  rec.calls--
  rec.samples[2].t=12
  assert.throws(()=>report(rec),/Non-monotonic/)
})
