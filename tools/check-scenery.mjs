// Compare the same bends at film cadence in the live temporal renderer.
// Example: WEBKIT=1 OUT=.cache/roadside STRIDE=1 node tools/check-scenery.mjs
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium,webkit,devices} from 'playwright'
import {Director} from '../src/director.js'
import {initial} from '../src/drive.js'
import {pixels,DT} from '../src/cadence.js'
import {CRUISE,LANE} from '../src/route.js'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/scenery',WEBKIT,QUALITY='low,medium,high',
  POSITIONS='24390,27558,18306,16974',STRIDE='6',FRAMES='97',SCALE,OFFSET=LANE,VIEW=3,OPEN}=process.env
const engine=WEBKIT?'webkit':'chrome'
const size=WEBKIT?{width:844,height:390}:{width:1280,height:720}
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const page=await browser.newPage({...WEBKIT&&devices['iPhone 16 Pro Max'],viewport:size})
  const errors=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,450))})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('crash',()=>errors.push('Tab crashed'))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  const metrics=[],warmup=12
  for(const [index,quality] of QUALITY.split(',').entries()){
    const {width,height,scale:cap}=pixels(size.width,size.height,WEBKIT?3:1,quality,!!WEBKIT)
    // Use the same budget as the drive. An optional stress pass tests
    // reduced sampling, including the old 50% mobile fallback.
    const scale=Math.min(cap,SCALE==='stress'?{low:.5,medium:.75,high:1}[quality]:+SCALE||cap)
    if(index===0){
      await page.goto(URL_BASE+'?lab&w='+width+'&h='+height+'&quality='+quality,{waitUntil:'domcontentloaded'})
      await page.waitForFunction(()=>window.ready!=null,null,{timeout:60000})
      await page.evaluate(()=>window.ready)
      await page.evaluate(()=>{
        const device=lab.world.renderer.backend.device
        device.lost.then(e=>console.error('Device lost',e.message))
        device.addEventListener('uncapturederror',e=>console.error(e.error.message))
      })
    }
    await page.evaluate(({quality,width,height,scale})=>{
      lab.world.preset(quality)
      lab.resize(width,height)
      lab.scale(scale)
    },{quality,width,height,scale})
    for(const start of POSITIONS.split(',').map(Number)){
      const dir=OUT+'/'+engine+'/'+quality+'/'+start
      await mkdir(dir,{recursive:true})
      const director=new Director(+VIEW)
      const shots=Array.from({length:+FRAMES+warmup},(_,i)=>{
        const v=initial(start+(i-warmup)*CRUISE*DT)
        v.offset=+OFFSET
        return director.frame(v,DT,width/height)
      })
      await page.evaluate(async ({start,shots,speed,offset,dt,warmup,open})=>{
        await lab.stream(start-speed*dt*warmup)
        const canvas=document.querySelector('canvas')
        window.expose=async (i,capture)=>{
          const s=start+speed*i*dt
          const v={s,speed,travel:s,time:s/speed,offset,color:0,brake:0,wheel:0,open}
          const {shot,cut}=shots[i+warmup]
          const p=lab.render(v,shot,dt,cut,i===-warmup)
          const url=capture?canvas.toDataURL('image/jpeg',.97):null
          const {gpu,cpu}=await p
          return {url,gpu,cpu}
        }
        for(let i=-warmup;i<0;i++)await expose(i,false)
      },{start,shots,speed:CRUISE,offset:+OFFSET,dt:DT,warmup,open:!!OPEN})
      const times=[]
      let frames=0,clock='gpu'
      for(let i=0;i<+FRAMES;i++){
        const {url,gpu,cpu}=await page.evaluate(([i,s])=>expose(i,i%s===0),[i,+STRIDE])
        if(gpu==null)clock='cpu'
        times.push({gpu,cpu})
        if(url){
          const image=Buffer.from(url.split(',')[1],'base64')
          assert.ok(image.length>12000,'Empty exposure at '+start)
          await writeFile(dir+'/'+String(i).padStart(3,'0')+'.jpg',image)
          frames++
        }
        assert.deepEqual(errors,[])
      }
      const samples=times.map(t=>t[clock]).sort((a,b)=>a-b)
      metrics.push({engine,quality,width,height,scale,start,frames,view:+VIEW,offset:+OFFSET,clock,
        medianMs:samples[Math.floor(samples.length/2)],p95Ms:samples[Math.floor(samples.length*.95)]})
      console.log(engine,quality,width+'x'+height,'x'+scale.toFixed(2),start,frames,'captures')
    }
  }
  assert.deepEqual(errors,[])
  await writeFile(OUT+'/'+engine+'/metrics.json',JSON.stringify(metrics,null,2))
  console.log('No browser, network or GPU errors')
}finally{await browser.close()}
