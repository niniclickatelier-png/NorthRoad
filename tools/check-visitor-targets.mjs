// Exercise the one-target phone budget while Three compiles the real
// roadside actors. Trigger an eviction after the synchronous render-list
// build, before compileAsync can resume at its next scheduling slice.
import {chromium,webkit,devices} from 'playwright'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/visitor-targets',WEBKIT}=process.env
await mkdir(OUT,{recursive:true})
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const page=await browser.newPage({...devices['iPhone 15'],viewport:{width:932,height:430},deviceScaleFactor:2})
  const errors=[],workers=[]
  page.on('worker',worker=>{
    if(/\/flock\.worker[.-]/.test(worker.url()))workers.push(worker.url())
  })
  page.setDefaultTimeout(120000)
  await watchGPU(page)
  await muteSpeakers(page,true)
  page.on('pageerror',e=>errors.push(e.stack||e.message))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  page.on('console',m=>{
    if(['warning','error'].includes(m.type()))errors.push(m.text().slice(0,600))
  })
  await page.goto(URL_BASE+'?quality=low&view=2&s=300&paused',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.endlessRoad?.started&&endlessRoad.settled)
  await page.evaluate(()=>{
    const {rt,drive}=endlessRoad
    const {renderer,scene}=rt.world
    const {backend}=renderer
    const record=window.visitorTargets={passes:[],formats:[],early:[],retired:[]}
    const compile=renderer.compileAsync,create=backend.createRenderPipeline
    renderer.compileAsync=function(root,camera,lights,...args){
      if(lights!==scene||root.parent||!root.isGroup)return compile.call(this,root,camera,lights,...args)
      const target=this.getRenderTarget()
      const pass={primary:!!this.getMRT(),id:record.passes.length,width:target.width,done:false}
      record.passes.push(pass)
      if(pass.primary)target.addEventListener('dispose',()=>{
        const list=pass.done?record.retired:record.early
        list.push(pass.id)
      })
      const task=compile.call(this,root,camera,lights,...args)
      if(pass.primary){
        if(pass.id===0)rt.scale(rt.profile.scale>.67?.55:.8)
        else{
          rt.resize(rt.profile.width+2,rt.profile.height)
          for(let i=0;i<5;i++)rt.scale(.58+.03*i)
        }
        pass.replaced=rt.temporal.image!==target
      }
      return task.finally(()=>{pass.done=true})
    }
    backend.createRenderPipeline=function(object,promises){
      if(promises&&object.context.depth)record.formats.push(backend.utils.getCurrentDepthStencilFormat(object.context))
      return create.call(this,object,promises)
    }
    drive.state.visits.ready('other')
  })
  await page.waitForFunction(()=>endlessRoad.drive.state.visits.ready('other'))
  assert.deepEqual(workers,[],'The flock should not load before the approach')
  // Let two detached actors request asynchronous compilation together.
  await page.evaluate(()=>{
    for(const name of ['flock','kea'])endlessRoad.drive.state.visits.ready(name)
  })
  await page.waitForFunction(()=>['flock','kea'].every(name=>endlessRoad.drive.state.visits.ready(name)))
  const record=await page.evaluate(()=>window.visitorTargets)
  const {passes,early,formats,retired}=record
  const primary=passes.filter(p=>p.primary)
  await writeFile(OUT+'/'+(WEBKIT?'webkit':'chrome')+'.json',JSON.stringify({record,workers,errors},null,2))
  console.log('Visitor passes',passes.length,'depth pipelines',formats.length,'early releases',early,'retired',retired)
  assert.deepEqual(errors,[])
  assert.equal(workers.length,1)
  assert.equal(passes.length,6)
  assert.equal(primary.length,3)
  assert.ok(passes.every(p=>p.done)&&primary.every(p=>p.replaced))
  assert.deepEqual(early,[])
  assert.deepEqual(retired.sort(),primary.map(p=>p.id))
  assert.ok(formats.length&&formats.every(Boolean))
}finally{await browser.close()}
