// Compare the colour and depth attachments before lens effects. Glass,
// plated hardware and the two mirror images have to match the full car.
import {chromium} from 'playwright'
import {watchGPU} from './browser-checks.mjs'
import {LANE} from '../src/route.js'
import assert from 'node:assert/strict'
import {bonnet} from '../src/director.js'

const browser=await chromium.launch({channel:'chrome'})
try{
  const width=1920,height=1080
  const page=await browser.newPage({viewport:{width,height}})
  const errors=[]
  await page.routeWebSocket(/./,()=>{})
  await watchGPU(page)
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600))})
  page.on('pageerror',e=>errors.push(e.stack))
  page.setDefaultTimeout(180000)
  await page.goto((process.env.URL_BASE||'http://localhost:4178/')+'?lab&w=1920&h=1080&quality=high')
  await page.waitForFunction(()=>window.ready!=null)
  await page.evaluate(()=>window.ready)
  const counts=await page.evaluate(async ({bonnet,stations,lane})=>{
    const {scene,camera,auto,renderer}=lab.world
    const {device}=renderer.backend
    const {shell}=auto.dash
    const targets=[lab.temporal.image.clone(),lab.temporal.image.clone()]
    for(const t of targets)t.textures.length=1
    const code=`
    struct Results {hits:atomic<u32>,z:atomic<u32>,color:atomic<u32>}
    @group(0) @binding(0) var za:texture_depth_2d;
    @group(0) @binding(1) var zb:texture_depth_2d;
    @group(0) @binding(2) var a:texture_2d<f32>;
    @group(0) @binding(3) var b:texture_2d<f32>;
    @group(0) @binding(4) var<storage,read_write> stats:Results;
    @compute @workgroup_size(8,8)
    fn main(@builtin(global_invocation_id) pos:vec3u){
      let p=pos.xy;
      let z=textureLoad(za,p,0);
      if(z>0.){atomicAdd(&stats.hits,1u);}
      if(z!=textureLoad(zb,p,0)){atomicAdd(&stats.z,1u);}
      if(any(textureLoad(a,p,0)!=textureLoad(b,p,0))){atomicAdd(&stats.color,1u);}
    }`
    const module=device.createShaderModule({code})
    const pipeline=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'main'}})
    const buffer=device.createBuffer({size:12,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST})
    const read=device.createBuffer({size:12,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
    const view=t=>renderer.backend.get(t).texture.createView({mipLevelCount:1})
    const rows=[]
    for(const base of stations){
      await lab.stream(base)
      for(const shot of [{cockpit:true},bonnet]){
        for(let i=0;i<6;i++){
          const s=base+i
          const state={s,offset:lane,travel:s,time:s/18,speed:18,color:i%2,open:!!(i%2),
            roll:i%2?.033:-.033,bob:(i-2)*.003,steer:(i-2)*.091,nod:(2-i)*.004}
          await lab.render(state,shot,1/24,i===0,i===0)
          const save=scene.onBeforeRender
          scene.onBeforeRender=()=>{}
          const hidden=scene.children.filter(o=>o.visible&&!o.isLight&&o!==auto.car)
          for(const obj of hidden)obj.visible=false
          camera.setViewOffset(1920,1080,i*.18-.45,i%2?.47:-.47,1920,1080)
          const cost=[]
          for(const [j,t] of targets.entries()){
            if(j&&!shell.primary(camera,shot))throw Error('Camera unexpectedly used the full car')
            renderer.setRenderTarget(t)
            const before=renderer.info.render.triangles
            renderer.render(scene,camera)
            cost.push(renderer.info.render.triangles-before)
            shell.restore()
          }
          renderer.setRenderTarget(null)
          camera.clearViewOffset()
          scene.onBeforeRender=save
          for(const obj of hidden)obj.visible=true
          const resources=[...targets.map(t=>view(t.depthTexture)),...targets.map(t=>view(t.texture)),{buffer}]
          const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
            entries:resources.map((resource,binding)=>({resource,binding}))})
          const enc=device.createCommandEncoder()
          enc.clearBuffer(buffer)
          const pass=enc.beginComputePass()
          pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(240,135);pass.end()
          enc.copyBufferToBuffer(buffer,0,read,0,12)
          device.queue.submit([enc.finish()])
          await read.mapAsync(GPUMapMode.READ)
          const [hits,depth,color]=new Uint32Array(read.getMappedRange())
          rows.push({mode:shot.forward?'Bonnet':'Driver',s,hits,depth,color,full:cost[0],cropped:cost[1]})
          read.unmap()
        }
      }
    }
    return rows
  },{bonnet,lane:LANE,stations:(process.env.POSITIONS||'305,7215,13900,17712,24825,28835').split(',').map(Number)})
  console.table(counts)
  assert.equal(errors.length,0,errors[0])
  for(const row of counts){
    assert.ok(row.hits>1000&&row.cropped<row.full)
    assert.equal(row.depth,0)
    assert.equal(row.color,0)
  }
}finally{await browser.close()}
