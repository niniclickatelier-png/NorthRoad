import {test} from 'node:test'
import assert from 'node:assert/strict'
import {basinData,lakes} from '../src/basin.js'
import {streamRocks} from '../src/current.js'
import {bend,LENGTH,TILE,route,section,crossings} from '../src/route.js'

const gorge=crossings.find(c=>c.gorge)

test('Outwash bars break the current on both sides without blocking the deep run',()=>{
  const c=crossings.find(c=>c.outwash)
  const id=lakes.findIndex(q=>q[4]===c.water)
  for(const lap of [0,1,5]){
    const centre=lap*LENGTH+(c.from+c.to)*.5
    const signs=new Set()
    let emerged=0,submerged=0
    for(let i=Math.floor((centre-115)/TILE);i<=Math.floor((centre+115)/TILE);i++){
      const stones=streamRocks(i)
      assert.deepEqual(stones,streamRocks(i))
      for(const [x,y,z,,h] of stones){
        assert.equal(Math.floor(-z/TILE),i)
        const r=route(-z),offset=x-r.x,bed=section(r,offset).y
        if(Math.abs(offset)>83||c.water-bed<1.49||y+h<c.water-.41)continue
        assert.ok(Math.abs(offset)>8.9&&y<bed)
        signs.add(Math.sign(offset))
        if(y+h>c.water)emerged++
        else submerged++
      }
    }
    assert.equal(signs.size,2)
    assert.ok(emerged>3&&submerged>=3)
    const {uv,depth,current}=basinData(id,lap)
    let total=0,white=0
    for(let i=0;i<depth.length;i++){
      if(depth[i]<1.4||Math.abs(uv[i*2])>80)continue
      total++
      if(current[4*i+2]>.32)white++
    }
    assert.ok(white/total>.04&&white/total<.22,'isolated wakes in the deep channel')
  }
})

test('A winding wet channel survives both talus shelves on later laps',()=>{
  for(const lap of [0,1,5,300]){
    const center=lap*LENGTH+(gorge.from+gorge.to)*.5
    for(let a=-268;a<=268;a+=4){
      const along=center+bend(a,gorge.from)
      let width=0,pool=0
      for(let ds=-70;ds<=70;ds+=2){
        const depth=gorge.water-section(route(along+ds),a*gorge.flow).y
        if(depth>0)width+=2
        if(Math.abs(ds)<=40)pool=Math.max(pool,depth)
      }
      assert.ok(width>24&&width<109,'wet section at '+a+' m from road on lap '+lap)
      assert.ok(pool>.72,'blocked river at '+a)
    }
  }
})

test('Gorge obstacle positions and aeration repeat exactly when streamed again',()=>{
  let blocks=0
  const a=Math.floor(gorge.from/TILE),b=Math.floor(gorge.to/TILE)
  for(let id=a-1;id<=b+1;id++){
    const stones=streamRocks(id)
    for(const [,y,z,,h] of stones){
      assert.equal(Math.floor(-z/TILE),id)
      if(y<gorge.water&&y+h>gorge.water)blocks++
    }
    assert.deepEqual(streamRocks(id),stones)
  }
  assert.ok(blocks>100)
  const id=lakes.findIndex(q=>q[4]===gorge.water)
  const first=basinData(id,0)
  const second=basinData(id,0)
  assert.deepEqual(first.current,second.current)
  assert.deepEqual(first.depth,second.depth)
  for(let k=2;k<first.current.length;k+=4)assert.ok(first.current[k]>=0&&first.current[k]<=1)
})
