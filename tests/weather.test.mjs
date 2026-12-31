          import test from 'node:test'
import assert from 'node:assert/strict'
import {weatherAt,weatherPhases} from '../src/weather.js'

test('NorthRoad weather progresses from sunshine through rain and mist to night',()=>{
  assert.deepEqual(weatherPhases.map(x=>x.kind),['sunny','cloudy','rain','mist','clearing','sunset','blue-hour','night'])
  assert.equal(weatherAt(0).kind,'sunny')
  assert.ok(weatherAt(11000).rain>0.5)
  assert.ok(weatherAt(17000).fog>0.5)
  assert.ok(weatherAt(32000).day<0.1)
})

test('weather values remain bounded and transitions continuous',()=>{
  for(let s=0;s<=32400;s+=25){
    const w=weatherAt(s)
    for(const key of ['cloud','fog','rain','day'])assert.ok(w[key]>=0&&w[key]<=1)
  }
  for(const boundary of weatherPhases.slice(1)){
    const before=weatherAt(boundary.at-1),after=weatherAt(boundary.at+1)
    assert.ok(Math.abs(before.cloud-after.cloud)<0.02)
    assert.ok(Math.abs(before.day-after.day)<0.02)
  }
})
