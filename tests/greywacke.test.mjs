import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {greywacke,shard} from '../src/greywacke.js'

test('The large blocks and small shards are watertight at every chipped corner',()=>{
  for(const [g,count] of [[shard(),1],...[0,1,2].map(i=>[greywacke(i),3])]){
    const order=g.index.array
    const edges=new Set(),adjacent=new Map()
    const ids=[]
    for(let j=0;j<g.attributes.position.count;j++){
      const p=new Vector3().fromBufferAttribute(g.attributes.position,j)
      ids.push(p.toArray().map(v=>Math.round(v*1e6)).join(':'))
    }
    for(let j=0;j<order.length;j+=3){
      for(let k=0;k<3;k++){
        const a=ids[order[j+k]],b=ids[order[j+(k+1)%3]]
        assert.notEqual(a,b)
        if(!adjacent.has(a))adjacent.set(a,new Set())
        assert.ok(!adjacent.get(a).has(b))
        adjacent.get(a).add(b)
        if(!edges.delete(b+'/'+a))edges.add(a+'/'+b)
      }
    }
    assert.equal(edges.size,0)
    const unseen=new Set(ids)
    let pieces=0
    while(unseen.size){
      const walk=[unseen.values().next().value]
      while(walk.length){
        const key=walk.pop()
        if(unseen.delete(key))walk.push(...adjacent.get(key))
      }
      pieces++
    }
    assert.equal(pieces,count)
  }
})

test('Long and short facets preserve their winding under the extremes of bedding',()=>{
  const v=new Vector3(),u=new Vector3(),n=new Vector3()
  const small=shard()
  for(const base of [small,...[0,1,2].map(greywacke)]){
    const widths=base===small?[1.07,2.9]:[1.14,2.36]
    const lengths=base===small?[.84,2.39]:[.843,1.704]
    for(const w of widths)for(const d of lengths){
      const g=base.clone().scale(w,1,d)
      const order=g.index.array
      const {position,normal}=g.attributes
      const corner=j=>new Vector3().fromBufferAttribute(position,order[j])
      for(let j=0;j<order.length;j+=3){
        const a=corner(j)
        const face=v.subVectors(corner(j+1),a).cross(u.subVectors(corner(j+2),a))
        assert.ok(face.length()>1e-6)
        for(let k=0;k<3;k++)assert.ok(face.dot(n.fromBufferAttribute(normal,order[j+k]))>0)
      }
    }
  }
})
