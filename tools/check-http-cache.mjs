// Use a deployed build with the Vercel headers. Vite preview sends no-cache.
// Close Chrome between visits to exclude both memory and Cache Storage hits.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,rm} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium} from 'playwright'
import {watchGPU} from './browser-checks.mjs'

const {URL_BASE}=process.env
assert.ok(URL_BASE,'Set URL_BASE to the deployed game URL')
function shell(policy){
  for(const token of ['no-store','max-age=0','must-revalidate'])
    assert.ok(policy?.split(/,\s*/).includes(token),'Missing '+token+' on the entry page')
}
await mkdir('.cache',{recursive:true})
const profile=await mkdtemp(resolve('.cache/longway-http-'))
async function visit(){
  const context=await chromium.launchPersistentContext(profile,{
    channel:'chrome',viewport:{width:1280,height:800},
    args:['--autoplay-policy=no-user-gesture-required','--mute-audio','--disk-cache-size=268435456']
  })
  try{
    const page=context.pages()[0]
    const errors=[]
    await watchGPU(page)
    page.on('response',response=>{
      const {pathname}=new URL(response.url())
      if(!/^\/(assets|media)\//.test(pathname))return
      const policy=response.headers()['cache-control']||''
      if(!policy.includes('immutable')||!policy.includes('max-age=31536000'))
        errors.push('Missing immutable cache headers on '+pathname)
    })
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      Object.defineProperty(window,'caches',{get(){throw new DOMException('Blocked','SecurityError')}})
    })
    const home=await page.goto(URL_BASE,{waitUntil:'domcontentloaded'})
    shell(home.headers()['cache-control'])
    assert.equal(home.fromServiceWorker(),false)
    assert.equal(await page.evaluate(()=>!!navigator.serviceWorker?.controller),false)
    const source=await home.text()
    for(const path of ['index.html','?gpuRetry=1&quality=low']){
      const response=await context.request.get(new URL(path,URL_BASE).href)
      assert.equal(response.status(),200)
      shell(response.headers()['cache-control'])
      assert.equal(await response.text(),source,'Mismatched shell at '+path)
    }
    await page.waitForFunction(()=>window.longway?.started||
      document.querySelector('#problem').textContent,null,{timeout:240000})
    assert.equal(await page.locator('#problem').textContent(),'')
    // The film hands off at the lake with several kilometres already on
    // the odometer. Wait for actual driving, including the first record
    // and roadside effects, before comparing the two resource lists.
    const start=await page.evaluate(()=>longway.drive.state.travel)
    await page.waitForFunction(start=>{
      if(document.querySelector('#problem').textContent)return true
      if(longway.drive.state.travel<start+32||!longway.sound.live)return false
      const resources=performance.getEntriesByType('resource')
      return ['daybreak','wayside'].every(name=>resources.some(r=>
        new URL(r.name).pathname.endsWith('/sound/'+name+'.mp3')&&r.responseEnd>0))
    },start,{timeout:60000})
    await page.evaluate(()=>longway.detail)
    assert.deepEqual(errors,[])
    assert.equal(await page.locator('#problem').textContent(),'')
    const result=await page.evaluate(()=>{
      const resources=performance.getEntriesByType('resource')
      const files=resources.filter(r=>/\/(sound|terrain|models|textures)\//.test(r.name))
      const bundles=resources.filter(r=>/\/assets\/|\/cover.webp/.test(r.name))
      const transferred=entries=>entries.reduce((total,r)=>total+r.transferSize,0)
      return {
        html:performance.getEntriesByType('navigation')[0].transferSize,
        media:transferred(files),bundles:transferred(bundles),
        downloads:[...files,...bundles].filter(r=>r.transferSize).map(r=>new URL(r.name).pathname),
        urls:files.map(r=>r.name).sort(),radio:longway.sound.title
      }
    })
    console.log('Visit',result.urls.length,'media files, transferred bytes',
      {html:result.html,media:result.media,bundles:result.bundles})
    return result
  }finally{await context.close()}
}
try{
  const cold=await visit()
  assert.ok(cold.urls.length>=51&&cold.media>0&&cold.bundles>0)
  assert.ok(cold.urls.every(url=>/\/media\/[a-f0-9]{16}\//.test(url)))
  assert.equal(cold.radio,'First Light')
  const repeat=await visit()
  assert.deepEqual(repeat.urls,cold.urls)
  assert.equal(repeat.radio,cold.radio)
  assert.ok(repeat.html>0)
  assert.deepEqual(repeat.downloads,[])
  assert.equal(repeat.media,0)
  assert.equal(repeat.bundles,0)
  console.log('After Chrome restart with Cache Storage blocked, HTML revalidated,',
    cold.urls.length,'media files and the bundles transferred zero bytes. No console or page errors.')
}finally{await rm(profile,{recursive:true})}
