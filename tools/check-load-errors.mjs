// Faults stay inside this browser context. Serve the production build
// locally and run these checks serially with the other GPU tests.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const {URL_BASE='http://localhost:4180/'}=process.env
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  for(const failure of ['survey','pipeline']){
    const page=await browser.newPage({viewport:{width:1280,height:720}})
    const pages=[]
    page.on('request',r=>{if(r.isNavigationRequest())pages.push(new URL(r.url()).searchParams)})
    page.setDefaultTimeout(300000)
    await page.routeWebSocket(/./,()=>{})
    await page.addInitScript(scenario=>{
      const checked=window.checked={workers:0,submitted:0,after:0,injected:false}
      window.Worker=class extends Worker {
        constructor(...args){super(...args);checked.workers++}
        terminate(){
          if(!this.stopped){this.stopped=true;checked.workers--}
          super.terminate()
        }
      }
      const submit=GPUQueue.prototype.submit
      GPUQueue.prototype.submit=function(commands){
        checked.submitted++
        if(checked.failed)checked.after++
        return submit.call(this,commands)
      }
      if(scenario==='pipeline'){
        // Reject a real pipeline needed by the opening view on Glacier Pass.
        const create=GPUDevice.prototype.createRenderPipelineAsync
        GPUDevice.prototype.createRenderPipelineAsync=function(descriptor){
          if(!checked.injected&&descriptor.label?.startsWith('renderPipeline_')&&
            parseInt(document.querySelector('#loadstatus').textContent)>=68){
            checked.injected=true
            return Promise.reject(new Error('Simulated pipeline failure'))
          }
          return create.call(this,descriptor)
        }
      }
    },failure)
    if(failure==='survey'){
      await page.route(/\/terrain\/packed\/massif\.bin(?:\?|$)/,async route=>{
        // Let uploads start, then interrupt the delta survey.
        await page.waitForFunction(()=>checked.submitted>=10,null,{polling:40})
        await route.fulfill({status:503,contentType:'text/plain',body:'Simulated survey outage'})
      })
    }
    const station=failure==='survey'?9600:12053
    await page.goto(URL_BASE+'?s='+station+'&view=2&quality=high',{waitUntil:'domcontentloaded'})
    // A shader failure triggers one fresh Low document. A broken file
    // must stay on the original load, with no graphics fallback.
    await page.locator('#loader.failed #retry').waitFor()
    assert.equal(pages.length,failure==='pipeline'?2:1)
    const params=pages.at(-1)
    assert.equal(params.get('quality'),failure==='pipeline'?'low':'high')
    assert.equal(params.get('view'),'2')
    assert.equal(params.get('s'),String(station))
    assert.equal(await page.locator('#journal h2').textContent(),failure==='pipeline'?'Graphics unavailable':'Unable to start')
    const result=await page.evaluate(async()=>{
      // Handled startup failures resolve the boot promise after
      // installing the retry UI. Observe that actual transition.
      await window.ready
      checked.failed=!!document.querySelector('#loader.failed #retry:not([hidden])')
      // Wait beyond the normal cover removal deadline. Late arrivals
      // must not paint over the error or keep using the GPU.
      await new Promise(resolve=>setTimeout(resolve,1350))
      return {...checked,started:!!window.longway?.started,
        covered:!!document.querySelector('#loader:not(.dismissed)'),
        message:document.querySelector('#problem').textContent,
        status:document.querySelector('#loadstatus')?.textContent}
    })
    console.log(failure,result)
    assert.ok(result.failed&&result.covered&&!result.started)
    if(failure==='pipeline')assert.ok(result.injected)
    assert.match(result.message,failure==='survey'?/massif/:/compile/)
    assert.equal(result.status,'Unable to start the drive')
    assert.equal(result.workers,0)
    assert.equal(result.after,0)
    await page.close()
  }
}finally{await browser.close()}
