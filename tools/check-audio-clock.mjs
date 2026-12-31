// Check the optional Web Audio timing input in an actual game. The
// speaker output stays muted at the browser, including the fallback run.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const {URL_BASE='http://localhost:4178/'}=process.env
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio','--autoplay-policy=document-user-activation-required']})
try{
  for(const unsupported of [false,true]){
    const page=await browser.newPage({viewport:{width:1920,height:1080}})
    page.setDefaultTimeout(130000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.addInitScript(disabled=>{
      const stats=window.mixClock={created:0,count:0,errors:0}
      if(disabled){
        Object.defineProperty(AudioContext.prototype,'audioWorklet',{get:()=>undefined})
        Object.defineProperty(globalThis,'SharedArrayBuffer',{value:undefined})
        return
      }
      window.AudioWorkletNode=class extends AudioWorkletNode{
        constructor(ctx,name,options){
          super(ctx,name,options)
          if(name!=='longway-drive-clock')return
          stats.created++
          stats.outputs=this.numberOfOutputs
          this.addEventListener('processorerror',()=>stats.errors++)
          this.port.addEventListener('message',()=>stats.count++)
        }
      }
    },unsupported)
    await page.goto(URL_BASE+'?s=17680')
    await page.waitForFunction(()=>window.longway?.started)
    const key=k=>page.keyboard.press(k)
    const read=()=>page.evaluate(()=>{
      const {ctx,enabled}=longway.sound
      return {...mixClock,t:ctx?.currentTime,state:ctx?.state,enabled,s:longway.drive.state.s,frame:longway.rt.profile.frame}
    })
    const cold=await read()
    assert.equal(cold.created,0)
    assert.equal(cold.state,undefined)
    await key('m')
    await page.waitForFunction(noClock=>longway.sound.ctx?.state==='running'&&
      (noClock||mixClock.count>=25),unsupported)
    const a=await read()
    await page.waitForFunction(t=>longway.sound.ctx.currentTime-t>=2.5,a.t)
    const b=await read()
    assert.ok(b.s>a.s+16&&b.frame>a.frame+15)
    const rate=(b.count-a.count)/(b.t-a.t)
    if(!unsupported){
      assert.equal(b.outputs,0)
      assert.ok(Math.abs(rate-120)<10,JSON.stringify({rate,a,b}))
    }
    await key('Space')
    await page.waitForFunction(()=>longway.settled&&longway.sound.ctx.state==='suspended')
    const paused=await read()
    await page.waitForTimeout(300)
    const quiet=await read()
    assert.equal(quiet.s,paused.s)
    assert.equal(quiet.count,paused.count)
    await key('Space')
    await page.waitForFunction(s=>longway.drive.state.s>s+6&&longway.sound.ctx.state==='running',quiet.s)
    const resumed=await read()
    if(!unsupported)assert.ok(resumed.count>quiet.count)
    await key('m')
    await page.waitForFunction(()=>!longway.sound.enabled&&longway.sound.ctx.state==='suspended')
    const muted=await read()
    await page.waitForFunction(s=>longway.drive.state.s>s+12,muted.s)
    const rolling=await read()
    assert.equal(rolling.count,muted.count)
    await key('m')
    await page.waitForFunction(t=>longway.sound.enabled&&longway.sound.ctx.currentTime>t+.5,rolling.t)
    const final=await read()
    assert.equal(final.created,unsupported?0:1)
    if(!unsupported)assert.ok(final.count>rolling.count)
    assert.equal(final.errors,0)
    assert.deepEqual(errors,[])
    console.log(unsupported?'Without audio clock':'Audio clock',rate.toFixed(1),'Hz, pause, mute and resume passed')
    await page.close()
  }
}finally{await browser.close()}
