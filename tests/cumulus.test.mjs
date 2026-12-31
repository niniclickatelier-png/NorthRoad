import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three/webgpu'
import {cumulus} from '../src/cumulus.js'

// Record the GPU dispatches without allocating a weather volume.
function chart(t){
  for(const key of ['GPUBufferUsage','GPUTextureUsage']){
    if(globalThis[key])continue
    globalThis[key]={}
    t.after(()=>{delete globalThis[key]})
  }
  const draws=[]
  let row
  const view={createView(){}}
  const device={
    createTexture:()=>view,createBindGroup(){},createShaderModule(){},createBuffer(){},createSampler(){},
    createComputePipeline:()=>({getBindGroupLayout(){}}),
    createCommandEncoder:()=>({finish(){},beginComputePass:()=>({
      setPipeline(){},setBindGroup(){},end(){},
      dispatchWorkgroups(x,y){if(row)draws.push([...row,x*8,y*8])}
    })}),
    queue:{submit(){},writeBuffer(buffer,offset,source){row=new Uint32Array(source.buffer,32,4).slice()}}
  }
  const renderer={initTexture(){},backend:{device,get:()=>({texture:view})}}
  return {draws,sky:cumulus(renderer,{},'high')}
}

test('Every live cloud chart refresh covers a complete row at each quality and work rate',t=>{
  const {draws,sky}=chart(t)
  let s=0
  function advance(rate){
    s+=.75
    sky.update({x:0,s,h:200},s/18,new Vector3(1,0,0),rate)
  }
  for(const [quality,rate] of [['high',0],['medium',1],['low',2],['high',1]]){
    sky.preset(quality)
    draws.length=0
    advance(rate)
    const [,,w,h]=draws[0]
    assert.deepEqual(draws.shift(),[0,0,w,h,w,h])
    for(const target of [1,2,0]){
      let filled=0
      for(let i=0;i<64&&filled<w;i++){
        for(let k=1;k<2**rate;k++){
          advance(rate)
          assert.equal(draws.length,0)
        }
        advance(rate)
        const [x,y,width,height,span,rows]=draws.shift()
        assert.deepEqual([x,y,width,height,rows],[filled,target*h,w,h,h])
        assert.ok(span>0&&span%8===0)
        filled+=span
        if(filled<w)assert.notEqual(sky.state.value.y,target)
      }
      assert.equal(filled,w)
      assert.equal(sky.state.value.y,target)
    }
  }
})
