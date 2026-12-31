// Compare actual sampled, hardware-decoded BC blocks to an uncompressed
// reference across the seam of the ring, forward, backward and after seeks.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
const {URL_BASE='http://localhost:4178/'}=process.env
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:960,height:540}})
 await page.routeWebSocket(/./,()=>{})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
 await page.goto(URL_BASE+'?lab&w=960&h=540')
 await page.evaluate(()=>window.ready)
 const result=await page.evaluate(async()=>{
   const {pavement}=await import('/src/pavement.js')
   const {renderer,pavementCache:bc}=lab.world
   const {backend}=renderer,{device}=backend
   if(!bc.normal)return {skipped:true}
   const raw=pavement(renderer,false)
   const code=`
   @group(0) @binding(0) var a:texture_2d<f32>;
   @group(0) @binding(1) var b:texture_2d<f32>;
   @group(0) @binding(2) var slope:texture_2d<f32>;
   @group(0) @binding(3) var finish:texture_2d<f32>;
   @group(0) @binding(4) var<storage,read_write> out:array<vec4f>;
   @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id:vec3u){
     let level=i32(id.z);
     let size=textureDimensions(a,level);
     let p=vec2i((id.xy*size+size/2u)/vec2u(128,256));
     let c=textureLoad(a,p,level);
     let d=textureLoad(b,p,level);
     let xy=textureLoad(slope,p,level).rg;
     let r=textureLoad(finish,p,level).r;
     let expected=saturate(.824-c.g*.251-c.b*.078+(c.a-.5)*.19);
     let err=c-d;
     out[id.x+id.y*128u+id.z*32768u]=vec4f(dot(err,err)*.25,length(xy-.5),abs(r-expected),d.r);
   }`
   const module=device.createShaderModule({code})
   const pipeline=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'main'}})
   const size=6*32768*16
   const buffer=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
   const read=device.createBuffer({size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
   const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
     entries:[...[raw.pages,bc.pages,bc.normal,bc.roughness].map((map,binding)=>({binding,resource:backend.get(map).texture.createView()})),{binding:4,resource:{buffer}}]})
   const passes=[]
   for(const s of [0,11,12,24,96,144,132,120,108,2876,2880,32405,3673381,-2]){
     bc.update(s);raw.update(s)
     const enc=device.createCommandEncoder()
     const pass=enc.beginComputePass()
     pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(16,32,6)
     pass.end()
     enc.copyBufferToBuffer(buffer,0,read,0,size)
     device.queue.submit([enc.finish()])
     await read.mapAsync(GPUMapMode.READ)
     const stats=new Float32Array(read.getMappedRange())
     const levels=[]
     for(let i=0;i<6;i++){
       let e=0,n=0,r=0,t=0
       for(let j=0;j<32768;j++){
         const q=(32768*i+j)*4
         e+=stats[q]
         n+=stats[q+1]
         r+=stats[q+2]
         t+=stats[q+3]
       }
       levels.push([Math.sqrt(e/32768),n/32768,r/32768,t/32768])
     }
     read.unmap()
     passes.push({s,levels})
   }
   return {passes,cache:bc.perf,reference:raw.perf}
 })
 assert.deepEqual(errors,[])
 if(result.skipped)console.warn('BC textures unavailable on this device')
 else {
   const levels=result.passes.flatMap(d=>d.levels)
   console.log(result.cache,result.reference)
   console.log('max colour RMS',Math.max(...levels.map(row=>row[0])),'max roughness MAE',Math.max(...levels.map(row=>row[2])))
   for(const [error,slopes,rough,bias] of levels){
     assert.ok(error<.023&&slopes>0&&slopes<.1&&rough<.01&&bias>.38&&bias<.65,JSON.stringify({error,slopes,rough,bias}))
   }
 }
}finally{await browser.close()}
