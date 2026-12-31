// Count distinct pictures in the browser's composited output. Capturing
// adds work, so use the same viewport and machine when comparing runs.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {eras,modern} from '../src/intro/timeline.js'

const {URL_BASE='http://127.0.0.1:4192/',W=1920,H=Math.round(W*9/16)}=process.env
const local=process.argv.includes('--local'),quick=process.argv.includes('--quick')
const listen=process.argv.includes('--sound')
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width:+W,height:+H}})
  page.setDefaultTimeout(120000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  if(local)await page.addInitScript(()=>{
    delete HTMLCanvasElement.prototype.transferControlToOffscreen
  })
  await page.goto(URL_BASE+'?rehearse&quality=high',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.roadIntro?.ready)
  const speaker=page.locator('#intro-audio')
  if(await speaker.getAttribute('aria-pressed')!==String(listen))await page.keyboard.press('m')
  await page.waitForFunction(on=>document.querySelector('#intro-audio').getAttribute('aria-pressed')===String(on),listen)
  // No caption fades, progress changes or button hovers may masquerade
  // as moving pictures. Warm both renderers before starting the sample.
  await page.addStyleTag({content:'#screening .supers,#screening .foot{display:none!important}'})
  await page.evaluate(async ([live,wire])=>{
    await roadIntro.seek(live)
    await roadIntro.seek(wire)
  },[modern,eras[3].at+3])
  const session=await page.context().newCDPSession(page)
  const timestamps=[]
  let previous
  session.on('Page.screencastFrame',({data,metadata,sessionId})=>{
    session.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
    if(previous!==data)timestamps.push(metadata.timestamp*1000)
    previous=data
  })
  await session.send('Page.startScreencast',{format:'jpeg',quality:66,maxWidth:480,maxHeight:270})
  for(const [i,era] of eras.entries()){
    if(quick&&![1,3,6].includes(i))continue
    const at=era.at+(i?1:2.5)
    const start=await page.evaluate(async t=>{
      await roadIntro.seek(t)
      roadIntro.play()
      return performance.timeOrigin+performance.now()
    },at)
    const end=(eras[i+1]?.at??modern)-.5
    await page.waitForFunction(t=>roadIntro.time>=t,end)
    // Leave out surface changes and the tail of the DevTools buffer.
    const a=start+750,b=start+(end-at)*1000-350
    const sample=timestamps.filter(t=>t>=a&&t<b)
    const gaps=sample.slice(1).map((t,j)=>t-sample[j]).sort((x,y)=>x-y)
    const percentile=p=>Math.round(gaps[Math.floor(p*gaps.length)])
    const rate=sample.length*1000/(b-a)
    console.log(era.year,rate.toFixed(2),'distinct fps, median and p95 ms',percentile(.5),percentile(.95))
    assert.ok(sample.length>6,'Missing motion in '+era.year)
  }
  await session.send('Page.stopScreencast')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
