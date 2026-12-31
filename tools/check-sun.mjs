// Inspect linear colour before the exposure meter, bloom and tone mapping.
// A faint leak of the 83x solar disc is easy to miss in a compressed still.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium,webkit,devices} from 'playwright'
import {Director} from '../src/director.js'
import {initial} from '../src/drive.js'
import {CRUISE} from '../src/route.js'
import {pixels,DT} from '../src/cadence.js'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/sun',WEBKIT,PORTRAIT,QUALITY='high',
  POSITIONS='29440,29500,29680,29700,29720,29740,29760,29840,29000,28170,27540,27495,27450,26809,24800,22420,21600,21420,13710'}=process.env
const engine=WEBKIT?'webkit':'chrome'
const dir=OUT+'/'+engine+(PORTRAIT?'-portrait':'')+'/'+QUALITY
const size=PORTRAIT?{width:390,height:844}:WEBKIT?{width:844,height:390}:{width:1280,height:720}
const {width,height,scale}=pixels(size.width,size.height,WEBKIT?3:1,QUALITY,!!WEBKIT)
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  await mkdir(dir,{recursive:true})
  const page=await browser.newPage({...WEBKIT&&devices['iPhone 16 Pro Max'],viewport:size})
  const errors=[],readings=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('crash',()=>errors.push('Tab crashed'))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  await page.goto(URL_BASE+'?lab&w='+width+'&h='+height+'&quality='+QUALITY,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.ready!=null,null,{timeout:60000})
  await page.evaluate(()=>window.ready)
  await page.evaluate(scale=>{
    lab.scale(scale)
    const {device}=lab.world.renderer.backend
    device.lost.then(e=>console.error('Device lost',e.message))
    device.addEventListener('uncapturederror',e=>console.error(e.error.message))
  },scale)
  for(const s of POSITIONS.split(',').map(Number)){
    const view=new Director(3)
    const frames=Array.from({length:9},(_,i)=>{
      const v=initial(s+(i-8)*CRUISE*DT)
      return {v,shot:view.frame(v,DT,width/height).shot}
    })
    const {url,...reading}=await page.evaluate(async ({frames,dt})=>{
      await lab.stream(frames[0].v.s)
      const {light,renderer,camera}=lab.world
      let url
      for(const [i,{v,shot}] of frames.entries()){
        const settled=lab.render(v,shot,dt,!i,!i)
        if(i===frames.length-1)url=document.querySelector('canvas').toDataURL('image/jpeg',.98)
        await settled
      }
      const target=lab.temporal.image
      const ndc=light.dir.value.clone().add(camera.position).project(camera)
      const x=Math.floor((1+ndc.x)*target.width/2),y=Math.floor((1-ndc.y)*target.height/2)
      if(x<16||x>=target.width-16||y<12||y>=target.height-12)return {url,offscreen:true}
      // 32 RGBA16F samples are exactly one 256-byte WebGPU row.
      const rgba=await renderer.readRenderTargetPixelsAsync(target,x-16,y-12,32,24)
      const linear=new Float16Array(rgba.buffer,rgba.byteOffset,32*24*4)
      let peak=0
      for(let i=0;i<linear.length;i+=4)peak=Math.max(peak,linear[i])
      return {url,x,y,peak}
    },{frames,dt:DT})
    await writeFile(dir+'/'+s+'.jpg',Buffer.from(url.split(',')[1],'base64'))
    assert.deepEqual(errors,[])
    readings.push({s,...reading})
    console.log(engine,s,reading)
  }
  await writeFile(dir+'/readings.json',JSON.stringify(readings,null,2))
  for(const {s,peak,offscreen} of readings){
    if(offscreen)continue
    // Verified lines of sight across the loaded survey and near-bank mesh.
    if([29440,29500,29680,29700,28170,22420,21420,13710].includes(s))
      assert.ok(peak<8,'Solar disc leaked through terrain at '+s+' m, peak '+peak)
    if([29840,26809,24800].includes(s))
      assert.ok(peak>10,'Clear sky lost the solar disc at '+s+' m, peak '+peak)
  }
  assert.ok(readings.some(r=>r.peak!==undefined))
  assert.deepEqual(errors,[])
  console.log(engine,'sun occlusion passed without browser or GPU errors')
}finally{await browser.close()}
