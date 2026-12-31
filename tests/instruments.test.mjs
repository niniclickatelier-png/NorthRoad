import {test} from 'node:test'
import assert from 'node:assert/strict'
import {counters} from '../src/instruments.js'
import {Drive} from '../src/drive.js'

test('The trip wheel turns every hundred metres and the total in whole kilometres',()=>{
  assert.deepEqual(counters(0),[45312,276])
  assert.deepEqual(counters(99.999),[45312,276])
  assert.deepEqual(counters(100),[45312,277])
  assert.deepEqual(counters(999),[45312,285])
  assert.deepEqual(counters(1000),[45313,286])
  assert.deepEqual(counters(972400),[46284,0])
  assert.deepEqual(counters(54688000),[0,7156])
})

test('The total and trip continue when the next valley begins',()=>{
  const drive=new Drive(32394)
  for(let i=0;i<25;i++)drive.tick(1/24)
  assert.ok(drive.state.s>32400)
  assert.deepEqual(counters(drive.state.travel),[45344,600])
})
