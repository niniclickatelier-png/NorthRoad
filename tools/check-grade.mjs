// Check the actual shader on neutral, cool and warm ramps before grain.
// These are display-referred inputs to the final density curve.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {response} from '../src/develop.js'

const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto('http://localhost/')
  const values=await page.evaluate(async function(source){
    const adapter=await navigator.gpu.requestAdapter()
    const device=await adapter.requestDevice()
    const shader=device.createShaderModule({code:source+`
      @group(0) @binding(0) var<storage,read_write> developed:array<vec4f>;
      @compute @workgroup_size(64)
      fn probe(@builtin(global_invocation_id) id:vec3u){
        let ramp=f32(id.x%256u)/255.;
        let hue=array(vec3f(1.),vec3f(.33,.58,1.),vec3f(1.,.61,.32));
        developed[id.x]=vec4f(dye(ramp*hue[id.x/256u]),1.);
      }`})
    const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module:shader,entryPoint:'probe'}})
    const size=256*3*16
    const buffer=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
    const read=device.createBuffer({size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer}}]})
    const enc=device.createCommandEncoder(),pass=enc.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0,group)
    pass.dispatchWorkgroups(12)
    pass.end()
    enc.copyBufferToBuffer(buffer,0,read,0,size)
    device.queue.submit([enc.finish()])
    await read.mapAsync(GPUMapMode.READ)
    const result=Array.from(new Float32Array(read.getMappedRange()))
    read.unmap()
    device.destroy()
    return result
  },response)
  for(let k=0;k<3;k++){
    let previous=-1
    for(let i=0;i<256;i++){
      const j=(k*256+i)*4
      const [r,g,b]=values.slice(j,j+3)
      const y=r*.2126+g*.7152+b*.0722
      assert.ok(y>previous,'Luminance fell at '+[k,i,y,previous])
      previous=y
      if(!k){
        assert.ok(Math.abs(r-g)+Math.abs(g-b)<1e-6)
        const c=(i/255-.41)*1.142+.401
        if(c>=.036){
          const t=Math.max(0,Math.min(1,(i/255-.072)/.288))
          const blend=t*t*(3-2*t)
          const original=Math.sqrt(c*c+.00271)*(1-blend)+c*blend
          assert.ok(Math.abs(y-original)<1e-6,'Middle grey or highlights changed')
        }
      }else if(i){
        assert.ok(k===1?r<g&&g<b:b<g&&g<r,'Hue reversed at '+[k,i])
      }
    }
  }
  console.log('Three monotone 256-step ramps. Black to grey, codes at 0, 1, 2, 4, 6, 8 and 10 percent',
    [0,1,2,4,6,8,10].map(p=>Math.round(values[Math.round(2.55*p)*4]*255)))
}finally{await browser.close()}
