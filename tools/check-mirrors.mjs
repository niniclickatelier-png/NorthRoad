// Compare the mirrors in a loaded game to a second draw of each exposure
// using exactly the same visibility lists. Read each RGBA16F attachment before the main lens.
import {chromium} from 'playwright'
import {watchGPU} from './browser-checks.mjs'
import {LANE} from '../src/route.js'
import assert from 'node:assert/strict'
const {URL_BASE='http://localhost:4178/'}=process.env
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await watchGPU(page)
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  await page.routeWebSocket(/./,()=>{})
  await page.goto(URL_BASE+'?lab&w=1920&h=1080')
  await page.waitForFunction(()=>!!window.ready,null,{timeout:90000})
  await page.evaluate(()=>window.ready)
  const result=await page.evaluate(async lane=>{
    const {auto,renderer}=lab.world
    const {device}=renderer.backend
    const dash=auto.dash
    const {reflect}=dash
    const images=[dash.image,dash.roundImage]
    const copies=images.map(image=>Object.assign(image.clone(),{isPlanar:true}))
    const buffers=[...images,...copies].map(({width,height})=>{
      const pitch=Math.ceil(width*8/256)*256
      const buffer=device.createBuffer({size:pitch*height,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
      return {pitch,buffer,width,height}
    })
    let drawn
    dash.reflect=function(r,scene,wing=true,rear=true){
      drawn=[false,false]
      // Replay the camera before the next view changes the indirect
      // buffers. Re-dispatching the parallel cull can change the order
      // of tied fragments, even at a fixed station.
      const draw=r.render
      r.render=function(s,camera,...args){
        const target=r.getRenderTarget()
        const j=images.indexOf(target)
        if(j<0)throw Error('Unexpected mirror attachment')
        if(drawn[j])throw Error('Duplicate mirror exposure')
        drawn[j]=true
        draw.call(this,s,camera,...args)
        const visibility=s.onBeforeRender
        try{
          s.onBeforeRender=()=>{}
          r.setRenderTarget(copies[j])
          draw.call(this,s,camera,...args)
        }finally{
          r.setRenderTarget(target)
          s.onBeforeRender=visibility
        }
      }
      try{reflect.call(this,r,scene,wing,rear)}
      finally{r.render=draw}
      if(rear!==drawn[0]||wing!==drawn[1])throw Error('Draw list does not match the plan')
      const encoder=device.createCommandEncoder()
      for(const [i,image] of [...images,...copies].entries()){
        const {buffer,pitch,width,height}=buffers[i]
        const {texture}=renderer.backend.get(image.texture)
        encoder.copyTextureToBuffer({texture},{buffer,bytesPerRow:pitch},[width,height])
      }
      device.queue.submit([encoder.finish()])
    }
    const records=[]
    lab.scale(.5)
    for(const station of [305,7555,17965]){
      await lab.stream(station)
      const history=[]
      for(let i=0;i<17;i++){
        const s=station+.75*i
        drawn=null
        await lab.render({s,time:s/18,travel:s,offset:lane,speed:18,open:false,color:0},{cockpit:true},1/24,!i,!i)
        if(!drawn)throw Error('No mirror at '+s)
        const frame=await Promise.all(buffers.map(async({buffer})=>{
          await buffer.mapAsync(GPUMapMode.READ)
          const out=new Uint16Array(buffer.getMappedRange()).slice()
          buffer.unmap()
          return out
        }))
        for(const [j,update] of drawn.entries()){
          const actual=frame[j],fresh=frame[j+2]
          const expected=update?fresh:history[j]
          const {width,height,pitch}=buffers[j]
          let wrong=0,changed=0,lit=0
          for(let y=0;y<height;y++)for(let x=0;x<width;x++){
            const k=y*pitch/2+4*x
            for(let c=k;c<k+3;c++){
              if(actual[c]!==expected[c])wrong++
              if(history[j]&&actual[c]!==history[j][c])changed++
              if(actual[c])lit++
            }
          }
          history[j]=actual
          records.push({station,i,j,update,wrong,lit,changed})
        }
      }
    }
    return records
  },LANE)
  assert.deepEqual(errors,[])
  for(const row of result){
    assert.ok(row.lit>0&&row.wrong===0,JSON.stringify(row))
    if(row.i)assert.equal(row.changed>0,row.update,JSON.stringify(row))
    else assert.equal(row.update,true)
  }
  for(const j of [0,1]){
    const checks=result.filter(r=>r.j===j)
    assert.equal(checks.length,51)
    assert.equal(checks.filter(r=>r.update).length,27)
  }
  console.log('Both mirrors matched 54 fresh renders and held 48 other exposures unchanged.')
}finally{await browser.close()}
