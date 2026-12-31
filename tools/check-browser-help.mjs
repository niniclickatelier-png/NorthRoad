// Run on a production build. Only the missing-API cases suppress WebGPU.
// Intercept the external scheme so this check cannot launch another app.
import {webkit} from 'playwright'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'

const {URL_BASE='http://127.0.0.1:4192/',OUT}=process.env
if(OUT)await mkdir(OUT,{recursive:true})
const mac='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) '
const ipad=mac+'Version/27.0 Safari/605.1.15'
const phone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Telegram/12.0'
const browser=await webkit.launch()
async function check(mode,userAgent,width,height){
  const page=await browser.newPage({userAgent,hasTouch:true,isMobile:true,deviceScaleFactor:2,viewport:{width,height}})
  const errors=[],media=[],navigations=[]
  const snap=name=>OUT&&page.screenshot({path:OUT+'/'+name+'.jpg',quality:93,scale:'css'})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350))})
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  page.on('framenavigated',f=>{if(f===page.mainFrame())navigations.push(f.url())})
  page.on('request',r=>{if(/\/(models|terrain|textures|sound|assets\/game-)/.test(r.url()))media.push(r.url())})
  await page.addInitScript(mode=>{
    Object.defineProperty(navigator,'maxTouchPoints',{value:5})
    // A trackpad should never opt a tablet into desktop graphics budgets.
    const media=window.matchMedia.bind(window)
    window.matchMedia=q=>q==='(pointer: coarse)'?{matches:false}:media(q)
    if(mode==='drive')return
    Object.defineProperty(navigator,'gpu',{value:undefined})
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      if(this.id==='road'&&type==='webgl2')return null
      return get.call(this,type,...args)
    }
    if(mode==='old')Object.defineProperty(Promise,'withResolvers',{value:undefined})
    window.copies=[]
    Object.defineProperty(navigator,'clipboard',{value:{async writeText(url){
      if(window.deny)throw new DOMException('Clipboard blocked','NotAllowedError')
      copies.push(url)
    }}})
    document.addEventListener('click',e=>{if(e.target.closest('#open-safari'))e.preventDefault()})
  },mode)
  try{
    if(mode==='drive'){
      await watchGPU(page)
      await muteSpeakers(page,true)
      await page.goto(new URL('?intro=0&rolling',URL_BASE).href,{waitUntil:'domcontentloaded'})
      await page.waitForFunction(()=>document.querySelector('#problem')?.textContent||document.querySelector('#recover')?.open||
        (window.endlessRoad?.started&&!document.querySelector('#loader')&&endlessRoad.drive.state.travel>30),null,{timeout:180000})
      assert.ok(!await page.locator('#problem').textContent())
      const {pixels,...budget}=await page.evaluate(()=>{
        const {assets,refine,cube,renderer}=endlessRoad.rt.world
        const {width,height}=renderer.domElement
        return {quality:endlessRoad.quality,slopes:assets.slopes.image.height,detail:!!refine,cube:cube.width,pixels:width*height}
      })
      console.log('Desktop UA iPad',pixels,budget)
      assert.ok(pixels>0&&pixels<=362000)
      assert.deepEqual(budget,{quality:'low',slopes:768,detail:false,cube:128})
      await snap(mode)
    }else{
      const url=new URL(mode==='old'?'./':'?quality=low&s=1042#lake',URL_BASE)
      await page.goto(url.href)
      await page.locator('#loader.browser-help #retry').waitFor({timeout:10000})
      await page.locator('#cover').evaluate(c=>c.decode())
      assert.ok(await page.evaluate(()=>!document.querySelector('#leader,#screening')&&!sessionStorage.endlessRoadOpening))
      const open=page.getByRole('link',{name:'Open in Safari'})
      const copy=page.getByRole('button',{name:'Copy link'})
      const hint=await page.locator('#problem').textContent()
      assert.match(hint,mode==='old'?/iPadOS 26.*Software Update/:mode==='app'?/in-app browser/:/compass/)
      assert.ok(await page.evaluate(()=>Array.from(document.querySelectorAll('#browser-actions>*,#retry')).every(el=>{
        const r=el.getBoundingClientRect()
        return r.height>=44&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight
      })),mode+' touch controls')
      await snap(mode)
      url.protocol='https:'
      assert.match(hint,/Advanced.*Feature Flags.*WebGPU/)
      assert.equal(await open.getAttribute('href'),url.href.replace(/^https:/,'x-safari-https:'))
      if(mode==='old'){
        await copy.tap()
      }else{
        // Leaving for Safari must not overwrite the clipboard.
        await open.tap()
        await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
        await page.waitForTimeout(1400)
        assert.deepEqual(await page.evaluate(()=>copies),[])
        await open.tap()
      }
      await page.waitForFunction(()=>copies.length===1,null,{timeout:5000})
      assert.deepEqual(await page.evaluate(()=>copies),[url.href])
      assert.match(await page.locator('#copy-result').innerText(),/Link copied/)
      await page.evaluate(()=>window.deny=true)
      await copy.tap()
      const link=page.getByRole('textbox',{name:'Drive link'})
      await link.waitFor({timeout:3000})
      assert.equal(await link.inputValue(),url.href)
      await snap(mode+'-manual')
      await page.evaluate(()=>window.deny=false)
      await copy.tap()
      assert.deepEqual(await page.evaluate(()=>copies),[url.href,url.href])
      assert.deepEqual(media,[])
    }
    assert.equal(navigations.length,1,JSON.stringify(navigations))
    assert.deepEqual(errors,[])
    console.log(mode,'passed',width,height)
  }finally{
    if(errors.length)console.error(errors)
    await page.close()
  }
}
try{
  await check('ipad',ipad,1280,788)
  await check('old',mac+'Version/17.5 Safari/605.1.15',1024,1280)
  await check('app',phone,390,664)
  await check('drive',ipad,1366,1024)
}finally{await browser.close()}
