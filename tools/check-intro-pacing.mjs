// Run on a production preview. Chrome throttles the link, including
// workers, while still delivering native incremental XHR progress.
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {boot,captions,eras,length,modern,pullback} from '../src/intro/timeline.js'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/intro/pace',PHONE,SHOTS,
  PROFILES=PHONE?'fast,64,slow,crawl':'fast,64,slow',N=1}=process.env
const profiles={
  fast:[300,12],'64':[64,45],slow:[4,100],crawl:[1.6,100],
  recover:[4,100,20,64],drop:[16,45,7,2],dip:[64,45,3.5,4],blocked:[64,45]
}
const round=n=>Math.round(n*100)/100
const pct=(values,q)=>values.toSorted((a,b)=>a-b)[Math.ceil(values.length*q)-1]
async function run(name,index){
  const [mbps,latency,change,to]=profiles[name]
  const prefix=OUT+'/'+name+'-'+index
  const errors=[],pages=[]
  const hold=Promise.withResolvers()
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio','--autoplay-policy=document-user-activation-required']})
  try{
    const page=await browser.newPage(PHONE?{viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2}:
      {viewport:{width:1440,height:810}})
    await watchGPU(page)
    await muteSpeakers(page,true)
    page.setDefaultTimeout(200000)
    page.on('request',r=>{if(r.isNavigationRequest())pages.push(r.url())})
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('crash',()=>errors.push('Page crashed'))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,450))})
    const cdp=await page.context().newCDPSession(page)
    const link=rate=>cdp.send('Network.emulateNetworkConditions',{
      offline:false,latency,downloadThroughput:rate*125000,uploadThroughput:1e6
    })
    await cdp.send('Network.enable')
    await link(mbps)
    if(name==='blocked')await page.route(/\/needles\.bin/,async route=>{
      await hold.promise
      await route.continue()
    })
    await page.addInitScript(()=>{
      const now=()=>Math.round(performance.now())/1000
      const report=window.projection={ticks:[],cards:[],starts:0,exposures:0}
      const send=Worker.prototype.postMessage
      Worker.prototype.postMessage=function(msg,...args){
        if(msg?.ticket&&msg.motion!=null&&!msg.hold){
          report.exposures++
          if(msg.motion!==report.last)report.moved=now()
          if(msg.motion<report.last||now()-report.moved>.5)report.frozen=true
          report.last=msg.motion
        }
        return send.call(this,msg,...args)
      }
      let previous=-1,next=0,first
      function sample(){
        const t=now(),film=window.roadIntro,el=document.querySelector('#screening')
        if(film&&el){
          if(first!==film){first=film;report.starts++}
          report.begin??=t
          if(film.time<previous)report.rewind=true
          previous=film.time
          const skip=el.querySelector('#intro-skip'),progress=el.querySelector('progress').value
          if(film.ready===skip.hidden||film.ready&&progress<100)report.unsafe=true
          if(film.ready)report.ready??=t
          if(Number.isFinite(film.frame))report.prepared??=t
          if(el.classList.contains('live'))report.live??=t
          if(el.classList.contains('cabin'))report.cabin??=t
          const card=el.querySelector('.supers')
          if(+card.style.opacity>.9){
            const title=card.querySelector('p').textContent
            if(report.cards.at(-1)?.title!==title)report.cards.push({title,start:t})
            report.cards.at(-1).end=t
          }
          if(t>=next&&el.classList.contains('visible')){
            next=t+.25
            const eta=el.querySelector('.eta'),bounds=eta.getBoundingClientRect()
            if(bounds.width===0||bounds.left<0||bounds.right>innerWidth||bounds.bottom>innerHeight||
              getComputedStyle(eta).visibility!=='visible')report.hidden=true
            report.ticks.push({t,time:film.time,progress,remaining:film.remaining,text:eta.textContent})
          }
        }else if(window.endlessRoad?.started){
          report.end=t
          report.cockpit=endlessRoad.drive.state.cockpit
          return
        }
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    await page.goto(URL_BASE,{waitUntil:'domcontentloaded'})
    if(change){
      await page.waitForFunction(s=>performance.now()>=s*1000,change)
      await link(to)
    }
    if(SHOTS){
      const shot=step=>page.screenshot({path:prefix+'-'+step+'.jpg',quality:90,scale:'css'})
      await page.waitForFunction(()=>projection.ticks.length>=4)
      await shot('estimate')
      await page.waitForFunction(()=>projection.ready&&roadIntro.time>=21)
      await shot('skip')
    }
    if(name==='blocked'){
      // The first view works but the live shot has no survey. Inspect
      // the actual road pixels, excluding the caption and countdown.
      await page.waitForFunction(()=>roadIntro.ready&&roadIntro.remaining==null)
      await page.waitForFunction(()=>projection.ticks.filter(p=>p.remaining==null).length>=16)
      const {width,height}=page.viewportSize()
      const clip={x:0,y:Math.round(.4*height),width,height:Math.round(.36*height)}
      const before=await page.screenshot({clip})
      const t=await page.evaluate(()=>roadIntro.time)
      await page.waitForFunction(t=>performance.now()>=t+1700,await page.evaluate(()=>performance.now()))
      const after=await page.screenshot({clip})
      assert.ok(!before.equals(after),'Road stopped while waiting for the lake')
      assert.ok(await page.evaluate(t=>roadIntro.time-t<.02&&roadIntro.ready,t))
      hold.resolve()
    }
    if(SHOTS){
      await page.waitForFunction(t=>roadIntro.time>=t,pullback+1.3)
      await page.screenshot({path:prefix+'-phone.jpg',quality:90,scale:'css'})
    }
    await page.waitForFunction(()=>projection.end||document.querySelector('#problem')?.textContent||document.querySelector('#recover')?.open)
    const rec=await page.evaluate(()=>window.projection)
    const {begin,ready,prepared,live,cabin,end,ticks,cards}=rec
    const timed=ticks.filter(p=>p.t>begin+6&&p.remaining!=null)
    const delta=timed.map(p=>Math.abs(p.t+p.remaining-end))
    const summary={name,index,mbps,latency,begin,ready,prepared,live,cabin,end,
      median:round(pct(delta,.5)),p95:round(pct(delta,.95)),max:round(pct(delta,1))}
    console.log(JSON.stringify(summary))
    await writeFile(prefix+'.json',JSON.stringify({summary,rec,errors,pages},null,2))
    assert.deepEqual(errors,[])
    assert.equal(pages.length,1)
    assert.equal(rec.starts,1)
    assert.ok(!rec.rewind&&!rec.unsafe&&!rec.hidden)
    assert.ok(rec.exposures>50&&!rec.frozen)
    assert.ok(ready<=prepared&&prepared<=live&&live<cabin&&cabin<end&&rec.cockpit)
    assert.deepEqual(cards.map(c=>c.title),captions.map(c=>c.title))
    assert.ok(cards.every((c,i)=>c.end-c.start>=(captions[i].number?1.15:2.8)))
    assert.ok(live-begin>boot&&Math.abs((end-live)-(length-modern))<1)
    assert.ok(timed.length>80)
    for(const p of timed)assert.equal(p.text,'~'+Math.max(1,Math.round(p.remaining))+'s left')
    assert.ok(timed.slice(-30).every(p=>Math.abs(p.t+p.remaining-end)<1))
    if(name==='fast'||name==='64'||name==='recover'){
      assert.ok(end<=60,'Normal connection exceeded one minute')
      if(!change)assert.ok(summary.p95<2)
    }
    if(name==='slow'||name==='crawl'){
      assert.ok(end>length)
      // Compact phone assets can finish in ~45 s at 4 Mbps. Scale the
      // expected spacing by the actual wait, excluding disk and ignition.
      // Check every era so a single long hold cannot pass for pacing.
      const scale=(prepared-begin-eras[0].ink)/(modern-eras[0].ink)
      for(let i=1;i<eras.length;i++){
        const expected=(captions[i+1].at-captions[i].at)*scale
        const span=cards[i+1].start-cards[i].start
        assert.ok(span>expected*.7&&span<expected*1.4,
          `${captions[i].title} lasted ${round(span)} s, expected about ${round(expected)} s`)
      }
      // Keep a long-transfer check on both devices. The phone's 1.6 Mbps
      // profile downloads about as long as the full survey at 4 Mbps.
      if(!PHONE||name==='crawl')assert.ok(cards[4].start-cards[1].start>21)
      assert.ok(live-prepared<3,'Live shot waited after a slow transfer')
      assert.ok(summary.p95<10,'Drifting forecast')
    }
    if(change){
      const before=ticks.findLast(p=>p.t<change)??ticks[0]
      const after=timed.find(p=>p.t>=change+15)
      // Changing a Chrome link can release a burst of in-flight bytes.
      // Check against the measured finish, including when the remaining
      // transfer lengthens a nearly complete load by only a few seconds.
      const error=p=>end-(p.t+p.remaining)
      assert.ok(error(before)*Math.sign(mbps-to)>(name==='dip'?2:10),'Insufficient change in load time')
      assert.ok(Math.abs(error(after))<.5*Math.abs(error(before)),'Forecast did not converge')
      if(name==='drop'){
        const settled=timed.find(p=>p.t>=change+10)
        assert.ok(Math.abs(error(settled))<12,'Queued data hid the sustained slowdown')
      }
    }
  }finally{hold.resolve();await browser.close()}
}
await mkdir(OUT,{recursive:true})
for(let i=1;i<=Number(N);i++)for(const name of PROFILES.split(','))await run(name,i)
