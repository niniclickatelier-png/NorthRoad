// Capture the actual game one 24 Hz presentation at a time. The laptop
// can take longer than real time to encode a frame without changing the
// movement of the car, the shutter interval, or the timing of the mix.
// Start npm run dev first. Run node tools/reel.mjs --proof for a contact
// sheet's worth of individual JPEGs, or node tools/reel.mjs for the film.
import {chromium} from 'playwright'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import fs from 'node:fs/promises'
import {FPS} from '../src/cadence.js'
import {edit} from './edit.mjs'

const proof=process.argv.includes('--proof')
const w=+process.env.W||(proof?1024:1920),h=Math.round(w*9/32)*2
const frames=edit.reduce((n,[,length])=>n+length,0),duration=frames/FPS
const dest=process.env.OUT||'film/Endless Road.mp4'
const folder='.cache/reel'
const rate=48000
const mix=folder+'/stereo.raw'
await fs.mkdir(folder,{recursive:true})
await fs.mkdir('film',{recursive:true})

function encoder(){
  const fade=Math.min(1.33,duration/4)
  const grade='scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p'
  const fadeOut=':st='+(duration-fade)+':d='+fade
  const job=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y',
    '-threads','2','-f','image2pipe','-framerate',String(FPS),'-vcodec','mjpeg','-i','pipe:0',
    '-f','f32le','-ar',String(rate),'-ac','2','-i',mix,
    '-vf',grade+',fade=t=in:d=0.48,fade=t=out'+fadeOut,
    '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-c:v','libx264','-threads','3','-preset','fast','-crf','15',
    '-c:a','aac','-b:a','256k','-movflags','+faststart',folder+'/proof.mp4'],
    {stdio:['pipe','ignore','inherit']})
  let failure
  job.stdin.on('error',e=>{failure=e})
  const result=once(job,'close').catch(err=>{failure=err})
  return {
    async write(frame){
      if(failure)throw failure
      if(!job.stdin.write(frame))await once(job.stdin,'drain')
    },
    async close(){
      job.stdin.end()
      const code=await result
      if(failure)throw failure
      if(code[0])throw Error('FFmpeg failed ('+code[0]+')')
    },
    cancel(){job.stdin.destroy();job.kill()}
  }
}

const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
let movie
try{
  const page=await browser.newPage({viewport:{width:w,height:h}})
  const errors=[]
  const check=()=>{if(errors.length)throw Error(errors[0])}
  await page.routeWebSocket(/./,()=>{})
  page.on('pageerror',e=>errors.push(e.stack))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,630))})
  page.setDefaultTimeout(180000)
  await page.goto('http://localhost:4178/?lab&w='+w+'&h='+h+'&quality=high')
  await page.waitForFunction(()=>window.ready!==undefined)
  await page.evaluate(()=>window.ready)
  const sound=await page.evaluate(async({edit,frames,rate,fps,proof})=>{
    const [{Drive},{Director},{Sound}]=await Promise.all([
      import('/src/drive.js'),import('/src/director.js'),import('/src/audio.js')])
    const ctx=new OfflineAudioContext(2,rate*frames/fps,rate)
    const sound=new Sound(()=>{},err=>{throw err})
    sound.enabled=true
    await Promise.all([sound.open(ctx),sound.play(0,0,.98)])
    if(sound.live.duration<frames/fps+6)throw Error('Edit exceeds the length of the opening master')
    const timeline=[]
    let tick=0
    for(const [s,length] of edit){
      const drive=new Drive(s),camera=new Director()
      const clip=[]
      for(let i=0;i<length;i++){
        const v=drive.state
        const {shot,cut}=camera.frame(v,1/fps)
        clip.push({state:{...v},shot,cut})
        sound.update(v,drive.road,tick++/fps)
        drive.tick(1/fps)
      }
      timeline.push(clip)
    }
    window.record=async(index,first,last)=>{
      const clip=timeline[index]
      if(first===0)await lab.stream(clip[0].state.s)
      const samples=[]
      for(let i=first;i<last;i++){
        const {state,shot,cut}=clip[i]
        const job=lab.render(state,shot,1/fps,cut,cut)
        const image=document.querySelector('canvas').toDataURL('image/jpeg',.987)
        await job
        samples.push(image.slice(image.indexOf(',')+1))
      }
      return samples
    }
    const audio=await ctx.startRendering()
    const pcm=new Float32Array(audio.length*2)
    let peak=0,total=0
    for(let c=0;c<2;c++){
      const channel=audio.getChannelData(c)
      for(let j=0;j<audio.length;j++){
        const v=channel[j]
        peak=Math.max(peak,Math.abs(v))
        total+=v*v
        pcm[2*j+c]=v
      }
    }
    const rms=Math.sqrt(total/pcm.length)
    if(!(peak>.01&&rms>0))throw Error('Empty or invalid soundtrack')
    const gain=Math.min(.841/peak,.095/rms)
    const length=audio.length
    const tail=Math.min(3.71*rate,length*.27)
    for(let i=0;i<length;i++){
      const level=gain*Math.min(1,(length-1-i)/tail)
      pcm[2*i]*=level;pcm[2*i+1]*=level
    }
    window.stereo=(start,size)=>{
      const bytes=new Uint8Array(pcm.buffer,start,Math.min(size,pcm.byteLength-start))
      let data=''
      for(let i=0;i<bytes.length;i+=8192)data+=String.fromCharCode(...bytes.subarray(i,i+8192))
      return btoa(data)
    }
    return {peak,rms,gain,bytes:pcm.byteLength}
  },{edit,frames,rate,fps:FPS,proof})
  check()
  console.log(w+'×'+h,frames+' frames',duration.toFixed(2)+'s',sound)
  const file=await fs.open(mix,'w')
  try{
    const size=512*1024
    for(let start=0;start<sound.bytes;start+=size){
      const part=await page.evaluate(([s,n])=>window.stereo(s,n),[start,size])
      await file.writeFile(Buffer.from(part,'base64'))
    }
  }finally{await file.close()}
  if(!proof)movie=encoder()
  let count=0
  for(const [index,[s,len]] of edit.entries()){
    const n=proof?Math.min(len,13):len
    for(let i=0;i<n;i+=6){
      const chunk=await page.evaluate(params=>window.record(...params),[index,i,Math.min(i+6,n)])
      check()
      for(const data of chunk){
        if(!proof)await movie.write(Buffer.from(data,'base64'))
        count++
      }
      if(proof&&i+chunk.length===n)await fs.writeFile(folder+'/'+s+'.jpg',Buffer.from(chunk.at(-1),'base64'))
    }
    console.log('Shot',index+1,'station',s,'frames',count)
  }
  check()
  if(movie){
    await movie.close()
    movie=null
    if(count!==frames)throw Error('Incomplete edit')
    await fs.rename(folder+'/proof.mp4',dest)
    console.log(dest)
  }
}finally{
  movie?.cancel()
  await browser.close()
}
