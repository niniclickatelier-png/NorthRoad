import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three/webgpu'
import {dashTop} from '../src/dash-top.js'
import {cabinLight} from '../src/cabin-light.js'
import {consolidate} from '../src/automobile.js'

const dash=new T.Group(),light=cabinLight(dash,new T.CubeTexture())
dashTop(dash,{hide:new T.Texture()},new T.MeshStandardMaterial(),light)
consolidate(dash)
dash.updateMatrixWorld()
function height(x,z){
  const ray=new T.Raycaster(new T.Vector3(x,1,z),new T.Vector3(0,-1,0))
  return ray.intersectObject(dash)[0]?.point.y
}

test('The speaker is recessed, with open perforations and a continuous leather border',()=>{
  let holes=0
  for(let i=-9;i<=9;i++)for(let j=-8;j<=8;j++){
    const dx=i*.0104,dy=j*.0085
    if((dx/.102)**2+(dy/.069)**2>1)continue
    const x=.099+dx,z=-.529+dy
    assert.ok(Math.abs(height(x,z)-.905)<1e-6)
    assert.ok(Math.abs(height(x+.004,z)-.9124)<1e-6)
    holes++
  }
  assert.ok(holes>210)
  for(const sign of [-1,1]){
    assert.ok(Math.abs(height(.099+sign*.142,-.529)-.914)<1e-6)
    assert.ok(Math.abs(height(.099,-.529+sign*.101)-.914)<1e-6)
  }
})

test('The two demisters sit between the top of the padded dash and the vent floor',()=>{
  for(const x of [-.409,.409]){
    const fin=height(x,-.553)
    assert.ok(fin>.909&&fin<.914)
    assert.ok(Math.abs(height(x,-.547)-.902)<1e-6)
    assert.ok(Math.abs(height(x,-.58)-.914)<1e-6)
  }
})
