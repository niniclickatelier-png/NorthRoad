import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {LENGTH,TILE,tunnels} from '../src/route.js'
import {packPosts,unpackPosts} from '../src/elevation.js'
import {regional,regionsAt,cirqueVisible,sharedLoad,surveyLayers} from '../src/route-assets.js'
import {neighborhood,portalReach,requests} from '../src/requests.js'
import {pressSurfaces,surfaceSequence,surfaceMaps} from '../src/press.js'

test('Both packed surveys round trip every post, including signed wraps and independent axes',()=>{
  for(const [name,stride] of [['massif',1],['needles',3]]){
    const file=readFileSync(new URL('../public/terrain/'+name+'.bin',import.meta.url))
    const posts=new Uint16Array(file.buffer,file.byteOffset,file.length/2)
    assert.deepEqual(unpackPosts(packPosts(posts,stride),stride),posts)
    const limits=Uint16Array.of(65535,32768,0,32767,65534,1,0,0,65535)
    assert.deepEqual(unpackPosts(packPosts(limits,stride),stride),limits)
  }
  assert.throws(()=>unpackPosts(new Uint8Array(5),1),/Incomplete/)
  assert.throws(()=>unpackPosts(new Uint8Array(8),3),/Incomplete/)
})

test('The opening has no glacier or forest dependencies and every visible tile is covered on either lap',()=>{
  for(const offset of [-LENGTH,0,11*LENGTH]){
    assert.deepEqual(regionsAt(offset),[])
    assert.deepEqual(regionsAt(offset+6340),['cirque'])
    assert.ok(regionsAt(offset+17150).includes('pass'))
    assert.ok(!regionsAt(offset+28100).includes('cirque'))
    for(let d=0;d<LENGTH;d+=17){
      const s=d+offset
      const needed=regionsAt(s)
      for(const at of [s,s+TILE-1]){
        if(cirqueVisible(at))assert.ok(needed.includes('cirque'))
      }
      const end=(Math.floor(d/TILE)+12)*TILE
      if(end>10390)assert.ok(needed.includes('pass'))
      for(const key of needed)assert.ok(regionsAt(s,2000).includes(key))
    }
  }
  assert.equal(cirqueVisible(3950),false)
  assert.ok(cirqueVisible(3951))
  assert.equal(cirqueVisible(27100),false)
  assert.ok(regionsAt(2000,2000).includes('cirque'))
  assert.ok(regionsAt(7000,2000).includes('pass'))
})

test('Tunnel covers stream before the first visible tile without rebuilding at lap seams',()=>{
  const bores=(s,start)=>neighborhood(s,start).filter(j=>j.bore!==undefined).map(j=>j.key)
  for(const lap of [0,2,9]){
    assert.deepEqual(bores(lap*LENGTH,true),[])
    for(const [i,[from,to]] of tunnels.entries()){
      const s=lap*LENGTH+(from+to)/2
      for(const sign of [-1,1]){
        assert.deepEqual(bores(s+sign*(portalReach+TILE-1),true),['bore'+i])
        assert.deepEqual(bores(s+sign*(portalReach+TILE+1),true),[])
        assert.deepEqual(bores(s+sign*(portalReach+900),false),['bore'+i])
      }
    }
  }
})

test('Each progressive layer packs independently and the horizon reads slopes before disposal',async()=>{
  for(const names of [...surveyLayers,...Object.values(regional)]){
    const jobs=new Map(names.map(name=>[name,Promise.resolve({name,image:{}})]))
    const packed=[]
    for await(const map of surfaceSequence(jobs))packed.push(map.name)
    assert.deepEqual(packed,surfaceMaps.filter(name=>names.includes(name)))
    let steps=0
    await pressSurfaces({backend:{device:{features:new Set()}}},jobs,n=>steps+=n)
    assert.equal(steps,packed.length)
  }
})

test('A speculative request is shared with a seek and can recover from one failed transfer',async()=>{
  let attempts=0
  const load=sharedLoad(async()=>{
    if(++attempts===1)throw new Error('Offline')
    return 42
  })
  const first=load()
  assert.equal(first,load())
  await assert.rejects(first,/Offline/)
  const retry=load()
  assert.equal(retry,load())
  assert.equal(await retry,42)
  assert.equal(load(),retry)
  assert.equal(attempts,2)
})

test('An asynchronously installed tile remains pending and propagates dependency failures',async()=>{
  let messages=0,gate=Promise.withResolvers()
  const worker={postMessage(){messages++},terminate(){}}
  const request=requests(worker,()=>gate.promise)
  const first=request(3)
  worker.onmessage({data:{id:3}})
  assert.equal(first,request(3))
  assert.equal(messages,1)
  gate.reject(Error('No grove'))
  await assert.rejects(first,/No grove/)
  gate=Promise.withResolvers()
  const again=request(3)
  worker.onmessage({data:{id:3}})
  gate.resolve()
  await again
  assert.equal(messages,2)
  const final=request(4)
  request.stop('Disconnected')
  await assert.rejects(final,/Disconnected/)
})
