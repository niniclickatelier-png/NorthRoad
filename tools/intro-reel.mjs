// A proof of the real opening at its authored 24 fps. Run npm run dev,
// then node tools/intro-reel.mjs. Keep the DOM captions, lens changes,
// real OffscreenCanvas and live WebGPU cameras. Hide only the controls.
// Set FIRST / END in seconds for pickups. --resume reuses existing JPEGs.
// --mix, --pictures, --encode can also be run separately.
// W and H are the viewport in CSS pixels. DPR is the output scale.
import {chromium} from 'playwright'
import {mkdir,open,rename,stat,writeFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {captions,crank,cabinSeconds,fps,length,modern,pullback} from '../src/intro/timeline.js'

const {URL_BASE='http://localhost:4178/',W=1920,H=Math.round(+W*9/32)*2,OUT='.cache/intro/film',
  FIRST=0,END=length,QUALITY='high',TOUCH,DPR=1}=process.env
const first=Math.max(0,Math.round(+FIRST*fps))
const end=Math.min(length*fps,Math.round(+END*fps))
const rate=48000,folder=OUT+'/frames',audio=OUT+'/stereo.raw'
const frame=i=>folder+'/'+String(i).padStart(4,'0')+'.jpg'
const option=s=>process.argv.includes('--'+s)
const stages=['mix','pictures','encode'].filter(option)
const run=name=>!stages.length||stages.includes(name)
if(!(first<end&&W>0&&H>0&&DPR>0&&+W*DPR%2===0&&+H*DPR%2===0))throw Error('Check W, H, DPR, FIRST and END')
await mkdir(folder,{recursive:true})

async function mix(page){
  await page.route('**/offline-mix',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Mix</title>'}))
  await page.goto(URL_BASE+'offline-mix')
  const levels=await page.evaluate(async({rate,length})=>{
    const {soundtrack}=await import('/src/intro/sound.js')
    const {readEngine}=await import('/src/engine.js')
    const ctx=new OfflineAudioContext(2,rate*length,rate)
    const master=ctx.createGain()
    master.connect(ctx.destination)
    const sound={ctx,master,enabled:true,titles(){},pause(){},error(e){throw e},
      preloadEngine:()=>readEngine(ctx),
      async decode(name){
        const res=await fetch('/sound/'+name+'.mp3')
        if(!res.ok)throw Error(name+' '+res.status)
        return ctx.decodeAudioData(await res.arrayBuffer())
      }}
    const s=soundtrack(sound,new AbortController().signal,()=>{})
    await s.prepare()
    for(let i=0;i<length*60;i++)s.mix(i/60,i/60,i/60)
    const track=await ctx.startRendering()
    const data=new Float32Array(track.length*2)
    let peak=0,square=0
    for(let c=0;c<2;c++){
      const lane=track.getChannelData(c)
      for(let i=0;i<track.length;i++){
        const v=lane[i]
        peak=Math.max(peak,Math.abs(v))
        square+=v*v
        data[i*2+c]=v
      }
    }
    const rms=Math.sqrt(square/data.length)
    if(!(peak>.01&&rms>0))throw Error('Invalid soundtrack')
    const gain=Math.min(.85/peak,.083/rms)
    for(let i=0;i<data.length;i++)data[i]*=gain
    window.pcm=(start,length)=>{
      const bytes=new Uint8Array(data.buffer,start,Math.min(length,data.byteLength-start))
      let ascii=''
      for(let i=0;i<bytes.length;i+=8192)ascii+=String.fromCharCode(...bytes.subarray(i,i+8192))
      return btoa(ascii)
    }
    return {peak,rms,gain,size:data.byteLength}
  },{rate,length})
  console.log('Film mix',levels)
  const file=await open(audio+'.tmp','w')
  const size=512*1024
  try{
    for(let start=0;start<levels.size;start+=size){
      const chunk=await page.evaluate(([start,size])=>pcm(start,size),[start,size])
      await file.writeFile(Buffer.from(chunk,'base64'))
    }
  }finally{await file.close()}
  await rename(audio+'.tmp',audio)
}

async function pictures(page){
  // On macOS the unscaled CDP surface can be at CSS resolution even
  // when the page reports a Retina device. Playwright compensates for
  // the emulated device scale when capturing the viewport.
  const session=+DPR===1?await page.context().newCDPSession(page):null
  const capture=async()=>{
    if(!session)return page.screenshot({type:'jpeg',quality:97,scale:'device'})
    const {data}=await session.send('Page.captureScreenshot',{format:'jpeg',quality:97,fromSurface:true,optimizeForSpeed:true})
    return Buffer.from(data,'base64')
  }
  const url=URL_BASE+'?quality='+QUALITY+'&rehearse'+(option('preroll')?'&preroll':'')
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.roadIntro)
  await page.addStyleTag({content:'#screening .foot{display:none}'})
  let ready=false,since=performance.now(),captured=0,last=-2
  const resume=option('resume')
  for(let i=first;i<end;i++){
    if(resume&&await stat(frame(i)).then(s=>s.size>1024,()=>false))continue
    const t=i/fps
    if(t>=modern&&!ready){
      await page.waitForFunction(()=>roadIntro.ready||document.querySelector('#problem')?.textContent||document.querySelector('#recover')?.open)
      if(!await page.evaluate(()=>roadIntro.ready))throw Error('World initialization failed')
      ready=true
    }
    await page.evaluate(async({t,step})=>{
      await roadIntro.seek(t,step)
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
    },{t,step:i===last+1})
    await writeFile(frame(i)+'.tmp',await capture())
    await rename(frame(i)+'.tmp',frame(i))
    last=i
    captured++
    if(captured%96===0||i===end-1)console.log(i+1,'of',end,'frames',((performance.now()-since)/captured).toFixed(1),'ms/frame')
  }
}

async function render(){
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
  try{
    const page=await browser.newPage({viewport:{width:+W,height:+H},deviceScaleFactor:+DPR,
      isMobile:!!TOUCH,hasTouch:!!TOUCH})
    page.setDefaultTimeout(240000)
    await page.routeWebSocket(/./,()=>{})
    page.on('pageerror',err=>{throw err})
    page.on('console',msg=>{if(['warning','error'].includes(msg.type()))console.log(msg.type(),msg.text().slice(0,320))})
    if(run('mix'))await mix(page)
    if(run('pictures'))await pictures(page)
  }finally{await browser.close()}
}

// QuickTime and other chapter-aware players can step through each
// caption and the reveal. Keep chapter boundaries on picture frames
// when exporting an excerpt, even one that starts halfway into a shot.
function chapters(){
  const marks=[
    [0,'Disk boot'],
    ...captions.map(({at,year,title})=>[at,year==='TODAY'?title:year+'  ·  '+title]),
    [pullback,'The phone'],[pullback+cabinSeconds(4.5),'The key'],
    [pullback+crank,'Ignition'],[pullback+cabinSeconds(11),'Through the windscreen']
  ].map(([at,title])=>[Math.round(at*fps),title])
  const lines=[';FFMETADATA1','title=Endless Road  ·  Southern Alps']
  for(const [i,[at,title]] of marks.entries()){
    const a=Math.max(first,at),b=Math.min(end,marks[i+1]?.[0]??end)
    if(b<=a)continue
    lines.push('[CHAPTER]','TIMEBASE=1/'+fps,'START='+(a-first),'END='+(b-first),
      'title='+title.replace(/[\\=;#]/g,c=>'\\'+c))
  }
  return lines.join('\n')+'\n'
}

function encode(){
  const duration=(end-first)/fps
  const film=OUT+'/Endless Road.mp4'
  const fade='afade=t=out:st='+Math.max(0,duration-.29)+':d=0.28'
  const grade='scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p'
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',
    '-threads','2','-framerate',String(fps),'-start_number',String(first),'-i',folder+'/%04d.jpg',
    '-ss',String(first/fps),'-f','f32le','-ar',String(rate),'-ac','2','-i',audio,
    '-f','ffmetadata','-i','pipe:0','-map_metadata','2','-map_chapters','2',
    '-t',String(duration),'-vf',grade,'-af',fade,
    '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-c:v','libx264','-threads','3','-preset','fast','-crf','16','-c:a','aac','-b:a','224k',
    '-movflags','+faststart',film],{input:chapters(),stdio:['pipe','inherit','inherit']})
  const result=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=nb_frames,width,height',
    '-of','json',film],{encoding:'utf8'})
  const {nb_frames:count,width,height}=JSON.parse(result).streams[0]
  if(+count!==end-first)throw Error('Incomplete reel '+count)
  if(width!==W*DPR||height!==H*DPR)throw Error('Unexpected frame dimensions '+width+'x'+height)
  console.log(film,duration,'seconds',+count,'frames',width+'x'+height)
}
if(run('mix')||run('pictures'))await render()
if(run('encode'))encode()
