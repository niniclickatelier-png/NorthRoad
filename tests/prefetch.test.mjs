import {test} from 'node:test'
import assert from 'node:assert/strict'
import {requests,neighborhood} from '../src/requests.js'
import {LENGTH,TILE} from '../src/route.js'

test('Worker results received before the scene exists stay in staging until needed',async()=>{
  const posted=[],loaded=[]
  const worker={postMessage:data=>posted.push(data)}
  const load=requests(worker,data=>loaded.push(data.id))
  const coast={key:'water1/-1',water:1,lap:-1}
  for(const value of [coast,3,0,coast,0])load.prefetch(value)
  assert.deepEqual(posted,[coast,3,0])
  worker.onmessage({data:{id:1,key:coast.key}})
  worker.onmessage({data:{id:0}})
  assert.deepEqual(loaded,[])
  await load(0)
  const first=load(3)
  assert.equal(first,load(3))
  worker.onmessage({data:{id:3}})
  await first
  await load(coast)
  assert.deepEqual(loaded,[0,3,1])
  assert.equal(posted.length,3)
})

test('An early generation failure reaches the loader even if a tile was prefetched',async()=>{
  const worker={postMessage(){},terminate(){}}
  const load=requests(worker,()=>assert.fail('unexpected installation'))
  load.prefetch(5)
  load.prefetch(6)
  worker.onmessage({data:{id:5}})
  worker.onmessageerror()
  await assert.rejects(load(5),/terrain data/)
  await assert.rejects(load(6),/terrain data/)
})

test('The first view keeps its full corridor and only the water in reach before the next tile',()=>{
  for(const s of [-184,0,17712,2*LENGTH+8]){
    const centre=Math.floor(s/TILE)
    for(const arrival of [true,false]){
      const jobs=neighborhood(s,arrival)
      const terrain=jobs.filter(Number.isInteger)
      assert.equal(terrain[0],centre-4)
      assert.equal(terrain.at(-1),centre+11)
      assert.equal(terrain.length,16)
    }
  }
  for(const lap of [-2,0,1,14]){
    assert.deepEqual(neighborhood(lap*LENGTH,true).filter(j=>j.key).map(j=>j.key),['water1/'+(lap-1)])
    assert.deepEqual(neighborhood(lap*LENGTH+6340,true).filter(j=>j.key).map(j=>j.key),['water0/'+lap])
    const jobs=neighborhood(lap*LENGTH)
    assert.ok(jobs.some(job=>job.water===1&&job.lap===lap-1))
    assert.ok(jobs.some(job=>job.water===0&&job.lap===lap))
  }
})
