import test from 'node:test'
import assert from 'node:assert/strict'
import {peugeot207} from '../src/peugeot207.js'

test('NorthRoad loads a five-door Peugeot 207-inspired body instead of the legacy Targa',()=>{
  const car=peugeot207()
  assert.equal(car.userData.northroadPeugeot,true)
  assert.match(car.name,/Peugeot 207/)
  for(const name of ['shell_body','shell_front_bonnet','shell_roof','shell_front_grille','shell_tail_lamp_bezel_1']){
    assert.ok(car.getObjectByName(name),name+' exists')
  }
  assert.ok(car.getObjectByName('panel')?.isGroup,'fixed roof anchor exists')
  assert.ok(car.getObjectByName('mirrorGlass')?.isGroup,'mirror glass anchor exists')
  assert.ok(car.getObjectByName('steering')?.isGroup,'steering anchor exists')
  for(const corner of ['LF','RF','LB','RB']){
    const wheel=car.getObjectByName('wheel'+corner)
    const upright=car.getObjectByName('upright'+corner)
    assert.ok(wheel?.isGroup,'wheel '+corner+' exists')
    assert.ok(wheel.getObjectByName('tyre_'+corner),'tyre '+corner+' exists')
    assert.ok(upright?.isGroup,'upright '+corner+' exists')
  }
  const materialNames=new Set()
  let meshes=0
  car.traverse(object=>{
    if(!object.isMesh)return
    meshes++
    materialNames.add(object.material.name)
    assert.ok(object.geometry.getAttribute('position').count>0)
  })
  assert.ok(meshes>60,'the procedural body contains visible panel and wheel geometry')
  for(const name of ['ivory','black','top','windows','chrome','mirror','grille','grilleSilver',
    'tyre','sidewall','rim','disc','steel','enamel','ruby','amber','prism','reflector','headlamp']){
    assert.ok(materialNames.has(name),'material '+name+' is used')
  }
})
