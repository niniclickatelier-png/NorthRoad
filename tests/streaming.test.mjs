import test from 'node:test'
import assert from 'node:assert/strict'
import {makeTile} from '../src/tiles.js'
import {levels} from '../src/relief.js'
import {normals} from '../src/normals.js'
import {placements} from '../src/placement.js'
import {TILE,route,LENGTH,forestCover} from '../src/route.js'
import {groundVariant} from '../src/materials.js'

test('Terrain index levels cover the full grid and preserve both stitched boundaries',()=>{
  for(const id of [1,15,40]){
    const g=makeTile(id,true).ground
    const {lod,index}=levels(g)
    const count=g.p.length/3
    const cols=(g.uv.findIndex((v,k)=>k%2===1&&v!==g.uv[1])-1)/2
    assert.equal(lod.length,4)
    assert.ok(lod[3].count<lod[0].count/3)
    for(const {start,count:n} of lod){
      const edges=[new Set(),new Set()]
      let area=0
      for(let i=start;i<start+n;i+=3){
        const a=index[i],b=index[i+1],c=index[i+2]
        if(a>=count||b>=count||c>=count)assert.fail('invalid index')
        const y=a=>Math.floor(a/cols)
        const twice=(b%cols-a%cols)*(y(c)-y(a))-(c%cols-a%cols)*(y(b)-y(a))
        if(twice<=0)assert.fail('backwards or degenerate triangle')
        area+=twice
        for(const v of [a,b,c]){
          if(v<cols)edges[0].add(v)
          if(v>=count-cols)edges[1].add(v)
        }
      }
      assert.equal(area,(cols-1)*(count/cols-1)*2)
      for(const edge of edges)assert.equal(edge.size,cols)
    }
  }
})

test('Worker placements are local and transferable after many laps',()=>{
  for(const id of [0,15,38,41,49,101,128,107929]){
    const tile=makeTile(id,true)
    const data=placements(tile)
    assert.ok(Object.keys(data).length>2)
    for(const [key,buffer] of Object.entries(data)){
      assert.ok(buffer instanceof Float32Array)
      assert.equal(buffer.length%20,0)
      for(let j=0;j<buffer.length;j+=20){
        const z=buffer[j+14]
        assert.ok(z<8&&z>-TILE-8,key+'/'+z)
        assert.equal(buffer[j+15],1)
        assert.ok(buffer[j+19]===1||buffer[j+19]===0)
      }
    }
    const n=normals(tile.road)
    for(let k=1;k<n.length;k+=3)assert.ok(n[k]>.78)
  }
})

import {footing} from '../src/footing.js'
import {blockStone} from '../src/scarp.js'
import {smallStone,simplifierReady} from '../src/outcrops.js'

test('Surface attachment follows both displaced triangles, including their shared diagonal',()=>{
  const q=footing({p:[0,0,0,4,5,0,-2,2,-180,5,20,-180],uv:[0,0,2,0,0,180,2,180]},5)
  assert.deepEqual(q(900,0),{x:0,y:0})
  assert.deepEqual(q(990,1),{x:1,y:3.5})
  assert.deepEqual(q(945,.5),{x:.5,y:1.75})
  assert.deepEqual(q(1035,1.5),{x:3,y:11.75})
  assert.deepEqual(q(1080,2),{x:5,y:20})
})

test('Distant boulders preserve the original attribute seams and size',async()=>{
  await simplifierReady
  for(let i=0;i<4;i++){
    const orig=blockStone(i)
    const small=smallStone(orig)
    assert.equal(small.boundingSphere,orig.boundingSphere)
    assert.equal(small.attributes.uv,orig.attributes.uv)
    assert.ok(small.index.count<orig.index.count*.15)
    for(const j of small.index.array)assert.ok(j<orig.attributes.position.count)
  }
})

test('Banks in the glacial valley use open scrub and debris on terrain, with no conifer belts',()=>{
  let big=0
  for(const id of [1,9,15,30,35,45]){
    const {debris,pine,conifers}=makeTile(id,true)
    assert.equal(conifers.length+pine.length,0)
    for(let i=0;i<debris.length;i+=10){
      const [shape,x,y,z,w,h,d,yaw,tilt,k]=debris.slice(i,i+10)
      const r=route(-z)
      assert.ok(Math.abs(x-r.x)-h*.93>4.93)
      if(shape>3)big++
    }
  }
  assert.ok(big>60)
})

import {basinData,lakes} from '../src/basin.js'
test('Inflow and lake occupy one connected sheet with progressively quieter water',()=>{
  for(let i=0;i<2;i++){
    const [, ,side,,level,sign]=lakes[i]
    assert.equal(lakes.filter(x=>x[4]===level).length,1)
    const {uv,index,p}=basinData(i,0)
    let quiet=0,delta=0,current=0
    for(let j=1;j<uv.length;j+=2){
      const mix=uv[j]*sign
      assert.ok(mix>=0&&mix<=1)
      if(mix===1)quiet++
      else if(!mix)current++
      else delta++
    }
    assert.ok(quiet>1000&&current>1000&&delta>1000)
    assert.ok(index.every(n=>n<p.length/3))
  }
})

import {lightRange} from '../src/relief.js'
import {pasture} from '../src/pasture.js'

test('Clipping a sun caster strip keeps every row intersecting the light',()=>{
  for(const rows of [90,148,270])for(const high of [-900,180,720]){
    const fine={rows,perRow:1560}
    for(let i=-2;i<=100;i++){
      const z=high-TILE*i/93
      const bounds={min:{z:z-i%5-.01},max:{z:z+6}}
      const {start,count}=lightRange(fine,high,bounds)
      assert.equal(start%fine.perRow,0)
      assert.equal(count%fine.perRow,0)
      if(count>0)assert.ok(start+count<=rows*fine.perRow)
      for(let j=0;j<rows;j++){
        if(high-j*TILE/rows<bounds.min.z||high-(j+1)*TILE/rows>bounds.max.z)continue
        assert.ok(j*fine.perRow>=start&&j*fine.perRow<start+count)
      }
    }
  }
})
test('Ground cover masks are bounded and continuous across a relief tile boundary',()=>{
  for(let id=0;id<=180;id++)for(const offset of [-113,-23,8,27,55]){
    const at=delta=>pasture(route(id*TILE+delta),offset)
    const a=at(-.00001),b=at(.00001)
    for(let i=0;i<a.length;i++){
      assert.ok(a[i]>=0&&a[i]<=1)
      assert.ok(Math.abs(a[i]-b[i])<.0001)
    }
  }
})

import {verge,section} from '../src/route.js'
test('Lake terrace turnouts stay level to the outside of the widened shingle',()=>{
  let points=0
  for(let s=3560;s<11000;s++){
    const r=route(s)
    const width=verge(r,1)
    if(r.shore<45||width<5.23)continue
    for(let x=4;x<width;x+=.25){
      assert.ok(Math.abs(section(r,x).y-r.h)<.102)
      points++
    }
  }
  assert.ok(points>1200)
})

test('Cliff debris leaves both travel lanes clear around tight curves',()=>{
  for(const id of [39,49,75,93,118,133,145,165,180+123,9*180+41]){
    const data=placements(makeTile(id,true))
    for(const [key,t] of Object.entries(data)){
      if(!key.startsWith('stone'))continue
      for(let i=0;i<t.length;i+=20){
        const s=id*TILE-t[i+14],x=t[i+12],y=t[i+13],h=t[i+5]
        const r=route(s),off=x-r.x
        if(h<.143||y>r.h+4||y+h<r.h-1.5||Math.abs(off)>25)continue
        for(const u of [-.51,.51])for(const v of [0,1])for(const w of [-.51,.51]){
          const station=s-u*t[i+2]-v*t[i+6]-w*t[i+10],road=route(station)
          const dx=Math.sign(off)*(x+u*t[i]+v*t[i+4]+w*t[i+8]-road.x)
          assert.ok(dx>=3.81,key+' near '+station+' inside road at '+dx)
        }
      }
    }
  }
})

test('Shallow rapids carry more foam and less speed than the deep runs',()=>{
  for(let x=0;x<lakes.length;x++){
    const {uv,depth,current}=basinData(x,1)
    assert.equal(current.length,4*depth.length)
    assert.ok(current.every(Number.isFinite))
    const count=[0,0],speed=[0,0],bubbles=[0,0]
    for(let i=0;i<depth.length;i++){
      if(Math.abs(uv[i*2+1])>.32||depth[i]<0)continue
      const j=Number(depth[i]>1.27)
      count[j]++;speed[j]+=current[4*i];bubbles[j]+=current[4*i+2]
    }
    assert.ok(count.every(n=>n>2000))
    assert.ok(speed[1]/count[1]>1.21*speed[0]/count[0])
    assert.ok(bubbles[0]/count[0]>2*bubbles[1]/count[1])
  }
})

import {originAt,surveyOrigin,TAU,UV_SPAN,phaseRate} from '../src/route.js'
import {fir} from '../src/conifers.js'
test('A distance rebase preserves the weathering, brush and ripple phases on later laps',()=>{
  const scales=[.307,.017,.052,.259,.759,.131,.247,.036,.122,12/UV_SPAN,87/UV_SPAN,.347,.016,.139,.021,.091,.331]
  for(const station of [0,4500,13500,22500,31500,193500,34591500]){
    const before=originAt(station-.001),after=originAt(station+.001)
    const z=q=>q-station-surveyOrigin(q)
    assert.ok(Math.abs(z(before))<=5400&&Math.abs(z(after))<=5400)
    const delta=z(after)-z(before)
    for(const f of scales)assert.ok(Math.abs(f*delta-Math.round(f*delta))<1e-8)
    for(const k of [.182*1.37,.182*.25,.26*.186,.186*1.19,.069,.54,.17,.45,3.3,1.5]){
      const x=phaseRate(k)*delta/TAU
      assert.ok(Math.abs(x-Math.round(x))<1e-8)
    }
  }
})
test('Distant boughs keep the original UVs and exactly the same branch tips',()=>{
  for(let i=0;i<4;i++){
    const {geometry,proxy}=fir(i)
    const pins=geometry.attributes.canopy
    const kept=new Set(proxy.index.array)
    for(let j=0;j<pins.count;j++)if(pins.getY(j)===1&&pins.getZ(j)!==0)assert.ok(kept.has(j))
    assert.equal(geometry.attributes.uv,proxy.attributes.uv)
    assert.equal(geometry.boundingSphere,proxy.boundingSphere)
    assert.ok(proxy.index.count<.38*geometry.index.count)
  }
})

test('Valley materials reach the entire outwash and both sides of the lap seam',()=>{
  const lap=LENGTH/TILE
  for(let k=-3;k<5;k++){
    for(let i=0;i<lap;i++){
      const id=k*lap+i
      const first=i*TILE,last=first+TILE
      const woods=forestCover(first)>0||forestCover(last)>0
      const glacial=first<=11400||last>=31938
      assert.equal(groundVariant({id,snowy:true,openCountry:false}),'ground')
      if(woods)assert.equal(glacial,false,'a forest tile reaches the outwash at '+id)
      const variant=groundVariant({id,snowy:false,openCountry:!woods})
      assert.equal(variant,woods?'wood':glacial?'open':'coast','tile '+id)
    }
  }
})

test('An open-country tile never omits snow or forest at a transition',()=>{
  for(const id of [31,56,57,88,89,90,126,127,237]){
    const {ground,openCountry,snowy}=makeTile(id,true)
    let clear=true,ice=false
    for(let j=0;j<ground.state.length;j+=4){
      if(ground.state[j+1]||ground.state[j+2])clear=false
      if(ground.state[j+2])ice=true
    }
    assert.equal(snowy,ice,'snowline tile '+id)
    assert.equal(openCountry,clear,'tile '+id)
    assert.equal(openCountry,[31,56,127].includes(id))
  }
})
