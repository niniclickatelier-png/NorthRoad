// Run on the production preview. Deliberately block the hero car while
// the first cut plays, then test the warm path with the HTTP cache off.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
import {eras} from '../src/intro/timeline.js'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/intro/stream'}=process.env
await mkdir(OUT,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio','--autoplay-policy=document-user-activation-required']})
const page=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true})
page.setDefaultTimeout(150000)
const snap=name=>page.screenshot({path:OUT+'/'+name+'.png'})
const requests=[],errors=[]
page.on('request',r=>{if(/\/(terrain|models|textures)\//.test(r.url()))requests.push(r.url())})
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
const hold=Promise.withResolvers()
let held=false
const info=()=>page.evaluate(()=>({
  time:window.roadIntro?.time,
  skip:document.querySelector('#intro-skip')?.hidden===false,
  ready:window.roadIntro?.ready,
  title:document.querySelector('#screening .supers p')?.textContent,
  done:document.querySelector('#screening progress')?.value,
  problem:document.querySelector('#problem')?.textContent
}))

async function checkReady(){
  await page.waitForFunction(()=>window.roadIntro?.ready||document.querySelector('#problem')?.textContent)
  const state=await info()
  console.log('Ready',state)
  assert.ok(!state.problem&&state.ready&&state.skip)
}

async function controls(){
  const [title,left,right,w,h]=await page.locator('#screening').evaluate(e=>{
    const get=q=>{
      const r=e.querySelector(q).getBoundingClientRect()
      return [r.left,r.right,r.top,r.bottom]
    }
    return [get('.supers'),get('.switches'),get('.arrival'),innerWidth,innerHeight]
  })
  console.log('Bounds',w,h,title.map(Math.round),left.map(Math.round),right.map(Math.round))
  assert.ok(title[0]>=0&&title[1]<=w&&title[3]<left[2])
  assert.ok(left[0]>=0&&left[1]<=right[0]&&right[1]<=w&&right[3]<=h)
}

// Wait for the worker's drawing buffer to rotate as well as the DOM.
async function rotate(width,height){
  await page.setViewportSize({width,height})
  await page.waitForFunction(w=>{
    const canvas=document.querySelector('#screening .plot')
    return canvas?.clientWidth===w&&Math.abs(canvas.width/canvas.height-innerWidth/innerHeight)<.01
  },width,{timeout:8000})
}
const driving=()=>page.waitForFunction(()=>window.endlessRoad?.started&&!endlessRoad.paused&&!window.roadIntro)

try{
  // Routing stays enabled after reload and disables Chromium's HTTP
  // cache. Only the app's versioned Cache Storage can avoid requests.
  await page.route(/\/models\/targa\.glb/,async route=>{
    held=true
    await hold.promise
    await route.continue()
  })
  await page.goto(URL_BASE+'?quality=low',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(t=>window.roadIntro?.time>=t,eras[0].ink+1)
  const before=await info()
  console.log('Vector',before)
  assert.equal(before.title,eras[0].title)
  assert.equal(before.skip,false)
  await controls()
  await snap('cold-vector')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Space')
  await page.waitForFunction(t=>window.roadIntro?.time>=t,eras[1].at+1)
  const pixel=await info()
  console.log('Pixel',pixel)
  assert.equal(held,true)
  assert.equal(pixel.title,eras[1].title)
  assert.ok(pixel.time>before.time&&!pixel.ready&&!pixel.skip&&!pixel.problem&&pixel.done<100)
  await controls()
  await snap('held-pixel')
  await rotate(844,390)
  await controls()
  await snap('held-turn')
  await rotate(320,568)
  hold.resolve()
  await checkReady()
  await controls()
  await snap('ready')
  await page.tap('#intro-skip')
  await driving()
  await snap('drive')

  const cold=new Set(requests)
  assert.ok(cold.size>20)
  await page.waitForFunction(async urls=>{
    const store=await caches.open('longway-media-v1')
    const keys=new Set((await store.keys()).map(k=>k.url))
    return urls.every(u=>keys.has(u))
  },[...cold])
  // An immediate reload during handoff exercises recovery. Wait for a
  // stable drive here so this is an ordinary warm visit with the film.
  await page.waitForFunction(()=>!history.state?.endlessRoadOpening)
  requests.length=0
  await page.reload({waitUntil:'domcontentloaded'})
  await checkReady()
  assert.deepEqual(requests,[])
  await page.keyboard.press('Space')
  await driving()
  await page.waitForFunction(()=>endlessRoad.drive.state.speed>0)
  await page.keyboard.press('i')
  await page.waitForFunction(()=>window.roadIntro?.ready)
  await page.keyboard.press('Escape')
  await driving()
  console.log(cold.size,'cold scene requests',requests.length,'on repeat')
  assert.deepEqual(requests,[])
  assert.deepEqual(errors,[])
  console.log('Passed delayed shell, early skip prevention, rotation, touch skip, warm skip and keyboard replay')
}catch(e){
  console.error(await info().catch(()=>null),errors.slice(0,5))
  throw e
}finally{
  hold.resolve()
  await browser.close()
}
