// Compare spot readings before development with the exported emulsion.
// A frame can have a correct average while the ice behind the car clips.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import sharp from 'sharp'
import {angles,trip} from './angles.mjs'

const {URL_BASE='http://localhost:4178/',W=1024,N=2,SHOTS}=process.env
const shots=SHOTS?JSON.parse(SHOTS):[...angles,...trip,
  ...[14217,14663,15098,15333,15441].map(s=>({
    s,name:'reverse'+s,shot:{height:1.6,back:-8.47,side:3.06,tilt:-.093,fov:32}
  }))].sort((a,b)=>a.s-b.s)
const browser=await chromium.launch({channel:'chrome'})
try{
  const width=+W,height=Math.round(width*9/16)
  const page=await browser.newPage({viewport:{width,height}})
  const errors=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,361))})
  page.on('pageerror',e=>errors.push(e.stack))
  await page.routeWebSocket(/./,()=>{})
  page.setDefaultTimeout(180000)
  await page.goto(URL_BASE+'?film&w='+width+'&h='+height)
  await page.waitForFunction(()=>window.ready!=null)
  await page.evaluate(async()=>{
    await window.ready
    const {world:{renderer},developFilm}=film
    const {device}=renderer.backend
    const code=`
    @group(0) @binding(0) var negative:texture_2d<f32>;
    @group(0) @binding(1) var meter:texture_2d<f32>;
    @group(0) @binding(2) var<storage,read_write> values:array<f32>;
    @compute @workgroup_size(8,8)
    fn main(@builtin(global_invocation_id) id:vec3u){
      let p=vec2i((vec2f(id.xy)+.5)*vec2f(textureDimensions(negative))/vec2f(128.,72.));
      let c=textureLoad(negative,p,0).rgb;
      let i=id.x+id.y*128u;
      let t=textureLoad(meter,vec2i(0),0);
      values[i]=dot(c,vec3f(.211,.717,.072))*t.x;
      if(i==0u){values[9216]=t.y;values[9217]=t.z;values[9218]=t.w;}
    }`
    const module=device.createShaderModule({code})
    const pipe=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'main'}})
    const size=(9216+3)*4
    const buffer=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
    const read=device.createBuffer({size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
    const view=t=>renderer.backend.get(t).texture.createView({mipLevelCount:1})
    window.densities=async options=>{
      const url=await film.expose(options)
      const resources=[view(developFilm.source.value),view(developFilm.meter.light),{buffer}]
      const group=device.createBindGroup({layout:pipe.getBindGroupLayout(0),
        entries:resources.map((resource,binding)=>({binding,resource}))})
      const encoder=device.createCommandEncoder()
      const pass=encoder.beginComputePass()
      pass.setPipeline(pipe);pass.setBindGroup(0,group);pass.dispatchWorkgroups(16,9);pass.end()
      encoder.copyBufferToBuffer(buffer,0,read,0,size)
      device.queue.submit([encoder.finish()])
      await read.mapAsync(GPUMapMode.READ)
      const data=new Float32Array(read.getMappedRange())
      const v=data.subarray(0,9216).sort()
      const [grey,ev,shoulder]=data.subarray(v.length)
      const levels=[.5,.9,.98,.995,.999].map(q=>v[Math.floor(v.length*q)]*developFilm.ev.value)
      read.unmap()
      return {url,grey,ev,shoulder,levels}
    }
  })
  console.log('view s logGrey EV shoulder raw50 raw90 raw98 raw995 raw999 white% clip% channel% crushed%')
  for(const {name,...settings} of shots){
    const {url,grey,ev,shoulder,levels}=await page.evaluate(o=>densities(o),{n:+N,...settings})
    const rgb=await sharp(Buffer.from(url.split(',')[1],'base64')).removeAlpha().raw().toBuffer()
    let white=0,clip=0,saturated=0,crushed=0
    for(let i=0;i<rgb.length;i+=3){
      const low=Math.min(rgb[i],rgb[i+1],rgb[i+2])
      const high=Math.max(rgb[i],rgb[i+1],rgb[i+2])
      if(low>=242)white++
      if(low>=254)clip++
      if(high===255)saturated++
      if(high<=6)crushed++
    }
    const fractions=[white,clip,saturated,crushed].map(x=>300*x/rgb.length)
    console.log(name,settings.s,...[grey,ev,shoulder,...levels,...fractions].map(x=>x.toFixed(3)))
    assert.ok(levels[0]>0&&Number.isFinite(levels.at(-1)))
  }
  assert.equal(errors.length,0,errors[0])
}finally{await browser.close()}
