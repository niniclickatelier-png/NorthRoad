          import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LENGTH,chapters,route,broadleafCover,mountainForestCover,snowCover} from '../src/route.js'

test('NorthRoad follows the full Karaj-to-Caspian itinerary in order',()=>{
  assert.deepEqual(chapters.map(c=>c.name),[
    'Karaj','Karaj Dam','Asara','Gachsar','Dizin','Kandovan Tunnel',
    'Siah Bisheh','Hezar Cham','Hoseinabad','Valiabad','Marzanabad','Chalus','Caspian Sea'
  ])
  assert.deepEqual(chapters.map(c=>c.start),[0,2300,4700,7100,9500,11900,14500,17100,19700,22200,24900,28200,31200])
  assert.ok(chapters.every((c,i)=>i===0||c.start>chapters[i-1].start))
  assert.equal(chapters.at(-1).destination,true)
  assert.match(chapters.at(-1).landmark,/Caspian Sea shoreline/)
  assert.doesNotMatch(chapters.at(-1).landmark,/walk|park|pedestrian/i)
})

test('humid low-valley and mountain-forest masks are bounded and deterministic',()=>{
  for(let d=0;d<=LENGTH;d+=37){
    const low=broadleafCover(d),high=mountainForestCover(d),r=route(d)
    assert.ok(low>=0&&low<=1)
    assert.ok(high>=0&&high<=1)
    assert.ok(r.wood>=low*.94-1e-9)
    assert.ok(r.wood>=high*.88-1e-9)
    assert.equal(r.broadleaf,low)
    assert.equal(r.mountainForest,high)
  }
})

test('NorthRoad no longer carries the source alpine snow or glacier chapter mask',()=>{
  for(let d=0;d<=LENGTH;d+=37){
    assert.equal(snowCover(d),0)
    const r=route(d)
    assert.equal(r.snow,0)
    assert.equal(r.alpine,0)
  }
})

test('the forest profile remains continuous across the route wrap',()=>{
  const a=route(-.01),b=route(LENGTH-.01)
  assert.ok(Math.abs(a.wood-b.wood)<1e-9)
  assert.ok(Math.abs(a.broadleaf-b.broadleaf)<1e-9)
  assert.ok(Math.abs(a.mountainForest-b.mountainForest)<1e-9)
})
