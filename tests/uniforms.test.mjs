// Exercise the actual pinned Three upload path. A host buffer stands
// in for the WebGPU destination so we can verify every untouched lane.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import NodeUniformsGroup from 'three/src/renderers/common/nodes/NodeUniformsGroup.js'
import {NumberNodeUniform} from 'three/src/renderers/common/nodes/NodeUniform.js'
import Buffer from 'three/src/renderers/common/Buffer.js'
import WebGPUBindingUtils from 'three/src/renderers/webgpu/utils/WebGPUBindingUtils.js'
import {compactUniformWrites} from '../src/gpu.js'

function harness(group){
  const target=new Float32Array(group.buffer)
  const calls=[]
  const queue={writeBuffer(buffer,offset,data,from=0,n=data.length-from){
    assert.equal(buffer,target)
    calls.push([offset,n])
    target.set(data.subarray(from,from+n),offset/4)
  }}
  const backend={device:{queue},get:binding=>({buffer:target}),updateBinding(b){this.io.updateBinding(b)}}
  backend.io=new WebGPUBindingUtils(backend)
  compactUniformWrites(backend)
  function upload(){
    calls.length=0
    backend.updateBinding(group)
    if(group.updateRanges.length)group.clearUpdateRanges()
    return calls
  }
  return {target,upload}
}
function fields(n){
  const block=new NodeUniformsGroup('exposure',{})
  for(let i=0;i<n;i++)block.addUniform(new NumberNodeUniform({name:'term'+i,type:'float',value:i+1}))
  void block.buffer
  block.update()
  block.clearUpdateRanges()
  return block
}

test('Small node blocks upload split lighting changes together and track the next edit',()=>{
  const group=fields(12),{target,upload}=harness(group)
  for(let i=1;i<=16;i++){
    group.uniforms[1].nodeUniform.value=i*17
    group.uniforms[8].nodeUniform.value=i*119
    assert.equal(group.update(),true)
    assert.deepEqual(upload(),[[0,12]])
    assert.deepEqual(target,group.buffer)
    assert.equal(group.update(),false)
  }
  group.uniforms[1].nodeUniform.value=-38
  assert.equal(group.update(),true)
  assert.deepEqual(upload(),[[4,1]])
  assert.deepEqual(target,group.buffer)
})

test('Large groups and ordinary buffers keep their partial uploads',()=>{
  const group=fields(1025),large=harness(group)
  group.uniforms[1].nodeUniform.value=-2
  group.uniforms[1000].nodeUniform.value=-3
  assert.equal(group.update(),true)
  assert.deepEqual(large.upload(),[[4,1],[4000,1]])
  assert.deepEqual(large.target,group.buffer)
  const storage=new Buffer('extra',new Float32Array(16)),h=harness(storage)
  storage.buffer.fill(-4)
  storage.addUpdateRange(1,1)
  storage.addUpdateRange(3,1)
  assert.deepEqual(h.upload(),[[4,1],[12,1]])
  assert.equal(h.target[2],0)
})
