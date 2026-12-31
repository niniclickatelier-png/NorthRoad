import {test} from 'node:test'
import assert from 'node:assert/strict'
import {route,TILE,LENGTH,graniteCut,graniteFoot,forestCover} from '../src/route.js'
import {makeTile} from '../src/tiles.js'
import {placements} from '../src/placement.js'
import {thicketMesh} from '../src/scrub.js'
import {windfall,fir} from '../src/conifers.js'
import {woodland} from '../src/forest.js'
import {pinePose} from '../src/pine-pose.js'
import {pineModel} from '../src/pine.js'
import {blockStone} from '../src/scarp.js'
import {greywacke} from '../src/greywacke.js'

test('A crowded site keeps one mature trunk and its contact mark across re-streaming',()=>{
  function resolve(base){
    const marks=[],{plant,resolve}=woodland(96,base,marks)
    const s=17313.28,x=route(s).x+11
    plant(x,8,s,11,12,.943,.174,2,.91)
    plant(x+.03,8,s+.07,11,26,.562,.89,3.4,.97)
    const cards=[x+.71,8,base-s,6,9,4,.33,.65]
    const result=resolve(cards)
    assert.deepEqual(cards,[])
    assert.equal(result.length,6)
    assert.equal(result[3],26)
    assert.deepEqual(marks.slice(2),[3.4,.97])
    result[2]-=base
    return result
  }
  assert.deepEqual(resolve(0),resolve(96*TILE))
})

test('Crowns leave the lane clear and stems across a tile edge share one spacing rule',()=>{
  const models=Array.from({length:4},(_,i)=>fir(i).geometry.attributes.position)
  const trunks=[]
  let nearby=0
  for(const id of [97,98,100,101,107,108,109,110,111,112,113,114]){
    const {pine,base}=makeTile(id,true)
    for(let i=0;i<pine.length;i+=6){
      const [x,y,z,h,k,variant]=pine.slice(i,i+6)
      const s=base-z,offset=x-route(s).x
      for(const q of trunks){
        if(Math.abs(s-q.s)>6)continue
        assert.ok(Math.hypot(x-q.x,s-q.s)>=1.25+.098*Math.min(h,q.h))
      }
      trunks.push({x,s,h})
      if(Math.abs(offset)>17)continue
      nearby++
      const type=Math.floor(variant*4),p=models[type]
      const [w,,d,yaw,tilt]=pinePose(x,y,s,h,k,type)
      assert.ok(w>.35*h&&d>.35*h,'narrow crown at '+s)
      for(let j=0;j<p.count;j++){
        const u=p.getX(j)*w,v=p.getY(j)*h,t=p.getZ(j)*d
        const Y=y+Math.cos(tilt)*v-Math.sin(tilt)*t
        if(Y>y+9)continue
        const dz=Math.sin(tilt)*v+Math.cos(tilt)*t
        const S=s+Math.sin(yaw)*u-Math.cos(yaw)*dz
        const X=x+Math.cos(yaw)*u+Math.sin(yaw)*dz
        const r=route(S)
        if(Y-r.h<4.5&&Y-r.h>-.5)assert.ok(Math.abs(X-r.x)>4.21,'branch at '+S)
      }
    }
  }
  assert.ok(nearby>100)
})

test('Young trees and tall pines share one root, species and shadow on a change of representation',()=>{
  const id=108,start=id*TILE,s=start+11
  for(const [kind,habit] of [[4,0],[5,1],[7,3]]){
    const marks=[],{plant,resolve}=woodland(id,start,marks)
    const x=route(s).x+25
    plant(x,0,s+40,25,8,.68,.67,.75,.84)
    const tall=[x,8,start-s,8,17,kind,.37,.5],low=[route(s+20).x+25,9,start-s-20,4,6,kind,.72,.7]
    const cards=[...tall,...tall,...low],pine=resolve(cards)
    assert.deepEqual(cards,low)
    assert.deepEqual(pine.slice(6,11),[x,8+.036*17,start-s,17,.37])
    assert.equal(Math.floor(pine[11]*4),habit)
    assert.equal(marks.length,12)
  }
})

test('The granite cut stays above the verge and its slabs clear the lanes on later laps',()=>{
  const shapes=[4,5,6,7,15,16,17].map(i=>[i,(i<15?blockStone(i-4):greywacke(i-15)).attributes.position])
  for(let lap=0;lap<3;lap++){
    let slabs=0
    for(const n of [109,110]){
      const id=n+lap*LENGTH/TILE,tile=makeTile(id,true)
      const {ground:{uv,p,state},base}=tile
      const centre=base+.5*TILE
      assert.equal(route(centre).wood,forestCover(centre-lap*LENGTH))
      for(let i=1;i<p.length/3;i++){
        const a=uv[i*2],s=base-p[i*3+2]
        if(a<6.5||a>17.5||graniteCut(route(s).d)<.3)continue
        assert.ok(p[i*3]>p[i*3-3])
        assert.ok(Math.abs(p[i*3+1]-p[i*3-2])<.91)
        if(a>graniteFoot(s)+1&&a<11.8&&graniteCut(route(s).d)>.84)assert.ok(state[i*4]>.6)
      }
      const tables=placements(tile)
      for(const [i,points] of shapes){
        const m=tables['stone'+i]||[]
        for(let k=0;k<m.length;k+=20){
          const s=base-m[k+14],off=m[k+12]-route(s).x
          if(Math.abs(off)>15||m[k+5]<1.4)continue
          if(off>0)slabs++
          for(let j=0;j<points.count;j++){
            const u=points.getX(j),v=points.getY(j),w=points.getZ(j)
            const x=m[k+12]+m[k]*u+m[k+4]*v+m[k+8]*w
            const station=s-(m[k+2]*u+m[k+6]*v+m[k+10]*w)
            assert.ok(Math.abs(x-route(station).x)>4.19)
          }
        }
      }
    }
    assert.ok(slabs>90)
  }
})

test('Every pine reaches the same triangles, UVs and lighting when the coarser index takes over',()=>{
  for(let i=0;i<4;i++){
    const {pos,index,far,tex,chord,shade,finish,target}=pineModel(i)
    const geo=fir(i).geometry
    const {normal,tipNormal}=geo.attributes
    const triangles=[]
    for(let p=0;p<index.length;p+=3){
      const a=target[index[p]],b=target[index[p+1]],c=target[index[p+2]]
      if(a!==b&&b!==c&&c!==a)triangles.push(a,b,c)
    }
    assert.deepEqual(triangles,far)
    for(let k=0;k<shade.length/3;k++){
      const end=target[k],axis=shade[k*3+2]>0?1:0
      for(let j=0;j<3;j++){
        assert.ok(Math.abs(pos[3*k+j]+chord[4*k+j]-pos[3*end+j])<1e-7)
        const n=normal.getComponent(k,j)+tipNormal.getComponent(k,j)*2
        assert.ok(Math.abs(n-normal.getComponent(end,j))<.0001)
      }
      for(let j=0;j<2;j++){
        assert.ok(Math.abs(shade[3*k+j]+finish[2*k+j]-shade[3*end+j])<1e-7)
        assert.ok(Math.abs(tex[2*k+j]+(j===axis?chord[4*k+3]:0)-tex[2*end+j])<1e-7)
      }
    }
  }
})

test('Coarse shrubs reuse the same tips and UVs as the forks on the road verge',()=>{
  const g=thicketMesh(),a=g.getAttribute('uv')
  const small=g.userData.coarse
  assert.equal(small.length*3,g.index.count)
  assert.ok(small.every(i=>i>=0&&i<a.count))
  const tips=new Set(small)
  for(let i=0;i<a.count;i++){
    assert.ok(a.getX(i)>0&&a.getX(i)<1&&a.getY(i)>0&&a.getY(i)<1)
    if(i%12>=9)assert.ok(tips.has(i))
  }
})
test('Fallen trunks stay clear of the travel lanes even on the coast descent',()=>{
  const geo=windfall(),pos=geo.attributes.position
  assert.ok(geo.index.array.every(n=>n<pos.count))
  let count=0
  for(const id of [90,92,96,98,101,111,114,115,117,119,120,181+117]){
    const m=placements(makeTile(id,true)).windfall
    if(!m)continue
    for(let k=0;k<m.length;k+=20){
      count++
      for(let i=0;i<pos.count;i++){
        const u=pos.getX(i),v=pos.getY(i),w=pos.getZ(i)
        const x=m[k+12]+m[k]*u+m[k+4]*v+m[k+8]*w
        const s=id*TILE-(m[k+14]+m[k+2]*u+m[k+6]*v+m[k+10]*w)
        assert.ok(Math.abs(x-route(s).x)>5.24)
      }
    }
  }
  assert.ok(count>14)
})
