// Serve the production build locally. Hold every script and stylesheet
// to verify that the green prompt and block cursor are in the HTML.
import {chromium} from 'playwright'
import sharp from 'sharp'
import assert from 'node:assert/strict'
import {wantsIntro} from '../src/intro/timeline.js'

const {URL_BASE='http://127.0.0.1:4192/'}=process.env
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  // The first paint must agree with the loader on deep links and on
  // reduced-motion devices, including explicit overrides and replays.
  const routes=await browser.newPage()
  await routes.route(/\.(js|css)(\?|$)/,route=>route.abort())
  for(const reduced of [true,false]){
    await routes.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'})
    for(const query of ['','s=99','view=2','paused','debug','clean','intro=0','intro=1&s=1','rehearse&intro=0','lab','film']){
      await routes.goto(URL_BASE+'?'+query,{waitUntil:'domcontentloaded'})
      const p=new URLSearchParams(query)
      const expected=p.has('lab')||p.has('film')?'lab':wantsIntro(p,reduced)?'':'still'
      assert.equal(await routes.evaluate(()=>document.documentElement.className),expected,query)
    }
  }
  await routes.close()
  for(const [latency,kbps] of [[150,1600],[300,600],[450,400]]){
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
    const session=await page.context().newCDPSession(page)
    await session.send('Network.enable')
    await session.send('Network.setCacheDisabled',{cacheDisabled:true})
    await session.send('Network.emulateNetworkConditions',{
      offline:false,latency,downloadThroughput:kbps*125,uploadThroughput:100*125
    })
    const hold=Promise.withResolvers()
    try{
      await page.route(/\.(js|css)(\?|$)/,async route=>{
        await hold.promise
        await route.abort()
      })
      await page.goto(URL_BASE,{waitUntil:'commit'})
      await page.waitForFunction(()=>performance.getEntriesByName('first-paint').length,null,{timeout:6000})
      const paint=await page.evaluate(()=>performance.getEntriesByName('first-paint')[0].startTime)
      const pixels=await sharp(await page.screenshot()).removeAlpha().raw().toBuffer()
      // At 390 px the 144 columns on the screen span 312 px. The
      // pointer sits in the fifth cell, after the drive letter and path.
      const lit=(x,y)=>{
        const i=(390*y+x)*3
        return pixels[i+1]>183&&pixels[i+1]>pixels[i]+40
      }
      console.log({latency,kbps,paint:Math.round(paint)})
      for(const x of [43,56,70,79,96]){
        let bright=0
        for(let j=366;j<383;j++)for(let k=x-4;k<=x+4;k++)if(lit(k,j))bright++
        assert.ok(bright>12,'Missing prompt cell at '+x)
      }
      assert.ok(lit(96,380),'Missing cursor')
      assert.ok(pixels[(422*390+195)*3+1]<60,'White dot appeared before 1976')
      assert.ok(paint<1000,'First paint exceeded one second')
    }finally{
      hold.resolve()
      await page.close()
    }
  }
}finally{await browser.close()}
