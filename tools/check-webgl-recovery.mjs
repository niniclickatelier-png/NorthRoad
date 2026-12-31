// Exercise real WebGL contexts and the browser's own loss extension.
// These overrides live only in their isolated Playwright pages.
import {webkit,chromium} from 'playwright'
import {muteSpeakers} from './browser-checks.mjs'
import assert from 'node:assert/strict'

const {URL_BASE='http://127.0.0.1:4192/',CHROME}=process.env
const browser=await (CHROME?chromium.launch({channel:'chrome',args:['--mute-audio']}):webkit.launch())
const p=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true})
const errors=[]
p.setDefaultTimeout(90000)
p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,240))})
p.on('pageerror',e=>errors.push(e.message))
try{
  await muteSpeakers(p,true)
  await p.addInitScript(()=>{
    const q=new URLSearchParams(location.search)
    if(q.has('no-adapter')){
      Object.defineProperty(navigator,'gpu',{value:{requestAdapter:async()=>null}})
      const get=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(type,options,...args){
        if(this.id==='road'&&type==='webgl2'&&options?.antialias)return null
        return get.call(this,type,options,...args)
      }
      return
    }
    delete Navigator.prototype.gpu
    if(q.has('lose-start')&&!sessionStorage.attempt){
      const link=WebGL2RenderingContext.prototype.linkProgram
      WebGL2RenderingContext.prototype.linkProgram=function(program){
        link.call(this,program)
        if(this.canvas.id!=='road'||sessionStorage.attempt)return
        sessionStorage.attempt='1'
        const ext=this.getExtension('WEBGL_lose_context')
        if(!ext)throw Error('WEBGL_lose_context not supported')
        setTimeout(()=>ext.loseContext(),0)
      }
    }
  })
  const visit=args=>p.goto(new URL('?intro=0&rolling&s=240&'+args,URL_BASE).href,{waitUntil:'domcontentloaded'})
  const started=async()=>{
    await p.waitForFunction(()=>window.endlessRoad?.started&&endlessRoad.drive.state.s>245||document.querySelector('#problem')?.textContent)
    assert.equal(await p.locator('#problem').textContent(),'')
    assert.ok(await p.evaluate(()=>endlessRoad.rt.world.renderer.backend.isWebGLBackend))
    assert.deepEqual(errors,[])
  }
  await visit('lose-start')
  await p.locator('#loader.browser-help #retry').waitFor()
  assert.ok(await p.getByRole('button',{name:'Copy link'}).isVisible())
  await p.locator('#retry').click()
  await started()
  console.log('WebGL 2 preflight loss, help and manual retry passed')
  const at=await p.evaluate(()=>{
    const {gl}=endlessRoad.rt.world.renderer.backend
    gl.getExtension('WEBGL_lose_context').loseContext()
    return endlessRoad.drive.state.s
  })
  await p.locator('#recover button').click()
  await p.waitForFunction(s=>window.endlessRoad?.started&&endlessRoad.drive.state.s>s+12,at)
  assert.ok(await p.evaluate(()=>!endlessRoad.rt.world.renderer.backend.gl.getContextAttributes().antialias))
  assert.deepEqual(errors,[])
  console.log('Mid-drive GL loss and single-sample resume at the saved station passed')
  await visit('no-adapter')
  await p.locator('#try-webgl').click()
  await started()
  assert.ok(await p.evaluate(()=>!endlessRoad.rt.world.renderer.backend.gl.getContextAttributes().antialias))
  assert.deepEqual(errors,[])
  console.log('No adapter, opt-in WebGL 2 and rejected multisampling passed with no errors')
}finally{
  if(errors.length)console.log(errors)
  await browser.close()
}
