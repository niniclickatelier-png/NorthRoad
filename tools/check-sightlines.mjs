// Render just the survey twice from the same eye. Count changed depth
// samples before lighting, lens effects or closer scenery can conceal gaps.
import {chromium} from 'playwright'
const {W=960,N=324,URL_BASE='http://localhost:4178/'}=process.env
const browser=await chromium.launch({channel:'chrome'})
try{
  const width=+W,height=Math.round(+W*9/16)
  const page=await browser.newPage({viewport:{width,height}})
  await page.routeWebSocket(/./,()=>{})
  let errors=0
  page.on('console',m=>{
    if(m.type()==='error'){if(++errors<4)console.error(m.text().slice(0,550))}
    else if(m.text().startsWith('Survey '))console.log(m.text())
  })
  page.on('pageerror',e=>{errors++;console.error(e.message)})
  await page.goto(URL_BASE+'?lab&w='+width+'&h='+height)
  await page.waitForFunction(()=>window.ready!=null,null,{timeout:60000})
  await page.evaluate(()=>window.ready)
  const result=await page.evaluate(async ({n,delta})=>{
    const [{frame,originAt},{frameCar}]=await Promise.all([import('/src/route.js'),import('/src/lens.js')])
    const {renderer,scene,camera,peaks,light}=lab.world
    const [{initial},{Director},{halton}]=await Promise.all([import('/src/drive.js'),import('/src/director.js'),import('/src/develop.js')])
    const director=new Director()
    const {device}=renderer.backend
    const a=lab.temporal.image.clone(),b=a.clone()
    a.textures.length=b.textures.length=1
    for(const obj of scene.children)obj.visible=obj===peaks.mesh
    scene.onBeforeRender=()=>{
      const enc=device.createCommandEncoder()
      peaks.cull(camera,a,enc)
      device.queue.submit([enc.finish()])
      // The secondary cirque has its own draw, with no visibility mask.
      for(const obj of scene.children)obj.visible=obj===peaks.mesh
    }
    const code=`
    struct Stats {change:atomic<u32>, missing:atomic<u32>,sky:atomic<u32>,hits:atomic<u32>}
    @group(0) @binding(0) var full:texture_depth_2d;
    @group(0) @binding(1) var clipped:texture_depth_2d;
    @group(0) @binding(2) var<storage,read_write> stats:Stats;
    @compute @workgroup_size(8,8)
    fn main(@builtin(global_invocation_id) id:vec3u){
      let p=id.xy;
      if(any(p>=textureDimensions(full))){return;}
      let old=textureLoad(full,p,0);
      let now=textureLoad(clipped,p,0);
      if(old!=now){atomicAdd(&stats.change,1u);}
      if(old==0.){return;}
      atomicAdd(&stats.hits,1u);
      if(old>now*1.0001){atomicAdd(&stats.missing,1u);}
      if(now==0.){atomicAdd(&stats.sky,1u);}
    }`
    const test=device.createComputePipeline({layout:'auto',compute:{module:device.createShaderModule({code}),entryPoint:'main'}})
    const stats=device.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC})
    const read=device.createBuffer({size:24,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
    const view=t=>renderer.backend.get(t.depthTexture).texture.createView({mipLevelCount:1})
    let bind
    const sums={n,drawn:0,clipped:0,total:0,changed:0,missing:0,sky:0}
    for(let i=0;i<n;i++){
      const s=delta?6110+i*330/n:i*32400/n+((i%3===0)?.02:(i%3===1)?.997:.48)*32400/n+(i%2)*32400
      const origin=originAt(s)
      const road=frame(s)
      const state=delta?{...initial(s),origin}:{s,origin,offset:i%2?2.7:-2.4}
      light.origin.value=origin
      light.axle.value.set(road.x,road.h,origin-s)
      light.update(road,s,s/18,[1e-7,0])
      if(delta){
        const {shot}=director.frame(state,1/24,a.width/a.height)
        state.cockpit=!!shot.cockpit
        frameCar(camera,state,shot)
        const t=i%32+1
        camera.setViewOffset(a.width,a.height,halton(t,2)-.5,halton(t,3)-.5,a.width,a.height)
      }else frameCar(camera,state,{height:(i%6)*2+.84,back:i%3===1?-8:7.3,side:12*Math.sin(i*1.618),tilt:0,fov:65})
      renderer.updateFrame(1/24)
      for(const [j,target] of [a,b].entries()){
        peaks.mesh.userData.visibility=delta||!!j
        peaks.mesh.userData.rows=!delta||!!j
        renderer.setRenderTarget(target)
        renderer.render(scene,camera)
        const enc=device.createCommandEncoder()
        enc.copyBufferToBuffer(peaks.args,0,read,j*4,4)
        device.queue.submit([enc.finish()])
      }
      bind??=device.createBindGroup({layout:test.getBindGroupLayout(0),
        entries:[view(a),view(b),{buffer:stats}].map((resource,binding)=>({resource,binding}))})
      const enc=device.createCommandEncoder()
      enc.clearBuffer(stats)
      const pass=enc.beginComputePass()
      pass.setPipeline(test)
      pass.setBindGroup(0,bind)
      pass.dispatchWorkgroups(Math.ceil(a.width/8),Math.ceil(a.height/8))
      pass.end()
      enc.copyBufferToBuffer(stats,0,read,8,16)
      device.queue.submit([enc.finish()])
      await read.mapAsync(GPUMapMode.READ)
      const [before,after,changed,missing,sky,hits]=new Uint32Array(read.getMappedRange())
      read.unmap()
      sums.drawn+=before/3;sums.clipped+=after/3
      sums.changed+=changed;sums.missing+=missing;sums.sky+=sky;sums.total+=hits
      if(missing||i%64===0)console.log('Survey '+[i,s.toFixed(2),before/3,after/3,hits,changed,missing,sky].join(' '))
    }
    return sums
  },{n:+N,delta:process.env.DELTA==='1'})
  console.log(JSON.stringify(result))
  if(errors||!result.total||result.clipped>=result.drawn||result.missing||process.env.DELTA==='1'&&result.changed)throw Error('Survey comparison failed')
}finally{await browser.close()}
