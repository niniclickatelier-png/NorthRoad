import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {clipTriangles,rear,wing,sightlines} from '../src/rearview.js'
import {quads} from '../src/quads.js'
import {bonnet} from '../src/director.js'

function facets(indices){
  const triangles=[]
  for(let i=0;i<indices.length;i+=3)triangles.push(indices[i]+','+indices[i+1]+','+indices[i+2])
  return triangles.sort()
}

test('A camera aperture can lie inside a triangle with all corners outside',()=>{
  const pos=new T.Float32BufferAttribute([-2,-2,0, 2,-2,0, 0,5,0, 2,-1,1, 2,-1,0],3)
  const lens=new T.Frustum().setFromProjectionMatrix(new T.Matrix4())
  assert.ok(![0,1,2].some(i=>lens.containsPoint(new T.Vector3().fromBufferAttribute(pos,i))))
  assert.deepEqual(clipTriangles([0,1,2, 1,3,4],pos,lens.planes),[0,1,2])
})

test('Both mirrors retain every potentially visible triangle at maximum body roll',()=>{
  const body=new T.Group(),model=new T.Group()
  const geo=new T.SphereGeometry(1.35,200,132)
  const mesh=new T.Mesh(geo)
  mesh.name='shell_ivory'
  mesh.position.set(0,.76,.11)
  body.add(model); model.add(mesh)
  const original=geo.index.array
  const select=sightlines(model)
  for(const [index,q] of [rear,wing].entries()){
    select.mirror(index)
    const {start,count}=geo.drawRange
    assert.ok(count<.18*original.length&&count>0)
    const numbers=geo.index.array.subarray(start,start+count)
    const kept=new Set()
    for(let i=0;i<count;i+=3)kept.add(numbers[i]*65536+numbers[i+1])
    for(const roll of [-.036,.036]){
      body.rotation.set(.095,.635,roll,'YXZ')
      body.updateMatrixWorld()
      const camera=new T.PerspectiveCamera(q.fov,q.w/q.h,q.near,41000)
      camera.position.fromArray(q.eye).applyMatrix4(body.matrixWorld)
      camera.lookAt(new T.Vector3(...q.aim).applyMatrix4(body.matrixWorld))
      camera.updateMatrixWorld()
      const local=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld)
      const lens=new T.Frustum().setFromProjectionMatrix(local)
      const visible=clipTriangles(original,geo.attributes.position,lens.planes)
      for(let i=0;i<visible.length;i+=3)assert.ok(kept.has(visible[i]*65536+visible[i+1]))
    }
    body.rotation.set(0,0,0)
  }
  select.restore()
  assert.deepEqual(geo.drawRange,{start:0,count:original.length})
  assert.deepEqual(facets(geo.index.array.subarray(0,geo.drawRange.count)),facets(original))
})

test('Driver and bonnet crops preserve the whole aperture, including steering and lens jitter',()=>{
  const body=new T.Group(),model=new T.Group()
  const bags=new T.Mesh(new T.BoxGeometry(.9,.33,.76))
  bags.position.set(0,1.51,.29)
  const shape=new T.BoxGeometry(1.64,1.27,4,12,17,36)
  const mesh=new T.Mesh(shape)
  mesh.name='shell_steel'
  mesh.position.y=.72
  model.add(mesh)
  body.add(model,bags)
  const original=shape.index.array
  const snapshot=original.slice()
  const glazing=mesh.clone()
  glazing.name='shell_windows'
  glazing.geometry=shape.clone()
  glazing.material=new T.MeshBasicMaterial({transparent:true})
  model.add(glazing)
  const shell=sightlines(model,bags)
  const full=shape.index.array.subarray(0,shape.userData.fullCount)
  assert.deepEqual(original,snapshot)
  assert.deepEqual(facets(full),facets(snapshot))
  assert.deepEqual(glazing.geometry.index.array.subarray(0,snapshot.length),snapshot)
  const cam=new T.PerspectiveCamera(58.5,16/9,.026,41000)
  cam.coordinateSystem=T.WebGPUCoordinateSystem
  for(const shot of [{cockpit:true},bonnet])for(const turn of [-.29,0,.29]){
    body.rotation.set(.11,turn,.029,'YXZ')
    body.position.set(17,9,-1634)
    body.updateMatrixWorld()
    cam.near=shot.forward?.059:.026
    cam.fov=shot.forward?54:58.5
    cam.position.set(shot.side??-.322,shot.height??1.126,shot.back??.257)
      .applyMatrix4(body.matrixWorld)
    cam.rotation.copy(body.rotation)
    cam.rotation.x+=shot.tilt??-.143
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    assert.ok(shell.primary(cam,shot))
    assert.equal(bags.visible,false)
    const {start,count}=shape.drawRange
    assert.equal(start,0)
    assert.deepEqual(glazing.geometry.drawRange,{start:0,count:full.length})
    assert.ok(count<full.length*.66)
    const clipped=shape.index.array.subarray(start,start+count)
    for(const j of [-.5,.5]){
      cam.setViewOffset(960,540,j,-j,960,540)
      const clip=cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse).multiply(mesh.matrixWorld)
      const {planes}=new T.Frustum().setFromProjectionMatrix(clip,cam.coordinateSystem)
      const inside=index=>clipTriangles(index,shape.attributes.position,planes)
      assert.deepEqual(inside(clipped),inside(full))
      cam.clearViewOffset()
    }
    shell.restore()
    assert.equal(bags.visible,true)
    assert.equal(shape.drawRange.start,0)
    assert.equal(shape.drawRange.count,full.length)
  }
  // Extreme fields of view and off-axis custom poses always use the
  // complete shell and leave already-hidden parts alone.
  cam.fov=105
  cam.updateProjectionMatrix()
  assert.equal(shell.primary(cam,bonnet),false)
  cam.fov=54
  cam.updateProjectionMatrix()
  cam.position.z+=8
  cam.updateMatrixWorld()
  assert.equal(shell.primary(cam,bonnet),false)
  mesh.visible=false
  shell.mirror(0)
  shell.mirror(1)
  shell.restore()
  assert.equal(mesh.visible,false)
  assert.deepEqual(shape.drawRange,{start:0,count:full.length})
})

test('GPU grid blocks tile irregular and joined ribbons without holes or overlap',()=>{
  for(const [n,rows,start] of [[227,270,0],[386,168,0],[263,197,139887],[40,495,2554],[3,1,31]]){
    const p=new Float32Array((start+n*(rows+1))*3)
    for(let i=start;i<p.length/3;i++){
      p[i*3]=-146.2+10.522*((i-start)%n)
      p[i*3+1]=35*Math.cos(i*7.6)
      p[i*3+2]=-28750+.17*Math.floor((i-start)/n)
    }
    const cells=new Float32Array(quads(p,start,n,rows,1.45))
    const hit=new Uint8Array(n*rows)
    for(let j=0;j<cells.length;j+=8){
      const packed=cells[j+7],nX=(packed&7)+1,nY=(packed>>3&15)+1
      assert.equal(packed>>7,n)
      const base=cells[j+3]
      for(let a=0;a<=nX;a++)for(let b=0;b<=nY;b++){
        const id=base+a+b*n
        for(let k=0;k<3;k++)assert.ok(Math.abs(p[id*3+k]-cells[j+k])+(k===1?1.45:0)<=cells[j+k+4])
        if(a<nX&&b<nY)hit[id-start]++
      }
    }
    for(let i=0;i<hit.length;i++)assert.equal(hit[i],Number((i+1)%n!==0))
  }
})
