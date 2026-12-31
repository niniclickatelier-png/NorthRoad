// Compare the actual GPU decode with the source survey. The third
// component travels in alpha on some BC7 surfaces and in a separate
// texture for the slope map. A two-channel block can silently lose it.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const {URL_BASE='http://localhost:4178/',RAW=''}=process.env
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage({viewport:{width:960,height:540}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  await page.routeWebSocket(/./,()=>{})
  await page.goto(URL_BASE+'?lab&w=960&h=540'+(RAW?'&rawRoad':''))
  await page.waitForFunction(()=>window.ready!=null,null,{timeout:60000})
  await page.evaluate(()=>window.ready)
  const result=await page.evaluate(async()=>{
    const {renderer,assets}=lab.world
    const {device}=renderer.backend
    const code=`
      @group(0) @binding(0) var image:texture_2d<f32>;
      @group(0) @binding(1) var<storage,read_write> pixels:array<u32>;
      @compute @workgroup_size(8,8)
      fn samples(@builtin(global_invocation_id) id:vec3u){
        // Visit every phase of the 4 × 4 block, including the joint
        // at the outer edge. All survey dimensions are multiples of 256.
        let step=textureDimensions(image)/256u;
        let p=id.xy*step+vec2u(17u*id.y+3u*id.x,7u*id.x+38u*id.y)%step;
        pixels[id.x+256u*id.y]=pack4x8unorm(textureLoad(image,p,0));
      }`
    const module=device.createShaderModule({code})
    const pipe=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'samples'}})
    const size=256*256*4
    const samples=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
    const result=device.createBuffer({size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
    const packed=!!assets.slopes.isCompressedTexture
    const rows=[]
    let horizon
    for(const name of ['horizon','slopes','channels','ice','firn','deposition']){
      const image=assets[name]
      renderer.initTexture(image)
      const texture=renderer.backend.get(image).texture
      const group=device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:[
        {binding:0,resource:texture.createView()},{binding:1,resource:{buffer:samples}}]})
      const enc=device.createCommandEncoder(),pass=enc.beginComputePass()
      pass.setPipeline(pipe)
      pass.setBindGroup(0,group)
      pass.dispatchWorkgroups(32,32)
      pass.end()
      enc.copyBufferToBuffer(samples,0,result,0,size)
      device.queue.submit([enc.finish()])
      await result.mapAsync(GPUMapMode.READ)
      const decoded=new Uint8Array(result.getMappedRange()).slice()
      result.unmap()
      if(name==='horizon')horizon=decoded
      const source=new Image()
      const path='/terrain/'+name+(name==='horizon'?'.webp':'.jpg')
      source.src=performance.getEntriesByType('resource').find(r=>new URL(r.name).pathname.endsWith(path))?.name||path
      await source.decode()
      const {width:w,height:h}=source
      if(w%256||h%256)throw new Error('Unexpected survey size '+name)
      const context=new OffscreenCanvas(w,h).getContext('2d')
      context.drawImage(source,0,0)
      const original=context.getImageData(0,0,w,h).data
      const sums=name==='horizon'?[0]:[0,0,0]
      const alpha=packed&&['channels','ice','firn'].includes(name)
      for(let y=0;y<256;y++)for(let x=0;x<256;x++){
        const a=4*(x+256*y)
        const u=x*(w/256)+(17*y+3*x)%(w/256),v=y*(h/256)+(7*x+38*y)%(h/256)
        const b=4*(u+w*v)
        const blue=packed&&name==='slopes'?horizon[a+1]:decoded[a+(alpha?3:2)]
        for(let c=0;c<sums.length;c++)sums[c]+=Math.abs(original[b+c]-(c===2?blue:decoded[a+c]))
      }
      rows.push({name,format:texture.format,mae:sums.map(v=>+(v/65536).toFixed(2))})
    }
    samples.destroy()
    result.destroy()
    return {rows,packed,bc:device.features.has('texture-compression-bc')}
  })
  console.log(JSON.stringify(result))
  assert.deepEqual(errors,[])
  assert.equal(result.packed,result.bc&&!RAW)
  for(const {name,mae} of result.rows)
    assert.ok(mae.every(v=>v<=(result.packed?9:1)),name+' channel mismatch '+mae)
} finally {await browser.close()}
