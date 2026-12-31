import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ledges} from '../src/ledges.js'
import {TILE,LENGTH,route,snowCover,waterfallMist} from '../src/route.js'
import {footing} from '../src/footing.js'
import {makeTile} from '../src/tiles.js'
import {spur} from '../src/spur.js'
import {stack} from '../src/limestone-stack.js'
import {blockStone} from '../src/scarp.js'
import {smallStone,simplifierReady} from '../src/outcrops.js'
import {Vector3} from 'three/webgpu'

test('Single-sided boulders, stacks and spurs stay closed and point outwards at both distances',async()=>{
  await simplifierReady
  function volume(geo){
    const {position}=geo.attributes,indices=geo.index.array
    const a=new Vector3(),b=new Vector3(),c=new Vector3(),e=new Vector3()
    const pairs=new Map()
    let volume=0
    for(let i=0;i<indices.length;i+=3){
      a.fromBufferAttribute(position,indices[i])
      b.fromBufferAttribute(position,indices[i+1])
      c.fromBufferAttribute(position,indices[i+2])
      volume+=a.dot(e.crossVectors(b,c))/6
      const corners=[a,b,c].map(p=>p.toArray().join(','))
      for(let k=0;k<3;k++){
        const x=corners[k],y=corners[(k+1)%3]
        const name=x<y?x+'/'+y:y+'/'+x
        pairs.set(name,(pairs.get(name)||0)+(x<y?1:-1))
      }
      assert.ok(e.crossVectors(b.sub(a),c.sub(a)).length()>1e-7)
    }
    // Simplification can pinch two edges together. Across the seam
    // every forward edge still needs a matching reverse edge.
    assert.ok([...pairs.values()].every(x=>x===0))
    assert.ok(volume>0)
    return volume
  }
  for(const [shape,count,triangles] of [[blockStone,4,76],[stack,3,168],[spur,3,396]]){
    for(let i=0;i<count;i++){
      const original=shape(i),proxy=smallStone(original,triangles)
      const mass=volume(original),distant=volume(proxy)
      if(shape===spur){
        assert.ok(proxy.index.count<original.index.count*.15)
        assert.ok(mass>.25&&mass<.75)
        assert.ok(Math.abs(distant/mass-1)<.065)
      }
    }
  }
})

test('Each alpine ledge belongs to one tile and remains rooted in the terrain after streaming',()=>{
  function collect(id){
    const tile=makeTile(id,true)
    const seat=footing(tile.ground,id)
    const sample=[]
    let root
    ledges(tile,(s,off)=>root=seat(s,off),(key,x,y,z,w,h,d,angle,tilt)=>{
      assert.ok(z<=0&&z> -TILE)
      assert.equal(x,root.x)
      assert.ok(y<root.y&&y+h*Math.cos(tilt)>root.y)
      const offset=x-route(tile.base-z).x
      const extent=.5*(Math.abs(w*Math.cos(angle))+Math.abs(d*Math.sin(angle)))+h*Math.abs(Math.sin(tilt))
      assert.ok(Math.abs(offset)-extent>6)
      sample.push([key,Math.round(z*1e5),w,h,d])
    })
    return sample
  }
  for(const id of [79,80]){
    const line=collect(id)
    assert.ok(line.length>12)
    assert.deepEqual(collect(id+LENGTH/TILE),line)
    assert.equal(new Set(line.map(piece=>piece[1])).size,line.length)
  }
})

test('Snow and spray depend on the rock station through origin shifts and later laps',()=>{
  for(const s of [6955,10383,10840,11540,13019,14732,18350,32410]){
    for(const lap of [-1,0,1,8]){
      const position=lap*LENGTH+s
      const expected=route(position)
      for(const delta of [-540,0,863]){
        const origin=1800*Math.floor((position+delta)/1800)
        const z=origin-position
        const phase=(origin%LENGTH-z)/LENGTH
        const d=(phase-Math.floor(phase))*LENGTH
        assert.ok(Math.abs(snowCover(d)-expected.snow)<1e-8)
        assert.ok(Math.abs(waterfallMist(d)-expected.falls)<1e-8)
      }
    }
  }
})
