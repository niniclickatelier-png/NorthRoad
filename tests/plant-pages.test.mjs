import test from 'node:test'
import assert from 'node:assert/strict'
import {BufferAttribute,BufferGeometry} from 'three/webgpu'
import {extent} from '../src/extent.js'
import {setBounds} from '../src/relief.js'
import {plantPages,highCrowns} from '../src/plant-pages.js'
import {TILE,originAt} from '../src/route.js'
import {makeTile} from '../src/tiles.js'
import {basinData} from '../src/basin.js'

test('Worker culling volumes agree exactly with Three on the road, shore and terrain',()=>{
  const {road,ground}=makeTile(47)
  for(const {p} of [road,ground,basinData(0,1)]){
    const ref=new BufferGeometry().setAttribute('position',new BufferAttribute(p,3))
    ref.computeBoundingSphere()
    ref.computeBoundingBox()
    const installed=new BufferGeometry()
    setBounds(installed,extent(p))
    assert.deepEqual(installed.boundingBox,ref.boundingBox)
    assert.deepEqual(installed.boundingSphere,ref.boundingSphere)
  }
})

function fixture(t){
  const real=globalThis.GPUBufferUsage
  t.after(()=>{if(real===undefined)delete globalThis.GPUBufferUsage})
  globalThis.GPUBufferUsage??={COPY_DST:8,COPY_SRC:4}
  const buffer=({size})=>({size,words:new Uint32Array(size/4)})
  const writes=[]
  const device={
    createBuffer:buffer,
    createCommandEncoder:()=>({
      copyBufferToBuffer(a,i,b,j,n){b.words.set(a.words.subarray(i/4,(i+n)/4),j/4)},
      finish(){}
    }),
    queue:{
      writeBuffer(dst,off,words,start,n){
        writes.push(n)
        dst.words.set(words.subarray(start,start+n),off/4)
      },
      submit(){}
    }
  }
  const roots=buffer({size:1024*1024}),verge={source:buffer({size:512*1024})}
  const update=plantPages(device,roots,verge,20000)
  const corridor=new Map()
  const add=id=>{
    const plants=n=>{
      const a=new Float32Array(n*8)
      for(let i=0;i<a.length;i++)a[i]=(i+id)*.341
      return a
    }
    const sward=new Uint32Array(8001*4)
    const coord=new Float32Array(sward.buffer)
    for(let i=0;i<sward.length;i+=4){
      coord[i+2]=.125*i+id
      sward[i+3]=0xff813572
    }
    corridor.set(id,{grass:plants(5666),shrubs:plants(37),highCrowns:plants(13),conifers:plants(99),sward})
  }
  function verify(s){
    const {size,meadow,trees,groups}=update(s,corridor,true)
    let count=0
    const centre=Math.floor(s/TILE)
    function match(field,radius,stride,buffer,from=-radius){
      for(let id=centre+from;id<=centre+radius;id++){
        const source=corridor.get(id)?.[field]
        if(!source)continue
        const expected=source.slice()
        const positions=new Float32Array(expected.buffer)
        for(let i=2;i<positions.length;i+=stride)positions[i]+=originAt(s)-id*TILE
        assert.deepEqual(buffer.words.subarray(count,count+source.length),new Uint32Array(expected.buffer))
        count+=source.length
      }
    }
    match('grass',1,8,roots)
    assert.equal(meadow,count/8)
    match('shrubs',5,8,roots)
    match('highCrowns',9,8,roots,6)
    match('tussocks',2,8,roots,2)
    match('tussocks',-2,8,roots,-2)
    assert.equal(trees,count/8)
    match('conifers',5,8,roots)
    assert.equal(size,count/8)
    count=0
    match('sward',1,4,verge.source)
    assert.equal(groups,Math.ceil(count/512))
    assert.equal(verge.groups,groups)
    assert.ok(verge.source.words.subarray(count,groups*512).every(x=>!x))
  }
  return {add,verify,advance:(s,mode=true)=>update(s,corridor,mode),writes,corridor}
}

test('The extra tiles carry only tall broadleaf crowns with their original size, colour and position',()=>{
  const {shrubs}=makeTile(153,true)
  const high=highCrowns(shrubs)
  let seen=0
  assert.ok(high.length>800)
  for(let i=0;i<shrubs.length;i+=8){
    if(shrubs[i+5]!==6||shrubs[i+4]<=2.6)continue
    assert.deepEqual(high.subarray(seen,seen+8),shrubs.subarray(i,i+8))
    seen+=8
  }
  assert.equal(high.length,seen)
})

test('Across the flats only the tall fringe of the outer two meadows is drawn, once per root',t=>{
  const {add,corridor,advance,verify}=fixture(t)
  for(let i=1;i<=10;i++){
    add(i)
    const page=corridor.get(i)
    page.tussocks=page.grass.subarray(4873*8)
  }
  for(const id of [4,5,6,7,8,7,6,5,4]){
    advance(id*TILE-1,'complete')
    verify(id*TILE)
  }
})

test('The far canopy follows a late tile into the adjacent shrub population',t=>{
  const {add,advance,verify}=fixture(t)
  for(let i=19;i<=31;i++)add(i)
  verify(23*TILE+1)
  add(32)
  verify(23*TILE+2)
  for(let i=24;i<=28;i++){
    advance(i*TILE-.01,'complete')
    verify(i*TILE)
  }
})

test('Starting just before a tile change preloads the full next population',t=>{
  const {add,advance,writes,verify}=fixture(t)
  for(let i=-2;i<12;i++)add(i)
  advance(899.99,'complete')
  writes.length=0
  // Isolate the switch from staging work for the following tile.
  advance(900,false)
  assert.equal(writes.length,0)
  verify(900)
})

test('Optional distant trees cannot evict nearby conifers or exhaust the root buffer',t=>{
  const {add,corridor,advance,verify}=fixture(t)
  add(8)
  add(14)
  const extra=corridor.get(14)
  extra.highCrowns=new Float32Array(8*40000).fill(1)
  const {size,trees}=advance(8*TILE,false)
  assert.equal(size,32768)
  assert.equal(size-trees,99)
  // Only this prefix fits. Check packed coordinates and the trailing pines.
  extra.highCrowns=extra.highCrowns.subarray(0,(trees-5666-37)*8)
  verify(8*TILE)
})

test('Late distant tiles without crowns do not restart the plant upload',t=>{
  const {add,corridor,advance,writes}=fixture(t)
  add(4)
  advance(4*TILE,false)
  writes.length=0
  add(11)
  corridor.get(11).highCrowns=new Float32Array()
  advance(4*TILE+1,false)
  assert.equal(writes.length,0)
})

test('The next pasture is complete before crossing a floating origin and includes packed NaN bits',t=>{
  const {add,verify,advance,writes}=fixture(t)
  for(let i=-2;i<12;i++)add(i)
  verify(726)
  for(let j=0;j<10;j++){
    writes.length=0
    advance(727+j)
    assert.ok(writes.reduce((a,b)=>a+b,0)<=65536+512)
  }
  writes.length=0
  verify(900)
  assert.equal(writes.length,0)
})

test('Partial vegetation uploads recover on seeks, reversals and late worker replies',t=>{
  const {add,verify,advance,corridor}=fixture(t)
  for(let i=8;i<=15;i++)add(i)
  verify(1800)
  advance(1801)
  verify(1980)
  advance(1981)
  add(16)
  verify(1982)
  verify(1600)
  corridor.clear()
  verify(30755)
  add(170)
  verify(30760)
  advance(30761)
  verify(30762)
})
