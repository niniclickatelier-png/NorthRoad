// Use the dev server. Render the game's actual Web Audio graph deterministically
// without loading WebGPU, opening a speaker or relying on the display clock.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import {chromium,webkit} from 'playwright'
import cuts from '../src/engine-cuts.json' with {type:'json'}

// Power at one frequency in a one-second Hann window on the left channel.
function power(pcm,sr,second,hz){
  const k=2*Math.cos(2*Math.PI*hz/sr)
  let p=0,q=0
  for(let i=0;i<sr;i++){
    const sample=pcm.readFloatLE((sr*second+i)*8)*(.5-.5*Math.cos(2*Math.PI*i/sr))
    const next=sample+k*p-q
    q=p;p=next
  }
  return (p*p+q*q-k*p*q)/(sr*sr)
}

const {URL_BASE='http://127.0.0.1:4217/',OUT='.cache/engine',WEBKIT='',TAKES='launch,manual,views,pedal,stall,device,rejoin,stress'}=process.env
await fs.mkdir(OUT,{recursive:true})
const browser=WEBKIT?await webkit.launch():await chromium.launch({channel:'chrome',args:['--mute-audio']})
const errors=[]
try{
  const page=await browser.newPage()
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('pageerror',e=>errors.push(e.stack))
  await page.route('**/engine-check',route=>route.fulfill({contentType:'text/html',body:'<link rel="icon" href="data:,">'}))
  await page.goto(URL_BASE+'engine-check')
  // A corrupt first download can be retried by an explicit sound-on
  // gesture. It must not double the continuously running scenery loops.
  await page.route('**/sound/flat-four.flac',route=>route.fulfill({body:'invalid audio'}),{times:1})
  const retry=await page.evaluate(async()=>{
    const {Sound}=await import('/src/audio.js')
    let failures=0
    const sound=new Sound(()=>{},()=>failures++)
    sound.radio=false
    sound.stopped=true
    await sound.open(new OfflineAudioContext(2,48000,48000))
    const previous=sound.env
    sound.toggle(true)
    clearTimeout(sound.idle)
    await sound.ready
    return {failures,recovered:!!sound.ready,same:previous===sound.env}
  })
  assert.deepEqual(retry,{failures:1,recovered:true,same:true})
  const joins=await page.evaluate(async cuts=>{
    const bytes=await (await fetch('sound/flat-four.flac')).arrayBuffer()
    const joins=[]
    for(const rate of [32000,44100,48000,96000]){
      const c=new OfflineAudioContext(1,1,rate)
      const data=(await c.decodeAudioData(bytes.slice(0))).getChannelData(0)
      for(const [name,[offset,duration,rpm]] of Object.entries(cuts)){
        if(!rpm&&name!=='road')continue
        // Each end continues into a 50 ms wrap guard in the bank.
        // Compare the *decoded* neighbourhood at device sample rate.
        const a=Math.round(offset*rate),b=a+Math.round(duration*rate)
        let error=0
        for(let j=-96;j<96;j++)error=Math.max(error,Math.abs(data[a+j]-data[b+j]))
        joins.push({name,rate,error})
      }
    }
    return joins
  },cuts)
  for(const join of joins)assert.ok(join.error<.0002,JSON.stringify(join))
  console.log(joins.length,'decoded loop joins, maximum error',Math.max(...joins.map(x=>x.error)))
  for(const take of TAKES.split(',')){
    const data=await page.evaluate(async take=>{
      const [{Sound},{Drive},{readEngine}]=await Promise.all([import('/src/audio.js'),import('/src/drive.js'),import('/src/engine.js')])
      const stress=take==='stress'
      const sr=stress?44100:48000
      const duration={launch:21,manual:31,views:16,pedal:6,stall:7,device:7,rejoin:6,stress:20}[take]
      const context=new OfflineAudioContext(2,duration*sr,sr)
      const sound=new Sound(()=>{},error=>{throw error})
      sound.enabled=true
      sound.radio=stress
      if(stress)sound.level=sound.gain=sound.nature=1
      const events=[]
      sound.samples=readEngine(context)
      const names=new Map(Object.entries(await sound.samples).map(([key,b])=>[b,key]))
      const start=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(...args){
        if(!this.loop)events.push([+args[0].toFixed(3),names.get(this.buffer)||'radio',args[1]||0])
        return start.apply(this,args)
      }
      const drive=new Drive(0),v=drive.state
      const snapshots=[]
      await sound.open(context)
      if(stress)await sound.play(4)
      if(['launch','manual','stall','device','rejoin'].includes(take)){
        drive.ignite()
        if(take!=='launch')drive.pilot(false)
      }
      if(take==='pedal')drive.pilot(false)
      for(let i=0;i<duration*24;i++){
        const t=i/24
        // A blocked main thread delays simulation while Web Audio carries
        // on playing. Don't restart the key turn or leave a gap before idle.
        if(take==='stall'&&t>=1&&t<1.75)continue
        // The opposite skew also occurs. The car can advance faster than
        // the sound card during startup even when nobody muted the mix.
        if(take==='device'&&t===1)drive.tick(.25)
        if(take==='rejoin'&&t===1){
          // Leave the offline context suspended while muted, just as
          // in a live drive. Only the simulation advances for 1.5 s.
          sound.stopped=true
          sound.toggle(false)
          for(let j=0;j<6;j++)drive.tick(.25)
          sound.toggle(true)
          clearTimeout(sound.idle)
          sound.stopped=false
          sound.adjust()
        }
        if(take==='manual'){
          v.cockpit=true
          if([7,10.5,13.5,16.5,19].includes(t))drive.shift(1)
          if([21,22.5,24.5,26.5].includes(t))drive.shift(-1)
        }
        if(take==='pedal'){
          if(t===1)drive.shift(-1)
          if(t===3.5)drive.shift(1)
          // No updates until the lever is already back in fourth.
          sound.enabled=t<3.5||t>=4.3
        }
        if(take==='views'){
          v.cockpit=t>=4&&t<12
          v.open=t>=8
        }
        if(stress){
          v.cockpit=i%120<60
          Object.assign(drive.road,{tunnel:1,cataract:{s:drive.road.d},coast:1,falls:1})
        }
        sound.update(v,drive.road,t)
        snapshots.push([t,v.gear,v.rpm,v.load,v.overrun,v.speed,v.shift,v.clutch])
        drive.tick(1/24,take==='pedal'?{clutch:+(t>=.5&&t<2.5)}:
          take==='manual'?{throttle:+(t>=7.65&&t<20),brake:+(t>=23&&t<29)}:
          stress?{throttle:+(t%8<5),brake:+(t%8>6)}:{})
      }
      AudioBufferSourceNode.prototype.start=start
      const result=await context.startRendering()
      const pcm=new Float32Array(result.length*2)
      let peak=0,delta=0,quadratic=0
      const rms=[]
      for(let i=0;i<2;i++){
        const data=result.getChannelData(i)
        for(let j=0;j<data.length;j++){
          const x=data[j]
          pcm[j*2+i]=x
          peak=Math.max(peak,Math.abs(x))
          if(j)delta=Math.max(delta,Math.abs(x-data[j-1]))
          const k=Math.floor(j/sr)
          rms[k]=(rms[k]||0)+x*x/(2*sr)
          quadratic+=x*x/pcm.length
        }
      }
      window.pcm=(offset,size)=>{
        const a=new Uint8Array(pcm.buffer,offset,Math.min(size,pcm.byteLength-offset))
        let str=''
        for(let i=0;i<a.length;i+=8192)str+=String.fromCharCode(...a.subarray(i,i+8192))
        return btoa(str)
      }
      return {sr,peak,delta,rms:Math.sqrt(quadratic),seconds:rms.map(x=>Math.sqrt(x)),events,snapshots,bytes:pcm.byteLength}
    },take)
    const {sr,peak,rms,delta,seconds,events,bytes,snapshots}=data
    const file=OUT+'/'+take
    const chunks=[]
    for(let pos=0;pos<bytes;pos+=512*1024){
      chunks.push(Buffer.from(await page.evaluate(i=>window.pcm(i,512*1024),pos),'base64'))
    }
    const pcm=Buffer.concat(chunks)
    await fs.writeFile(file+'.raw',pcm)
    const {status,stderr}=spawnSync('ffmpeg',['-hide_banner','-nostats','-nostdin','-y','-f','f32le','-ar',
      String(sr),'-ac','2','-i',file+'.raw','-af','ebur128=peak=true:framelog=verbose',
      '-c:a','pcm_f32le',file+'.wav'],{encoding:'utf8',timeout:30000})
    await fs.unlink(file+'.raw')
    assert.equal(status,0,stderr)
    const truePeak=data.truePeak=Number(stderr.match(/Peak:\s+([\d.-]+) dBFS/)?.[1])
    console.log(take,'rate',sr,'peak',peak.toFixed(4),truePeak,'dBTP','rms',rms.toFixed(4),'max step',delta.toFixed(4),
      'levels (dBFS)',seconds.map(x=>Math.round(20*Math.log10(x))).join(' '),'one-shots',events.length)
    await fs.writeFile(file+'.json',JSON.stringify(data))
    assert.ok(peak<=.861&&peak>.02&&rms>.009&&truePeak<=-1)
    assert.ok(delta<(take==='stress'?.6:.12))
    assert.ok(seconds.every(s=>s>.004))
    const starters=events.filter(([,name])=>name==='starter')
    if(take==='rejoin'){
      assert.equal(starters.length,2)
      assert.ok(starters[1][0]===1&&Math.abs(starters[1][2]-2.5)<.001)
    }else assert.equal(starters.length,+['launch','manual','stall','device'].includes(take))
    if(take==='stall'||take==='device'){
      for(let i=sr*4;i<sr*6;i+=sr/20){
        let energy=0
        for(let j=i;j<i+sr/20;j++)energy+=pcm.readFloatLE(j*8)**2
        assert.ok(Math.sqrt(energy/(sr/20))>.009,'Gap before idle at '+i/sr)
      }
    }
    if(take==='views'){
      assert.ok(seconds[5]<seconds[2]*.83&&seconds[9]>seconds[5]*1.08)
      // Two firings per revolution. Check that pitch follows the tach
      // through all three acoustic perspectives.
      for(const t of [2,5,9,14]){
        const hz=snapshots[t*24+12][2]/30
        assert.ok(power(pcm,sr,t,hz)>40*power(pcm,sr,t,hz+6))
      }
    }
    if(take==='manual'){
      for(const harmonic of [60,90,120])assert.ok(power(pcm,sr,5,harmonic)>10*power(pcm,sr,5,harmonic+5))
      assert.deepEqual([...new Set(snapshots.map(x=>x[1]))],[0,1,2,3,4,5])
      const seats=events.filter(([,name])=>name.startsWith('gear'))
      assert.deepEqual(seats.map(([,name])=>+name.at(-1)),[1,2,3,4,5,4,3,2,1])
      // The detent impact (115 ms into the sample) meets the lever in its slot.
      for(const [at,name] of seats){
        const landing=snapshots.find(([t,g])=>t>at&&g===+name.at(-1))
        assert.ok(landing&&Math.abs(landing[0]-at-.115)<.055)
      }
    }
    if(take==='pedal'){
      assert.deepEqual(events.map(([,name])=>name),['pedal','slide','click','gear3','release'])
      assert.ok(events.at(-1)[0]>=2.5)
    }
    assert.deepEqual(errors,[])
  }
}finally{await browser.close()}
