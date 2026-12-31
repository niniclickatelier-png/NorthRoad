import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {block,consolidate,piece} from '../src/automobile.js'

test('Indexed cabin and luggage blocks retain each corner, normal and UV on the six faces',()=>{
  const root=new T.Group(),paint=new T.MeshBasicMaterial()
  for(const [w,h,d,r] of [[.1,.005,.1,.003],[1,.5,.1,.006],[.01,.01,.01,.018],[.24,.43,.19,0]]){
    const flat=new RoundedBoxGeometry(w,h,d,2,r)
    const {geometry}=block(root,paint,0,0,0,w,h,d,r)
    assert.ok(geometry.getAttribute('position').count<flat.getAttribute('position').count*.25)
    const expanded=geometry.toNonIndexed()
    for(const [name,attr] of Object.entries(flat.attributes))assert.deepEqual(expanded.getAttribute(name).array,attr.array)
  }
})

test('Batching retains shared corners without transforming a shared mesh twice',()=>{
  const group=new T.Group(),steel=new T.MeshStandardMaterial()
  const source=new T.BoxGeometry(.8,.023,.052)
  const copy=source.attributes.position.array.slice()
  for(let j=0;j<2;j++)piece(group,source,steel,j,2,0)
  piece(group,source.toNonIndexed(),steel,0,3,1)
  consolidate(group)
  assert.equal(group.children.length,1)
  const merged=group.children[0].geometry
  assert.equal(merged.index.count,source.index.count*3)
  assert.equal(merged.attributes.position.count,2*source.attributes.position.count+source.index.count)
  assert.deepEqual(source.attributes.position.array,copy)
  const positions=merged.toNonIndexed().attributes.position
  const input=source.toNonIndexed().attributes.position
  for(let j=0;j<3;j++)for(let i=0;i<input.count;i++){
    const k=i+j*input.count
    assert.equal(positions.getX(k),Math.fround(input.getX(i)+(j===1?1:0)))
    assert.equal(positions.getY(k),Math.fround(input.getY(i)+(j===2?3:2)))
    assert.equal(positions.getZ(k),Math.fround(input.getZ(i)+(j===2?1:0)))
  }
})
