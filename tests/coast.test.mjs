import test from 'node:test'
import assert from 'node:assert/strict'
import {LENGTH,route,section,verge,frame} from '../src/route.js'
import {barrier} from '../src/barrier.js'
import {shoreline} from '../src/tide.js'

test('The ocean bed stays under water beyond the rocky platform',()=>{
  for(let lap=0;lap<3;lap++)for(let station=22198;station<29700;station+=9){
    const r=route(station+lap*LENGTH)
    for(const a of [241,471,610,755,897,1169]){
      assert.ok(section(r,-a).y<-.61,'Land emerged offshore at '+station+' / '+a)
    }
  }
})

test('The coast opens at gravel terraces and keeps the guard rail above cliffs',()=>{
  for(const station of [23342,24631,27227,29013]){
    const r=route(station)
    assert.equal(barrier(r,-1),false)
    assert.ok(r.h>3.9&&r.h<13)
    const gravel=verge(r,-1)
    assert.ok(section(r,-gravel).y>r.h-.31,'Cut into the shoulder')
  }
  for(const station of [22002,22772,25288,25988,28000]){
    assert.equal(barrier(route(station),-1),true)
  }
  for(let station=21200;station<31100;station+=5){
    const r=frame(station)
    assert.ok(Math.abs(r.pitch)<.127,'Excess coastal grade at '+station)
  }
})

test('Breakers align with the outermost continuous waterline',()=>{
  const offsets=[0,-8,-12,-17,-21,-25,-80]
  const row=[-6,-3,-.8,2.7,-.5,1.5,4]
  const bed=[...row,...row,...row,...row]
  const data=Array(bed.length).fill(33)
  shoreline(offsets,2,5,row.length,bed,data)
  assert.deepEqual(data.slice(0,row.length),Array(row.length).fill(33))
  for(let i=row.length;i<data.length;i++)assert.ok(Math.abs(data[i]+offsets[i%row.length]+22)<1e-5)
})

import {makeTile} from '../src/tiles.js'
import {placements} from '../src/placement.js'
import {thicketMesh} from '../src/scrub.js'
import {flaxMesh} from '../src/harakeke.js'
import {branchRadius} from '../src/clearance.js'
import {reefs,reefDistance} from '../src/reefs.js'
import {stack} from '../src/limestone-stack.js'

test('The rock survey used by the surf stays offshore across laps',()=>{
  for(const lap of [0,1,71]){
    const survey=reefs(lap)
    assert.ok(survey.length>20)
    for(const g of survey){
      assert.ok(g.stones.length)
      assert.ok(reefDistance(g.x,g.s,[g])<0)
      for(const rock of g.stones)assert.ok(rock.x+.5*(rock.w+rock.d)<route(rock.s).x-7)
    }
  }
  for(let i=0;i<3;i++){
    const g=stack(i)
    const p=g.attributes.position
    assert.ok(g.index.array.every(n=>n<p.count))
    assert.ok(g.attributes.normal.array.every(Number.isFinite))
    g.computeBoundingBox()
    assert.ok(Math.abs(g.boundingBox.max.y-1)<1e-5)
    assert.ok(Math.abs(g.boundingBox.min.y)<1e-5)
  }
})

test('Flax fans and each fork on the outside of the shrub crown clear the asphalt',()=>{
  const brush=thicketMesh().attributes.position,flax=flaxMesh(),flowering=flaxMesh(true)
  assert.ok(flax.proxy.index.array.every(i=>i<flax.geometry.attributes.position.count))
  for(let j=0;j<brush.count;j++)assert.ok(Math.hypot(brush.getX(j),brush.getZ(j))<=branchRadius)
  for(const id of [38,119,130,136,144,150,161]){
    const t=makeTile(id,true)
    const table=placements(t)
    for(const [name,p] of [['scrub',brush],['flax',flax.geometry.attributes.position],['flowering',flowering.geometry.attributes.position]]){
      const data=table[name]||[]
      for(let i=0;i<data.length;i+=20){
        const x=data[i+12],s=t.base-data[i+14]
        if(Math.abs(x-route(s).x)>13)continue
        // Enclose the leaves, including those above or below road level.
        const dx=route(s+.5).x-route(s-.5).x
        let radius=0
        for(let k=0;k<p.count;k++){
          const u=p.getX(k),w=p.getZ(k)
          const along=u*data[i+2]+w*data[i+10]
          const across=u*data[i]+w*data[i+8]+along*dx
          radius=Math.max(radius,Math.abs(across)+.016*along**2)
        }
        assert.ok(Math.abs(x-route(s).x)-radius>3.627,name+' at '+s)
      }
    }
  }
})
