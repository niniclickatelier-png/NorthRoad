import test from 'node:test'
import assert from 'node:assert/strict'
import {makeTile} from '../src/tiles.js'
import {route,section,TILE} from '../src/route.js'
import * as clearance from '../src/clearance.js'
import * as instances from '../src/instances.js'
import * as scrub from '../src/scrub.js'
import {flaxMesh} from '../src/harakeke.js'
import {pineReach} from '../src/conifers.js'
import {placements} from '../src/placement.js'

test('The phone lake corridor keeps the road and both tile seams at the original positions',()=>{
  const id=Math.floor(6340/TILE)
  const full=makeTile(id,true),compact=makeTile(id,true,undefined,true)
  assert.deepEqual(compact.road.p,full.road.p)
  assert.ok(compact.ground.p.length<full.ground.p.length/2)
  const width=compact.ground.p.length/91
  // The mobile profile samples a subset of the original offsets, with
  // the same two edge rows and no horizontal gaps between neighbours.
  const fullWidth=full.ground.p.length/271
  for(let x=0;x<width/3;x++){
    const offset=compact.ground.uv[2*x]
    const match=full.ground.uv.findIndex((d,i)=>i%2===0&&d===offset)/2
    assert.ok(match>=0&&match<fullWidth/3)
    for(const end of [false,true]){
      const left=(end?compact.ground.p.length-width:0)+x*3
      const right=(end?full.ground.p.length-fullWidth:0)+match*3
      assert.deepEqual(compact.ground.p.slice(left,left+3),full.ground.p.slice(right,right+3))
    }
  }
  const bank=makeTile(44,true,undefined,true)
  const approach=makeTile(43,true,undefined,true)
  const seam=approach.ground.p.slice(-width)
  for(let i=2;i<width;i+=3)seam[i]+=TILE
  assert.deepEqual(seam,bank.ground.p.slice(0,width))
})

test('Flax stands have only occasional flowering stems and keep them in the distant mesh',()=>{
  const p=placements(makeTile(135,true))
  assert.ok(p.flowering?.length>0&&p.flowering.length<p.flax.length*.25)
  const {geometry,proxy}=flaxMesh(true)
  const stem=i=>geometry.attributes.maturity.getX(i)>1.11
  assert.ok(proxy.index.array.some(stem))
  assert.ok(!flaxMesh(false).geometry.index.array.some(stem))
  for(const k of ['flax','flowering'])for(let i=0;i<p[k].length;i+=20){
    assert.ok(p[k][i+5]<=1.24)
  }
})

test('Only shrubs with a matching 3D crown hand off their distant silhouette',()=>{
  const shoots=[5.8,0,-2,1.4,1.2,0]
  const cards=[8,0,-1,1,.8,6,.3,.7, 5.8,0,-2,1.8,1.5,6,.6,.8]
  const x=route(2).x
  shoots[0]+=x
  cards[0]+=x;cards[8]+=x
  clearance.trimScrub(0,shoots,cards)
  assert.equal(cards.length,16)
  assert.equal(cards[7],.7)
  assert.ok(cards[15]<0)
  assert.equal(-1-cards[15],.8)
  assert.ok(scrub.crownFade.end>120)
  assert.ok(scrub.crownFade.end<.99*TILE)
})

test('Curved scrub converges to exactly the proxy vertices, UVs and lighting before switching',()=>{
  const g=scrub.thicketMesh()
  const {position,uv,habit,chord,finish}=g.attributes
  assert.ok(chord&&finish)
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6)
  const far=i=>i-i%12+i%3+(i%12<6?0:9)
  const collapsed=[]
  for(let j=0;j<g.index.count;j+=3){
    const ids=Array.from(g.index.array.subarray(j,j+3),far)
    if(new Set(ids).size===3)collapsed.push(...ids)
  }
  assert.deepEqual(collapsed,g.userData.coarse)
  for(let i=0;i<position.count;i++){
    const k=far(i)
    for(let j=0;j<3;j++){
      near(position.getComponent(i,j)+chord.getComponent(i,j),position.getComponent(k,j))
      near(habit.getComponent(i,j)+finish.getComponent(i,j),habit.getComponent(k,j))
    }
    near(uv.getX(i),uv.getX(k))
    near(uv.getY(i)+chord.getW(i),uv.getY(k))
  }
})

test('Coastal shoulders leave sightlines through the bends and retain low shrubs',()=>{
  for(const id of [135,153]){
    const {base,shrubs,scrub}=makeTile(id,true)
    let small=0,solo=0,paired=0,edge=0,inner=0
    for(let i=0;i<shrubs.length;i+=8){
      const [x,,z,width,h,,,colour]=shrubs.subarray(i,i+8)
      const off=Math.abs(x-route(base-z).x)
      if(colour<0){
        assert.equal(x,scrub[paired*6])
        assert.equal(z,scrub[paired*6+2])
        paired++
      }else if(off<18)solo++
      if(off<18){
        assert.ok(h<2.05&&width<3.6,'oversize crown at '+(base-z)+': '+width+' x '+h)
        small++
      }
      if(off<32)assert.ok(h<4.6)
      if(off>310&&off<360)edge++
      if(off>190&&off<240)inner++
    }
    assert.equal(paired,scrub.length/6)
    assert.ok(small>70&&solo>0)
    assert.ok(edge<inner*.42,'a hard strip of '+edge+' crowns survives at the boundary')
  }
})

test('The timberline follows the terrain continuously, with exposed gaps and sheltered stands',()=>{
  const growth=clearance.timberline
  const samples=[]
  for(let s=21000;s<=27000;s+=7){
    const x=route(s).x+254
    const local=rise=>growth(x,s,254,rise,362)
    samples.push(local(94))
    assert.ok(local(38)>=local(94)&&local(94)>=local(170))
    assert.ok(Math.abs(local(94)-growth(x+.01,s+.01,254,94,362))<.005)
    assert.equal(growth(x,s,362,40,362),0)
  }
  assert.ok(Math.min(...samples)<.04&&Math.max(...samples)>.85)
  assert.ok(samples.filter(t=>t>.1&&t<.9).length>110)
})

test('A stream of small gravel does not drop a large boulder at the detail tile boundary',()=>{
  const rocks=new Float32Array(60)
  rocks[0]=.14
  rocks[20]=.41;rocks[22]=-.39
  rocks[45]=3.1
  assert.deepEqual(instances.bankBlocks(rocks,.5),rocks.slice(20))
})

test('The same sheltered stand tapers before both the old high-bank threshold and its outer limit',()=>{
  const at=offset=>clearance.timberline(12,24390,offset,237,363)
  assert.equal(at(30),1)
  assert.ok(at(80)>0&&at(80)<1)
  assert.ok(Math.abs(at(99.99)-at(100.01))<.002)
  assert.equal(at(247),0)
})

test('Pines complete their individual fades before an arriving or receding tile is dropped',()=>{
  assert.ok(pineReach.ahead>=1200&&pineReach.behind>=400)
  // Account for the nearest root in a tile, the drone's arm and the
  // outermost branches. The reverse view has a shorter streamed road.
  assert.ok(pineReach.ahead+TILE/2+85<1900)
  assert.ok(pineReach.behind+TILE/2+85<630)
})

test('The coastal bend has a broken skyline behind the shoulder planting',()=>{
  const s=24462,eye=route(s).h+1.15
  const crest=[]
  for(let off=74;off<263;off+=12){
    let angle=-1
    for(let d=350;d<610;d+=3)angle=Math.max(angle,(section(route(s+d),off).y-eye)/d)
    crest.push(angle)
  }
  // Several distinct spurs are visible on this part of the ridge.
  assert.ok(Math.max(...crest)-Math.min(...crest)>.028)
  for(let i=1;i<crest.length;i++)assert.ok(Math.abs(crest[i]-crest[i-1])<.025)
})

test('The drone sees separate ridges beyond the coastal treeline',()=>{
  const start=24390,eye=route(start).h+37
  // Use the actual outer ground columns. Fine noise between columns
  // would have no effect on the silhouette of the rendered mesh.
  const crest=[500,610,750,960].map(off=>{
    let slope=-1
    for(let s=24800;s<25120;s+=3){
      const h=section(route(s),off).y-eye
      slope=Math.max(slope,h/Math.hypot(off,s-start))
    }
    return slope
  })
  assert.ok(Math.max(...crest)-Math.min(...crest)>.021,crest.join(', '))
  assert.ok(Math.max(crest[1],crest[2])>Math.max(crest[0],crest[3])+.004,crest.join(', '))
})
