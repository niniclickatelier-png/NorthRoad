import test from 'node:test'
import assert from 'node:assert/strict'
import {swardData,PATCHES} from '../src/sward-data.js'
import {makeTile} from '../src/tiles.js'
import {footing} from '../src/footing.js'
import {valleyFloor} from '../src/terraces.js'
import {meadowPerTile} from '../src/plant-pages.js'
import {TILE,route,LENGTH,verge} from '../src/route.js'
import {greywacke} from '../src/greywacke.js'
import {placements} from '../src/placement.js'

test('Short grass stays on the actual ground plane as the road is rebased',()=>{
  const id=9,ground=makeTile(id,true).ground
  // Impose a crossfall and a longitudinal grade on the streamed mesh.
  // A sample taken from the route function instead would fail this test.
  for(let j=0;j<ground.p.length;j+=3)
    ground.p[j+1]=.317*ground.p[j]-.146*ground.p[j+2]-.594
  const data=swardData(id,ground),xyz=new Float32Array(data.buffer)
  assert.ok(data.length/4>21000&&data.length/4<=PATCHES)
  assert.deepEqual(data,swardData(id,ground))
  for(let j=0;j<data.length;j+=4){
    const [x,y,z]=xyz.subarray(j,j+3),w=data[j+3]
    assert.ok(z<0&&z>-TILE)
    assert.ok(Math.abs(y-(.317*x-.146*z-.594))<.0001)
    assert.ok(Math.abs((w&63)/31.5-1-.317)<.016)
    assert.ok(Math.abs((w>>>6&63)/31.5-1+.146)<.016)
    assert.ok((w>>>12&63)>0)
    assert.ok(Math.abs(x-route(TILE*id-z).x)>4.07)
  }
})

test('The pasture returns after the coast and leaves snow and forest clear',()=>{
  const lap=LENGTH/TILE
  for(const i of [0,lap-1,lap,lap+1]){
    const tile=makeTile(i,true)
    assert.ok(swardData(i,tile.ground).length>13000)
    assert.ok(tile.debris.some((value,j)=>j%10===0&&value===11))
  }
  for(const i of [76,101,135])assert.equal(swardData(i,{}).length,0)
})

test('Guide posts keep their spacing across tiles and close up before the lake',()=>{
  function left(id){
    const {posts}=makeTile(id,true)
    return posts.filter((_,j)=>j%2===0&&posts[j+1]<0)
  }
  // The 180 m tile length is not a whole number of open-road intervals.
  assert.deepEqual([0,1,2].flatMap(left),[0,108,216,324,432])
  assert.deepEqual(left(24),[4320,4356,4392,4428,4464])
})

test('Tall tussock forms islands off the verge and fills the terrace within the root buffer',()=>{
  assert.ok(Math.abs(valleyFloor(LENGTH-.01)-valleyFloor(0))<1e-6)
  assert.equal(valleyFloor(5400),0)
  for(const i of [1,9,12,191,192,356]){
    const {ground,grass,base,tussocks}=makeTile(i,true)
    const seat=footing(ground,i)
    const {near,far,count}=landed(grass,base,seat)
    assert.equal(tussocks.buffer,grass.buffer)
    assert.equal(tussocks.length,count*8)
    for(let j=5;j<tussocks.length;j+=8)assert.ok(tussocks[j]>=32)
    if(i===356)assert.equal(near+far,0)
    else {
      assert.ok(far>1700)
      assert.ok(near>300&&near<far*.5)
    }
    assert.ok(grass.length/8<=meadowPerTile)
  }
  function landed(grass,base,seat){
    let near=0,far=0,count=0
    for(let j=0;j<grass.length;j+=8){
      if(grass[j+5]<32)continue
      count++
      const [x,y,z,,h]=grass.subarray(j,j+5)
      const s=base-z,r=route(s),offset=x-r.x
      assert.ok(z<=0&&z>=-TILE)
      assert.ok(Math.abs(offset)>8.2&&Math.abs(offset)>verge(r,Math.sign(offset))+1.2)
      assert.ok(Math.abs(seat(s,offset).y-y-h*.119)<.07)
      if(Math.abs(offset)<24)near++
      if(Math.abs(offset)>45)far++
    }
    return {near,far,count}
  }
})

test('Fractured valley blocks stay outside the chip seal on the approach and return',()=>{
  const shapes=[0,1,2].map(i=>greywacke(i).attributes.position)
  for(const id of [1,9,181,369]){
    const tile=makeTile(id,true),objects=placements(tile)
    let tall=0
    for(const [i,points] of shapes.entries()){
      const rows=objects['stone'+(15+i)]||[]
      for(let k=0;k<rows.length;k+=20){
        const s=tile.base-rows[k+14]
        const offset=Math.abs(rows[k+12]-route(s).x)
        if(offset>28)continue
        if(rows[k+5]>.85)tall++
        if(offset>10)continue
        for(let j=0;j<points.count;j++){
          const u=points.getX(j),v=points.getY(j),w=points.getZ(j)
          const x=rows[k+12]+rows[k]*u+rows[k+4]*v+rows[k+8]*w
          const at=s-(rows[k+2]*u+rows[k+6]*v+rows[k+10]*w)
          assert.ok(Math.abs(x-route(at).x)>4.21)
        }
      }
    }
    assert.ok(tall>9)
  }
})
