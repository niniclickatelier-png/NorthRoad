import {chromium} from 'playwright'
import {watchGPU} from './browser-checks.mjs'
import {LANE} from '../src/route.js'
import {angles,trip} from './angles.mjs'
import fs from 'node:fs'
const width=+(process.env.W||1920),height=Math.round(width*9/16),n=+(process.env.N||15)
const browser=await chromium.launch({channel:'chrome',headless:true})
const dir='.cache/passes/'+(process.env.PASS||'live')
fs.mkdirSync(dir,{recursive:true})
try{
  const page=await browser.newPage({viewport:{width,height}})
  await watchGPU(page)
  await page.routeWebSocket(/./,()=>{})
  let errors=0
  page.on('console',m=>{if(m.type()==='error')errors++;if(m.type()!=='debug'&&errors<10)console.log(m.type(),m.text().slice(0,1800))})
  page.on('pageerror',e=>{errors++;if(errors<10)console.log(e.stack)})
  await page.goto((process.env.URL_BASE||'http://localhost:4178/')+'?lab&w='+width+'&h='+height+'&quality='+(process.env.QUALITY||'high'))
  await page.waitForFunction(()=>window.ready!=null,null,{timeout:60000})
  await page.evaluate(()=>window.ready)
  await page.evaluate(async lane=>{
    const {device}=lab.world.renderer.backend
    console.log(device.adapterInfo?.architecture,...device.features)
    window.times=[]
    window.run=async({s,n,shot={},speed=18,color=0,open=false,offset=lane,
      wheel=0,rpm,brake=0,lamps,scale=1,shutter=1,name,capture=true})=>{
      const dt=1/24
      const start=performance.now()
      await lab.stream(s-speed*(n-1)*dt)
      lab.scale(scale)
      const took=performance.now()-start
      const steps=[]
      let url
      for(let i=0;i<n;i++){
        const station=s+speed*(1+i-n)*dt
        const state={s:station,speed,travel:station,time:station/18,offset,color,open,
          wheel,rpm,brake,lamps,cockpit:!!shot.cockpit}
        const promise=lab.render(state,shot,dt,!i,!i,shutter)
        if(capture&&i===n-1) url=document.querySelector('canvas').toDataURL('image/png')
        const timing=await promise
        steps.push({...lab.profile,...timing,s:station})
      }
      const all=steps.slice(2,-1)
      const stats=key=>{
        const v=all.map(x=>x[key]).sort((a,b)=>a-b)
        if(!v.length)return '-'
        return [v[0],v[Math.floor(v.length*.5)],v[Math.floor(v.length*.95)],v.at(-1)].map(x=>x.toFixed(1)).join('/')
      }
      console.log(name,'stream',Math.round(took),'cold',Math.round(steps[0].ms),'queue',stats('ms'),'CPU',stats('cpu'),'draws',stats('draws'))
      window.times.push({name,took,steps})
      return url
    }
  },LANE)
  const list=[...angles,...trip]
  let shots=process.env.SHOTS?JSON.parse(process.env.SHOTS):
    process.argv.includes('--sampling')?(await import('./sampling-study.mjs')).samplingShots:
    process.argv.includes('--all')?list:angles
  if(process.argv.includes('--smoke'))shots=shots.slice(0,1)
  for(let options of shots){
    if(typeof options==='string')options=list.find(o=>o.name===options)
    const url=await page.evaluate(o=>run(o),{n,scale:+process.env.SCALE||1,...options})
    if(url)fs.writeFileSync(dir+'/'+(options.name||options.s)+'.png',Buffer.from(url.split(',')[1],'base64'))
    if(errors)throw new Error(errors+' console errors')
  }
  fs.writeFileSync(dir+'/times.json',JSON.stringify(await page.evaluate(()=>times)))
}finally{await browser.close()}
