// Test a keyboard launch and a running quality change on a cabin cut.
// Unlike a paused still, this can skip an entire reflection cycle.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {watchGPU} from './browser-checks.mjs'
import {pixels} from '../src/cadence.js'

const {W=1920,URL_BASE='http://localhost:4178/'}=process.env
const width=Number(W),height=Math.round(width*9/16)
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width:width-32,height:height-18}})
  await watchGPU(page)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.routeWebSocket(/./,()=>{})
  page.setDefaultTimeout(300000)
  // Hold a real WebGPU pipeline, with its actual layout and targets,
  // until a resize has crossed the usual resize debounce boundary.
  await page.addInitScript(()=>{
    const gate=Promise.withResolvers()
    const startup=window.startup={waiting:false,release:gate.resolve,pending:0,steps:[],labels:[]}
    const proto=GPUDevice.prototype,create=proto.createRenderPipelineAsync
    proto.createRenderPipelineAsync=async function(descriptor){
      startup.pending++
      const hold=!startup.waiting
      startup.waiting=true
      try{
        const pipeline=await create.call(this,descriptor)
        if(hold)await gate.promise
        return pipeline
      }finally{startup.pending--}
    }
    document.addEventListener('DOMContentLoaded',()=>{
      const meter=document.querySelector('#loadstatus')
      new MutationObserver(()=>{
        const p=parseInt(meter.textContent)
        if(Number.isFinite(p))startup.steps.push(p)
        startup.labels.push(meter.textContent)
        if(p===100)startup.needed=startup.pending
      }).observe(meter,{childList:true})
    })
  })
  // Hold just one mandatory asset while testing focus on a fast reload.
  const gate=Promise.withResolvers()
  await page.route(/\/models\/targa\.glb(?:\?|$)/,async request=>{
    await gate.promise
    await request.continue()
  })
  await page.goto(URL_BASE+'?s=6110&view=2&quality=high',{waitUntil:'domcontentloaded'})
  await page.locator('#ui').waitFor({state:'attached'})
  await page.keyboard.press('Tab')
  const early=await page.evaluate(()=>document.activeElement.closest('#ui')!==null)
  gate.resolve()
  await page.waitForFunction(()=>startup.waiting||window.longway||document.querySelector('#problem').textContent)
  await page.setViewportSize({width,height})
  const hidden=await page.evaluate(async()=>{
    await new Promise(resolve=>setTimeout(resolve,220))
    const covered=!!document.querySelector('#loader:not(.dismissed)')&&!window.longway&&startup.pending>0
    startup.release()
    return covered
  })
  assert.ok(hidden,'Displayed a frame while a pipeline was pending')
  await page.evaluate(()=>window.ready)
  await page.waitForFunction(()=>!document.querySelector('#loader'))
  const {steps,labels,pending,w,h}=await page.evaluate(()=>({
    steps:startup.steps,labels:startup.labels,pending:startup.needed,w:longway.rt.profile.width,h:longway.rt.profile.height
  }))
  assert.equal(pending,0)
  assert.ok(labels.some(label=>label.includes('rear-view mirror')))
  assert.ok(labels.some(label=>label.includes('wing mirror')))
  assert.equal(steps.at(-1),100)
  assert.ok(steps.every((step,i)=>i===0||step>=steps[i-1]),'Load progress moved backwards')
  const expected=pixels(width,height,1,'high')
  assert.deepEqual([w,h],[expected.width,expected.height])
  await page.keyboard.press('Tab')
  const active=await page.evaluate(()=>document.activeElement.closest('#ui')!==null)
  const changes=await page.evaluate(async ()=>{
    const {rt}=longway,{world}=rt
    const logs=[]
    const draw=rt.render,reflect=world.reflect
    try{
      for(const quality of ['low','medium','high']){
        const trace=[],frame=Promise.withResolvers()
        const edge=world.cube.width
        world.reflect=(face=-1)=>{
          trace.push(face)
          return reflect(face)
        }
        rt.render=(...args)=>{
          rt.render=draw
          const result=draw(...args)
          world.reflect=reflect
          logs.push({quality,edge,next:world.cube.width,cut:args[3],cockpit:!!args[1].cockpit,faces:trace})
          result.then(frame.resolve,frame.reject)
          return result
        }
        longway.preset(quality)
        await frame.promise
      }
      return logs
    }finally{
      rt.render=draw
      world.reflect=reflect
    }
  })
  console.log({early,hidden,steps:steps.length,w,h,active,changes,errors})
  assert.equal(early,false)
  assert.ok(active)
  assert.deepEqual(changes.map(c=>c.next),[256,384,512])
  for(const change of changes){
    assert.ok(change.cut&&change.cockpit)
    assert.ok(change.faces.includes(-1),'First '+change.quality+' exposure lacks a full reflection')
  }
  assert.equal(errors.length,0,errors[0])
}finally{await browser.close()}
