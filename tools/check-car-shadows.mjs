// Run against a production preview. A touch viewport alone won't reproduce
// Three's Android comparison-sampler fallback. Use a real Android user agent
// and compile the actual coachwork and paint pipelines on a fresh page per tier.
import {chromium,devices,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'

const {URL_BASE='http://127.0.0.1:4192/',PROFILE='android',ONLY,OUT}=process.env
const profiles={android:devices['Pixel 10 Pro'],iphone:devices['iPhone 15'],desktop:{viewport:{width:1366,height:768}}}
assert.ok(profiles[PROFILE])
const browser=await (PROFILE==='iphone'?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
async function drive(quality){
  const context=await browser.newContext(profiles[PROFILE])
  const page=await context.newPage()
  page.setDefaultTimeout(120000)
  const errors=[],pages=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))})
  page.on('framenavigated',f=>{if(f===page.mainFrame())pages.push(f.url())})
  await watchGPU(page)
  await muteSpeakers(page,true)
  await page.addInitScript(()=>{
    const create=GPUDevice.prototype.createShaderModule
    window.carShaders=[]
    GPUDevice.prototype.createShaderModule=function(descriptor){
      const module=create.call(this,descriptor)
      // The tunnel lights have a separate 2D silhouette named coachShadow.
      if(!/\bfn\s+(coachLight|chaseLight)\b/.test(descriptor.code))return module
      const names=[...descriptor.code.matchAll(/\bfn\s+(coachLight|coachShadow|ridgeAtCar|chaseLight)\s*\(/g)].map(m=>m[1])
      if(names.length)carShaders.push(module.getCompilationInfo().then(info=>({
        names,errors:info.messages.filter(m=>m.type==='error').map(m=>m.message)
      })))
      return module
    }
  })
  try{
    const url=new URL(URL_BASE)
    for(const [k,v] of Object.entries({quality,intro:0,rolling:1}))url.searchParams.set(k,v)
    const response=await page.goto(url.href,{waitUntil:'domcontentloaded'})
    assert.equal(response.status(),200)
    await page.waitForFunction(()=>document.querySelector('#problem')?.textContent||document.querySelector('#recover')?.open||
      (window.endlessRoad?.started&&!document.querySelector('#loader')&&endlessRoad.drive.state.travel>30))
    const result=await page.evaluate(async()=>{
      const shaders=await Promise.all(carShaders)
      return {quality:window.endlessRoad?.quality,driven:window.endlessRoad?.drive.state.travel,
        modules:shaders.length,names:[...new Set(shaders.flatMap(s=>s.names))],
        diagnostics:[...new Set(shaders.flatMap(s=>s.errors))],problem:document.querySelector('#problem')?.textContent}
    })
    console.log(PROFILE,browser.version(),quality,result)
    if(OUT)await page.screenshot({path:OUT+'/'+PROFILE+'-'+quality+'.jpg',quality:90,scale:'css'})
    assert.deepEqual(result.diagnostics,[])
    assert.ok(!result.problem,result.problem)
    assert.ok(result.driven>30,'The drive did not start')
    assert.equal(result.quality,quality)
    assert.equal(pages.length,1,'Unexpected graphics restart')
    for(const name of PROFILE==='desktop'?['chaseLight']:['coachLight','coachShadow','ridgeAtCar','chaseLight']){
      assert.ok(result.names.includes(name),'Did not compile '+name)
    }
    assert.deepEqual(errors,[])
  }finally{await context.close()}
}
try{
  for(const quality of ONLY?[ONLY]:['low','medium','high'])await drive(quality)
}finally{await browser.close()}
