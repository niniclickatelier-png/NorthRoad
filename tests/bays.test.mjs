import test from 'node:test'
import assert from 'node:assert/strict'
import {mount,stations,bay,lining} from '../src/bays.js'
import {portals} from '../src/portals.js'
import {boreRoof} from '../src/bore-roof.js'
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'
import {LENGTH,route,tunnels,originAt} from '../src/route.js'

test('The lamp meshes, light on the car and pools on the road align through origin shifts and repeat laps',()=>{
  for(const [from,to] of tunnels){
    for(const lap of [-1,0,1,4]){
      const shift=LENGTH*lap
      for(const at of stations(from+shift,to+shift)){
        assert.ok(at>=from+shift&&at<to+shift)
        const origin=originAt(at)
        const r=route(at),f=bay(r,origin)
        assert.equal(f.weight,1)
        assert.equal(f.z,origin-at)
        assert.equal((-f.z-mount.first)%mount.spacing+0,0)
        assert.equal(f.x,r.x)
        assert.equal(f.y,r.h+mount.y)
      }
    }
  }
})

test('The direct light is extinguished when the active pair of lamps changes',()=>{
  for(const [from,to] of tunnels){
    for(const at of stations(from,to)){
      const midpoint=at+mount.spacing*.5
      for(const s of [midpoint-.01,midpoint,midpoint+.01]){
        const lamp=bay(route(s),originAt(s))
        if(lamp)assert.ok(lamp.weight<.0001)
      }
    }
    for(const s of [from-12,to+12])assert.equal(bay(route(s),originAt(s)),undefined)
  }
})

test('Both arches and every fixture leave the road and chase camera clear',()=>{
  const scene=new T.Scene()
  const t=new T.Texture(),v=uniform(new T.Vector4())
  const {update,install}=portals(scene,{shale:t,asphalt:t,clouds:t},
    {lamps:uniform(1),axle:v.xyz,axes:v.xy,grade:v.xy,fixture:v,lining:v},
    {ground:new T.MeshBasicNodeMaterial()})
  const matrix=new T.Matrix4(),triangle=new T.Triangle()
  assert.equal(scene.children.length,0)
  for(const [i,[from,to]] of tunnels.entries()){
    install({bore:i,roof:boreRoof(from,to)})
    update(from,0)
    const group=scene.children[i]
    assert.ok(group.visible)
    assert.equal(lining(from),lining(to))
    const corridor=new T.Box3(new T.Vector3(-3.61,-.19,-to-12),new T.Vector3(3.61,3.52,-from+12))
    let checked=0
    for(const mesh of group.children){
      if(mesh.material.transparent)continue
      const g=mesh.geometry,attr=g.attributes.position
      const pts=Array.from({length:attr.count},()=>new T.Vector3())
      for(let instance=0;instance<(mesh.isInstancedMesh?mesh.count:1);instance++){
        if(mesh.isInstancedMesh)mesh.getMatrixAt(instance,matrix)
        else matrix.identity()
        for(const [k,p] of pts.entries()){
          p.fromBufferAttribute(attr,k).applyMatrix4(matrix)
          const road=route(-p.z)
          p.x-=road.x
          p.y-=road.h
        }
        const idx=g.index.array
        for(let k=0;k<idx.length;k+=3){
          triangle.set(pts[idx[k]],pts[idx[k+1]],pts[idx[k+2]])
          if(corridor.intersectsTriangle(triangle)){
            assert.fail('Obstruction at '+(-triangle.a.z).toFixed(1)+' m in '+lining(from).name)
          }
          checked++
        }
      }
    }
    assert.ok(checked>10000)
  }
})
