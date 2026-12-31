// Contact sheets from the actual title renderer, independent of the
// heavyweight road survey. Requires a local Vite development server.
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import {boot,eras} from '../src/intro/timeline.js'
const {URL_BASE='http://localhost:4178/',W=1280,H=Math.round(W*9/16),OUT='.cache/intro/epochs'}=process.env
const times=process.argv.slice(2).map(Number)
mkdirSync(OUT,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width:+W,height:+H}})
  await page.routeWebSocket(/./,()=>{})
  page.on('console',e=>{if(['warning','error','log'].includes(e.type()))console.log(e.type(),e.text().slice(0,650))})
  page.on('pageerror',e=>console.error(e))
  await page.route('**/proof',r=>r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><style>body{margin:0}canvas{display:block;width:100vw;height:100vh;image-rendering:pixelated}</style><canvas></canvas><canvas></canvas>'}))
  await page.goto(URL_BASE+'proof')
  await page.evaluate(async()=>{
    const {projector}=await import('/src/intro/projector.js')
    const canvases=[...document.querySelectorAll('canvas')]
    const reel=projector(...canvases)
    reel.resize(innerWidth,innerHeight)
    window.advance=async t=>{
      const painted=await reel.render(t,t,true)
      for(const c of canvases)c.style.display=painted===c?'block':'none'
      return [painted.width,painted.height]
    }
  })
  for(const t of times.length?times:[0,1.6,boot,5,8,10,16,eras[3].at+.125,21,26,32,37]){
    const dimensions=await page.evaluate(t=>advance(t),t)
    const path=OUT+'/'+t+'.png'
    const bytes=await page.screenshot()
    writeFileSync(path,bytes)
    console.log(t,dimensions,path)
  }
}finally{await browser.close()}
