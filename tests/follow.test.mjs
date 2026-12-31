import test from 'node:test'
import assert from 'node:assert/strict'
import {DT} from '../src/cadence.js'
import {followPrompt} from '../src/follow.js'

function tab(){
  const data=new Map()
  return {localStorage:{getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)}}
}

test('The invitation waits for five cumulative minutes of driving, including a partial minute before reload',()=>{
  const browser=tab()
  const first=followPrompt(browser)
  first.drive(122)
  assert.equal(first.claim(),false)
  first.drive(7)
  first.save()
  const next=followPrompt(browser)
  next.drive(171-DT)
  assert.equal(next.claim(),false)
  next.drive(DT)
  assert.equal(next.claim(),true)
})

test('Reaching five minutes saves eligibility, and the first opening consumes it even without a click',()=>{
  const browser=tab()
  const first=followPrompt(browser)
  const other=followPrompt(browser)
  for(let i=0;i<300/DT;i++)first.drive(DT)
  assert.equal(other.claim(),true)
  assert.equal(other.claim(),false)
  first.drive(12)
  first.save()
  assert.equal(first.claim(),false)
  const reload=followPrompt(browser)
  reload.drive(600)
  assert.equal(reload.claim(),false)
})

test('Unavailable storage cannot interrupt the drive or cause a repeated invitation',()=>{
  for(const browser of [
    {get localStorage(){throw Error('Blocked')}},
    {localStorage:{getItem:()=>null,setItem(){throw Error('Quota')}}}
  ]){
    const prompt=followPrompt(browser)
    prompt.drive(300)
    prompt.save()
    assert.equal(prompt.claim(),false)
  }
})
