import {test} from 'node:test'
import assert from 'node:assert/strict'
import {requests} from '../src/requests.js'

test('Overlapping terrain requests share a job and dispatch by tile or lake key',async()=>{
  const posted=[],loaded=[]
  const worker={postMessage:data=>posted.push(data)}
  const load=requests(worker,data=>loaded.push(data))
  const a=load(0),b=load(0),c=load({key:'water1/0'})
  assert.equal(a,b)
  assert.deepEqual(posted,[0,{key:'water1/0'}])
  worker.onmessage({data:{key:'water1/0',id:1}})
  worker.onmessage({data:{id:0}})
  await Promise.all([a,b,c])
  assert.deepEqual(loaded,[{key:'water1/0',id:1},{id:0}])
})

test('An early worker failure aborts in-flight and future terrain requests',async()=>{
  let stopped=false
  const worker={postMessage(){},terminate(){stopped=true}}
  const load=requests(worker,()=>assert.fail('should never install'))
  const tile=load(8),lake=load({key:'water0/1'})
  worker.onerror({message:'Worker unavailable'})
  assert.equal(stopped,true)
  await Promise.all([tile,lake,load(4)].map(job=>assert.rejects(job,/Worker unavailable/)))
})

test('A lost device cancels the stream even if its worker will never respond',async()=>{
  let stops=0
  const request=requests({postMessage(){},terminate(){stops++}},()=>assert.fail())
  request.prefetch(2)
  const pending=request(2)
  request.stop('Device lost')
  request.stop('Other error')
  await assert.rejects(pending,/Device lost/)
  await assert.rejects(request(3),/Device lost/)
  assert.equal(stops,1)
})
