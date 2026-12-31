// An isolated WebGPU exposure, with the same reversed depth and viewport
// convention as the game. Run with the development server on port 4178.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const {URL_BASE='http://localhost:4178/'}=process.env
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  await page.routeWebSocket(/./,()=>{})
  const test=new URL('exposure-check',URL_BASE).href
  await page.route(test,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Spray</title>'}))
  await page.goto(test)
  const shots=await page.evaluate(async()=>{
    const {dropsPass}=await import('/src/droplets.js')
    const adapter=await navigator.gpu.requestAdapter()
    const device=await adapter.requestDevice()
    device.pushErrorScope('validation')
    const width=128,height=128,bytesPerRow=width*8
    const points=Array.from({length:3},()=>device.createBuffer({
      size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}))
    const result=device.createTexture({size:[width,height],format:'rgba16float',
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC})
    const depth=device.createTexture({size:[width/2,height/2],format:'depth32float',
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT})
    const readback=device.createBuffer({size:height*bytesPerRow,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
    const z=depth.createView(),display=result.createView()
    const streak=await dropsPass(device,{count:1,points})
    const pose=(x=0,z=0)=>({toArray(out,off=0){
      out.set([1,0,0,0,0,1,0,0,z,0,1,0,x,0,0,1],off)
    }})
    async function frame({near=0,vx=0,vy=0,last=0,depthTilt=0,delta=0,size=.118}={}){
      const encoder=device.createCommandEncoder()
      encoder.beginRenderPass({colorAttachments:[
        {view:display,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}]}).end()
      encoder.beginRenderPass({colorAttachments:[],depthStencilAttachment:{view:z,depthLoadOp:'clear',depthStoreOp:'store',depthClearValue:near}}).end()
      const values=[[0,0,.5,size],[.5,.25,.77,1],[vx,vy,0,0]]
      for(let i=0;i<points.length;i++)device.queue.writeBuffer(points[i],0,new Float32Array(values[i]))
      streak.draw({encoder,z,display,matrix:pose(),previous:pose(last,depthTilt),width,height,delta,
        focal:64,jx:.42,jy:-.36,seconds:1/48,rate:.5})
      encoder.copyTextureToBuffer({texture:result},{buffer:readback,bytesPerRow},[width,height])
      device.queue.submit([encoder.finish()])
      await readback.mapAsync(GPUMapMode.READ)
      const rgba=new Float16Array(readback.getMappedRange())
      let total=0,x2=0,y2=0,xy=0
      for(let i=0;i<width*height;i++){
        const weight=rgba[4*i],x=i%width+.5-width/2,y=height/2-(Math.floor(i/width)+.5)
        total+=weight;x2+=x*x*weight;y2+=y*y*weight;xy+=x*y*weight
      }
      readback.unmap()
      const norm=Math.max(total,1e-6)
      return {total,x:x2/norm,y:y2/norm,xy:xy/norm}
    }
    const rows={}
    for(const [key,opts] of Object.entries({
      stopped:{},drop:{vy:-12},pan:{last:.5},cancel:{last:.5,vx:12},
      combined:{last:.5,vy:-12},rebased:{depthTilt:.5,delta:-.5},
      hidden:{near:.65,vy:-12},fog:{size:2}
    }))rows[key]=await frame(opts)
    streak.dispose()
    const issue=await device.popErrorScope()
    device.destroy()
    if(issue)throw Error(issue.message)
    return rows
  })
  assert.deepEqual(errors,[])
  const {stopped,drop,pan,cancel,combined,rebased,hidden,fog}=shots
  assert.ok(stopped.total>1&&Math.abs(stopped.x-stopped.y)<.01)
  assert.ok(drop.y>5*drop.x&&pan.x>5*pan.y)
  assert.ok(combined.xy>12&&Math.abs(combined.x-combined.y)<.1)
  for(const s of [drop,pan,combined])assert.ok(Math.abs(s.total/stopped.total-1)<.04)
  assert.deepEqual(cancel,stopped)
  assert.deepEqual(rebased,stopped)
  assert.equal(hidden.total,0)
  assert.equal(fog.total,0)
  console.table(shots)
}finally{await browser.close()}
