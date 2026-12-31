import test from 'node:test'
import assert from 'node:assert/strict'
import {LENGTH,route,section,verge} from '../src/route.js'
import {populationRange,bankBlocks} from '../src/instances.js'

test('Distant blocks keep their complete transform and tint regardless of tilt',()=>{
  const data=new Float32Array(80)
  for(let i=0;i<data.length;i+=20){
    data[i+12]=135
    data[i+13]=42
    data[i+14]=-7
    data[i+16]=(i+.52)/80
    data[i+19]=1
  }
  data[0]=.53
  data[21]=.91
  data[22]=.91
  data[45]=1.27
  data[68]=.48
  data[69]=.48
  data[70]=.48
  const copy=data.slice()
  assert.deepEqual(bankBlocks(data),data.slice(20,60))
  assert.deepEqual(data,copy)
  assert.equal(bankBlocks(data.subarray(0,20)).length,0)
})

test('A distant shore keeps its boulders for per-rock culling without extending the whole understory',()=>{
  const rows=new Float32Array(40)
  rows[5]=2.41
  rows[25]=1.7
  for(const token of ['stone2','stone4','stone5','stone6','stone7']){
    assert.equal(populationRange('woods',token,rows,true),'cape')
    assert.equal(populationRange('woods',token,rows,false),'woods')
  }
  rows[25]=17.3
  assert.equal(populationRange('woods','stone5',rows,false),'cape')
  assert.equal(populationRange('woods','pine0',rows,true),'woods')
  assert.equal(populationRange('detail','stone11',rows,true),'detail')
})

test('The narrow moraine drains to the lake, preserving the verge and broken bays on later laps',()=>{
  for(let lap=0;lap<3;lap++){
    const cuts=[]
    for(let s=6040;s<8070;s+=2){
      const r=route(lap*LENGTH+s)
      const lip=verge(r,1)+.4
      const shoulder=section(r,lip).y
      assert.ok(shoulder<=r.h&&shoulder>=r.h-.21)
      let first=0,y=section(r,7).y
      for(let off=8;off<=96;off++){
        const h=section(r,off).y
        assert.ok(Math.abs(y-h)<2.2)
        if(!first&&h<=4.1)first=off
        y=h
      }
      assert.ok(first>lip+4)
      if(s>=7160&&s<7510)cuts.push(first)
    }
    // Irregularities in the water line over a 12 m reach. A smooth
    // road embankment varied by little more than a metre here.
    const delta=cuts.slice(6).map((edge,j)=>edge-cuts[j])
    const rms=Math.sqrt(delta.reduce((sum,d)=>sum+d*d,0)/delta.length)
    assert.ok(rms>1.85&&rms<4.9)
  }
})
