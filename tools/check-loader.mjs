// Run against the production build. Use real WebGPU and Web Audio, but
// mute the speaker output. Only one GPU client runs at a time.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium,webkit} from 'playwright'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/loading',ONLY='',THROTTLE='',WEBKIT=''}=process.env
await mkdir(OUT,{recursive:true})
const media=/\/(terrain|models|textures|sound)\//

for(const mobile of WEBKIT?[true]:[false,true]){
  const name=WEBKIT?'webkit':mobile?'mobile':'desktop'
  if(ONLY&&ONLY!==name)continue
  const policy=mobile?'document-user-activation-required':'no-user-gesture-required'
  const browser=WEBKIT?await webkit.launch():
    await chromium.launch({channel:'chrome',args:['--mute-audio','--autoplay-policy='+policy]})
  try{
    const page=await browser.newPage(mobile?
      {viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true}:
      {viewport:{width:1440,height:900}})
    // The route journal and radio are the reduced-motion version of the loader.
    await page.emulateMedia({reducedMotion:'reduce'})
    const errors=[],requests=[]
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
    page.on('pageerror',e=>errors.push(e.stack))
    page.on('request',r=>{if(media.test(r.url()))requests.push(r.url())})
    page.setDefaultTimeout(240000)
    await watchGPU(page)
    if(WEBKIT)await muteSpeakers(page,true)
    await page.addInitScript(()=>{
      const songs=window.songs=[],trace=window.trace=[]
      const start=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(...args){
        if(!this.loop&&this.buffer?.duration>30)songs.push(this)
        return start.apply(this,args)
      }
      document.addEventListener('DOMContentLoaded',()=>{
        const root=document.querySelector('#loader')
        const read=selector=>root.querySelector(selector).textContent
        new MutationObserver(()=>{
          trace.push([Math.round(performance.now()),parseInt(read('#percent')),read('#loadstatus'),read('#load-detail'),read('#eta')])
        }).observe(root.querySelector('#readout'),{subtree:true,childList:true})
      })
    })
    const shot=tag=>page.screenshot({path:OUT+'/'+name+'-'+tag+'.jpg',quality:92,scale:'css'})
    const tap=id=>mobile?page.locator(id).tap():page.locator(id).click()
    const pauseRadio=async()=>{
      await tap('#listen')
      await page.waitForFunction(()=>songs[0].context.state==='suspended')
      assert.equal(await page.locator('#listen').getAttribute('aria-pressed'),'false')
    }
    const ready=async()=>{
      await page.waitForFunction(()=>window.longway?.started||document.querySelector('#problem').textContent)
      assert.equal(await page.locator('#problem').textContent(),'')
      // Cross several 12 m road updates. A failed GPU timer can show
      // up after the first successful frame when the next page arrives.
      await page.waitForFunction(()=>!document.querySelector('#loader')&&longway.drive.state.travel>38||document.querySelector('#problem').textContent)
      assert.equal(await page.locator('#problem').textContent(),'')
    }
    const cdp=WEBKIT?null:await page.context().newCDPSession(page)
    if(+THROTTLE&&cdp){
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:70,downloadThroughput:+THROTTLE*1e6,uploadThroughput:1e6})
    }
    // Hold one file to exercise the controls even on very fast machines.
    const gate=Promise.withResolvers()
    await page.route(/\/models\/targa\.glb/,async route=>{
      await gate.promise
      await route.continue()
    },{times:1})
    try{
      await page.goto(URL_BASE,{waitUntil:'domcontentloaded'})
      await page.locator('#ui').waitFor({state:'attached'})
      assert.ok(await page.locator('#ui').evaluate(ui=>ui.inert))
      assert.equal(await page.locator('#picture select').inputValue(),mobile?'low':'high')
      if(mobile){
        assert.equal(await page.locator('#listen').getAttribute('aria-pressed'),'false')
        assert.equal(requests.filter(url=>url.includes('/sound/')).length,0)
        await tap('#listen')
      }
      await page.waitForFunction(()=>window.songs.length===1)
      assert.equal(await page.locator('#listen span').textContent(),'First Light')
      await pauseRadio()
      await tap('#listen')
      await page.waitForFunction(()=>songs[0].context.state==='running')
      assert.equal(await page.evaluate(()=>songs.length),1)
      await page.locator('#picture select').selectOption('medium')
      await tap('#next-note')
      assert.equal(await page.locator('#journal h2').textContent(),'Lake Pūkaki')
      if(mobile&&cdp){
        for(const [type,x] of [['touchStart',290],['touchMove',160],['touchEnd',0]]){
          await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:250}]:[]})
        }
      }else await page.keyboard.press('ArrowRight')
      assert.equal(await page.locator('#journal h2').textContent(),'Glacier Pass')
      await tap('#stills button:first-child')
      await page.waitForTimeout(800)
      assert.ok(await page.locator('#loader').evaluate(e=>e.scrollHeight===e.clientHeight&&e.scrollWidth===e.clientWidth))
      await shot('assets')
      gate.resolve()
      await page.waitForFunction(()=>parseInt(document.querySelector('#percent').textContent)>=68)
      console.log(name,'in preflight',await page.locator('#readout').innerText())
      if(mobile){
        await page.locator('#picture select').selectOption('low')
        await tap('#tune-next')
        await page.waitForFunction(()=>window.songs.length===2)
      }
      await tap('#previous-note')
      assert.equal(await page.locator('#journal h2').textContent(),'West Coast')
      await page.waitForTimeout(800)
      await shot('warmup')
      await ready()
      const stats=await page.evaluate(()=>{
        const {sound,drive,rt,loadingMs,quality}=longway
        return {track:sound.title,enabled:sound.enabled,running:sound.ctx?.state,elapsed:sound.ctx?.currentTime-sound.live?.since,
          same:sound.live?.source===songs.at(-1),songs:songs.length,quality,cube:rt.world.cube.width,
          started:longway.started,frames:rt.profile.frame,s:drive.state.s,loadingMs}
      })
      console.log(name,stats)
      assert.ok(stats.enabled&&stats.same&&stats.running==='running'&&stats.elapsed>0)
      assert.equal(stats.songs,mobile?2:1)
      assert.equal(stats.track,mobile?'Slow Water':'First Light')
      assert.equal(stats.cube,mobile?128:384)
      assert.equal(stats.quality,mobile?'low':'medium')
      assert.ok(stats.s>0&&stats.s<5400&&stats.frames>7)
      const trace=await page.evaluate(()=>window.trace)
      await writeFile(OUT+'/'+name+'-trace.json',JSON.stringify(trace))
      assert.ok(trace.every((row,i)=>!i||row[1]>=trace[i-1][1]))
      assert.equal(trace.at(-1)[1],100)
      for(const phase of ['WebGPU','terrain & 912','Streaming','reflection probes','shaders','warmup','first frame']){
        assert.ok(trace.some(row=>row[2].includes(phase)),'Missing phase '+phase)
      }
      assert.ok(!trace.some(row=>row[2].includes('mirror')),'Exterior launch warmed the cabin')
      assert.ok(trace.some(row=>row[4].startsWith('~')))
      assert.ok(trace.some(row=>row[4]==='Almost ready'))
      await shot('driving')
      if(mobile){
        // Ignition and the pull-away can outlast the initial touch hint.
        if(!await page.locator('#ui').evaluate(ui=>ui.classList.contains('visible')))await tap('#road')
        await tap('#music')
        await page.waitForFunction(()=>!endlessRoad.sound.radio&&!endlessRoad.sound.live)
        await tap('#music')
        await page.waitForFunction(()=>endlessRoad.sound.radio&&endlessRoad.sound.live)
        await tap('#sound')
      }else await page.keyboard.press('m')
      await page.waitForFunction(()=>!longway.sound.enabled&&longway.sound.ctx.state==='suspended')
      await page.evaluate(()=>longway.detail)
      const cold=requests.length
      if(!mobile){
        // Disable the normal HTTP cache so only Cache Storage can
        // satisfy the repeat visit, including an explicit radio request.
        await page.waitForFunction(async n=>(await(await caches.open('longway-media-v1')).keys()).length===n,cold,{timeout:10000})
        const entries=await page.evaluate(async()=>(await(await caches.open('longway-media-v1')).keys()).map(r=>r.url))
        assert.ok(entries.every(url=>media.test(url)&&/\/media\/[a-f0-9]{16}\//.test(url)))
        assert.deepEqual(entries.sort(),requests.sort())
        await page.evaluate(async()=>{
          const cache=await caches.open('longway-media-v1')
          await cache.put('/terrain/obsolete.bin?v=1',new Response('expired'))
        })
        await cdp.send('Network.setCacheDisabled',{cacheDisabled:true})
        requests.length=0
        await page.reload({waitUntil:'domcontentloaded'})
        await page.locator('#ui').waitFor({state:'attached'})
        assert.equal(await page.locator('#picture select').inputValue(),'medium')
        assert.equal(await page.locator('#listen').getAttribute('aria-pressed'),'false')
        await tap('#listen')
        await page.waitForFunction(()=>songs[0]?.context.state==='running')
        await pauseRadio()
        await ready()
        await page.evaluate(()=>longway.detail)
        assert.equal(await page.evaluate(()=>longway.sound.enabled),false)
        assert.equal(await page.evaluate(async()=>!!await caches.match('/terrain/obsolete.bin?v=1')),false)
        assert.deepEqual(requests,[])
        console.log('Repeat visit',entries.length,'media files cached, no media requests, obsolete entry pruned, mute retained')
      }
      assert.deepEqual(errors,[])
      console.log(name,cold,'cold media requests, no console or page errors')
    }catch(error){
      gate.resolve()
      console.log(name,errors,await page.locator('body').innerText({timeout:4000}).catch(()=>''),requests.length)
      await shot('error').catch(()=>{})
      throw error
    }
  }finally{await browser.close()}
}
