// Check the live motion attachment against a second construction from
// hardware depth and the two lens transforms. In particular, moving past
// road markers and static tunnel fixtures must not freeze the first pose.
import {chromium} from 'playwright'
import {watchGPU} from './browser-checks.mjs'
import {LANE} from '../src/route.js'
import {angles,trip} from './angles.mjs'

const shots = process.env.SHOTS?JSON.parse(process.env.SHOTS):[
  angles[0], {s:900.2}, trip.find(s=>s.name==='wing'), angles[5], trip.find(s=>s.name==='sweep'),
  angles[2], trip.find(s=>s.name==='river'),
  {s:8100.2,shot:{cockpit:true}},{s:12083},{s:12137,shot:{cockpit:true}},
  {s:17100.2,shot:{cockpit:true}}, {s:24300.2}, {s:25288}, {s:32401},
]
const steps=+process.env.N||10
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  await page.routeWebSocket(/./,()=>{})
  let errors=0
  await watchGPU(page)
  page.on('console',m=>{if(m.type()==='error'){errors++;console.error(m.text().slice(0,850))}})
  page.on('pageerror',e=>{errors++;console.error(e.message)})
  await page.goto((process.env.URL_BASE||'http://localhost:4178/')+'?lab&w=1920&h=1080&quality=high')
  await page.waitForFunction(()=>window.ready!=null,null,{timeout:60000})
  await page.evaluate(()=>window.ready)
  await page.evaluate(lane=>{
    const {camera,renderer}=lab.world
    const {device}=renderer.backend
    const load=texture=>renderer.backend.get(texture).texture.createView({mipLevelCount:1})
    const code=`
    struct Metrics {scenery:atomic<u32>,far:atomic<u32>,large:atomic<u32>,extreme:atomic<u32>,car:atomic<u32>,
      mask:atomic<u32>,lit:atomic<u32>,shade:atomic<u32>}
    struct Camera {other:mat4x4f, offset:vec2f}
    @group(0) @binding(0) var depth:texture_depth_2d;
    @group(0) @binding(1) var flow:texture_2d<f32>;
    @group(0) @binding(2) var<storage,read_write> result:Metrics;
    @group(0) @binding(3) var<uniform> camera:Camera;
    @compute @workgroup_size(8,8)
    fn main(@builtin(global_invocation_id) pos:vec3u){
      let p=pos.xy;
      let z=textureLoad(depth,p,0);
      let sample=textureLoad(flow,p,0);
      if(sample.z<0.){atomicAdd(&result.car,1u);return;}
      // The live shutter uses coverage in the fourth component, but the
      // velocity underneath must still describe static paving.
      if(sample.w>1.09&&sample.w<1.41){
        atomicAdd(&result.mask,1u);
        if(sample.w<1.14){atomicAdd(&result.lit,1u);}
        if(sample.w>1.32){atomicAdd(&result.shade,1u);}
      }
      let grid=vec2f(textureDimensions(depth));
      let uv=(vec2f(p)+.5+camera.offset)/grid;
      let historic=camera.other*vec4f(uv*vec2f(2.,-2.)+vec2f(-1.,1.),z,1.);
      let previous=historic.xy/historic.w*vec2f(.5,-.5)+.5;
      let expected=(uv-previous)*grid;
      let measured=sample.xy*grid+camera.offset;
      let error=length(measured-expected);
      atomicAdd(&result.scenery,1u);
      if(z<.00001){atomicAdd(&result.far,1u);}
      if(!(error<=1.)){atomicAdd(&result.large,1u);}
      if(!(error<=10.)){atomicAdd(&result.extreme,1u);}
    }`
    const pipeline=device.createComputePipeline({layout:'auto',compute:{module:device.createShaderModule({code}),entryPoint:'main'}})
    const params=device.createBuffer({size:80,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    const output=device.createBuffer({size:32,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST})
    const read=device.createBuffer({size:32,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
    const matrix=camera.projectionMatrix.clone()
    const series=(n,base)=>{
      let value=0
      for(let weight=1/base;n;n=Math.floor(n/base),weight/=base)value+=weight*(n%base)
      return value-.5
    }
    window.check=async({s,steps,shot={},speed=18})=>{
      const first=s-speed*(steps-1)/24
      await lab.stream(first)
      let last,origin
      for(let j=0;j<steps;j++){
        const d=first+speed*j/24
        const state={s:d,speed,time:d/18,travel:d,offset:lane,color:0,open:false}
        await lab.render(state,shot,1/24,!j,!j)
        const current=matrix.clone().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
        if(j+1===steps){
          const n=(lab.temporal.frames-1)%32+1
          const map=last.multiply(matrix.makeTranslation(0,0,origin-state.origin)).multiply(current.invert())
          device.queue.writeBuffer(params,0,new Float32Array([...map.elements,series(n,2),series(n,3)]))
        }
        last=current;origin=state.origin
      }
      const rt=lab.temporal.image
      const resources=[load(rt.depthTexture),load(rt.textures[1]),{buffer:output},{buffer:params}]
      const bindings=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
        entries:resources.map((resource,binding)=>({resource,binding}))})
      const encoder=device.createCommandEncoder()
      encoder.clearBuffer(output)
      const pass=encoder.beginComputePass()
      pass.setPipeline(pipeline);pass.setBindGroup(0,bindings);pass.dispatchWorkgroups(240,135);pass.end()
      encoder.copyBufferToBuffer(output,0,read,0,output.size)
      device.queue.submit([encoder.finish()])
      await read.mapAsync(GPUMapMode.READ)
      const stats=Array.from(new Uint32Array(read.getMappedRange()))
      read.unmap()
      return stats
    }
  },LANE)
  console.log('station | static pixels | far | >1px | >10px | vehicle | road | lit | shadow')
  for(const shot of shots){
    const counts=await page.evaluate(o=>check(o),{steps,...shot})
    console.log(shot.s,...counts)
    // Skirts of the moving water, sky discontinuities and refractive
    // surfaces can legitimately depart from a static reprojection.
    if(counts[0]+counts[4]!==1920*1080||counts[2]>counts[0]*.001||counts[3]>counts[0]*.00025)errors++
    if(shot.shot?.tracking&&(counts[6]<1000||counts[7]<1000||counts[5]<=counts[6]+counts[7]))errors++
  }
  if(errors)throw new Error(errors+' views or browser errors require investigation')
}finally{await browser.close()}
