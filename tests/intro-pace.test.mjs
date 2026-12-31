import assert from 'node:assert/strict'
import test from 'node:test'
import {Estimate,downloadProgress,viewProgress} from '../src/load-progress.js'
import {IntroPace} from '../src/intro/pace.js'
import {advanceTitle,boot,caption,captions,chapter,eras,length,modern,
  projectTitle,projectionLimit} from '../src/intro/timeline.js'

// Feed the two real clocks a shared link, independent shader completions,
// and a separately gated last camera. No seek or playback speed override.
function watch(mbps,{total=43000000,compiled=2,hold=0,wait=0,grace=0,hz=60,change=0,to=mbps,
  pauseAt=Infinity,pauseSeconds=0}={}){
  const pace=new IntroPace(grace),load=new Estimate()
  const dt=1/hz,bytes=mbps*125000,later=to*125000
  const lake=2300000
  const transfer=change+(total-change*bytes)/later+hold
  const skip=transfer+compiled
  const scene=Math.max(skip+grace,9)
  const ready=scene+lake/later+wait+2
  const cards=[],changes=[],samples=[]
  let time=0,last=0,next=0,lag=0
  for(let i=0;i<600*hz&&time<length;i++){
    const now=i/hz,playable=now>=skip,prepared=now>=ready
    if(now>=pauseAt&&now<pauseAt+pauseSeconds){lag+=dt;continue}
    const elapsed=dt+lag
    lag=0
    if(!playable&&now>=next){
      next=now+.1
      const active=now-Math.min(hold,Math.max(0,now-6))
      const loaded=Math.min(total,Math.min(change,active)*bytes+Math.max(0,active-change)*later)
      const file={loaded,total,decoded:loaded/total*44,count:44,cached:0}
      load.download(file,now)
      load.measure(downloadProgress(file),now)
      if(loaded===total){
        const done=Math.floor(140*(now-transfer)/compiled)
        load.compile(done,140,now)
        load.measure(viewProgress(false,'shaders',done,140),now)
      }
      pace.estimate(load.remaining(now),load.rate,lake)
    }
    if(playable&&!pace.playable)pace.ready()
    if(now>=scene&&now<scene+lake/later){
      pace.survey({loaded:later*(now-scene),total:lake,cached:0})
    }
    if(now>=ready-2&&!prepared)pace.camera(1-(ready-now)/2)
    const rate=pace.step(time,elapsed,prepared)
    if(time<modern)time=advanceTitle(time,elapsed,load.progress,playable,prepared,rate)
    else time=Math.min(length,time+elapsed)
    assert.ok(time>=last&&time-last<=elapsed*(last<eras[1].at?1.351:1.581))
    if(!prepared)assert.ok(time<=modern-.4)
    if(time<=boot||time>=modern)assert.equal(rate,1)
    if(time>=boot&&chapter(time)!==chapter(last))changes.push(now)
    const card=caption(time)
    if(card.opacity>.9)cards[card.index]=(cards[card.index]??0)+dt
    if(i%hz===0)samples.push({now,time,rate,left:pace.remaining})
    last=time
    if(time>=length){
      assert.equal(cards.length,captions.length)
      cards.forEach((s,i)=>assert.ok(s>=(i<eras.length?2.8:1.15),captions[i].title+' '+s))
      return {now,samples,changes,skip,ready,live:now-(length-modern)}
    }
  }
  assert.fail('The opening did not reach the cockpit')
}

test('A fast arrival compresses the edit and a 64 Mbps cold start fits under one minute',()=>{
  const fast=watch(300),normal=watch(64,{grace:1.8})
  assert.ok(fast.now<normal.now&&normal.now<=60)
  assert.equal(fast.changes.length,7)
  assert.ok(Math.abs(fast.changes[0]-boot)<.05)
  for(const run of [fast,normal]){
    for(const {now,left} of run.samples.slice(5)){
      assert.notEqual(left,null)
      assert.ok(Math.abs(now+left-run.now)<1.5)
    }
  }
})

test('A connection that recovers after twenty seconds can still finish within a minute',()=>{
  const {now,samples,changes}=watch(4,{change:20,to:64})
  assert.ok(now<=60,'Elapsed '+now+' seconds')
  assert.equal(changes.length,7)
  assert.ok(samples[19].left>80)
  assert.ok(Math.abs(samples[30].left+30-now)<1)
})

test('A faster link leaves room for a late main-thread pause without clipping the title cards',()=>{
  const run=watch(4,{change:20,to:64,pauseAt:32,pauseSeconds:1.5})
  assert.ok(run.now<=60,'Elapsed '+run.now+' seconds')
  assert.equal(run.changes.length,7)
  const beforePause=run.samples.find(s=>s.now===24)
  assert.ok(Math.abs(beforePause.left+beforePause.now-run.now)<2)
})

test('Slow downloads spread the drive across seven distinct eras and land on a prepared live camera',()=>{
  for(const mbps of [4,1.6]){
    const {now,changes,ready,live,samples}=watch(mbps)
    assert.equal(changes.length,7)
    const spans=changes.slice(1).map((t,i)=>t-changes[i])
    assert.ok(Math.min(...spans)>8)
    assert.ok(Math.max(...spans)<Math.min(...spans)*2)
    assert.ok(live>=ready-.05&&live<ready+3)
    for(const sample of samples.slice(6))assert.ok(Math.abs(sample.now+sample.left-now)<5)
  }
})

test('With compact phone assets, the same slow link leaves less time to stretch each era',()=>{
  const options={total:17000000,grace:1.8}
  const phone=watch(4,options),slower=watch(1.6,options),desktop=watch(4)
  for(const run of [phone,slower,desktop]){
    assert.equal(run.changes.length,eras.length)
    assert.ok(run.live>=run.ready-.05&&run.live<run.ready+3)
    assert.ok(run.samples.slice(-8).every(({now,left})=>Math.abs(now+left-run.now)<1))
  }
  // Compare the 1984 through 2010 cuts individually. Stretching only
  // the last era would have the same end time but leave a visible wait.
  const span=(run,i)=>(run.changes[i+1]??run.live)-run.changes[i]
  for(let i=1;i<eras.length;i++){
    const short=span(phone,i)
    assert.ok(short>5&&short<8,eras[i].title)
    assert.ok(span(slower,i)>short*1.6)
    assert.ok(span(desktop,i)>short*1.6)
  }
})

test('A transfer stall, a slow shader batch and a held lake can each delay the cut without replay',()=>{
  for(const options of [{hold:52},{compiled:65},{wait:60}]){
    const {changes,samples,ready,live}=watch(16,options)
    assert.equal(changes.length,7)
    assert.ok(live>=ready-.05&&live<ready+20)
    if(options.hold||options.wait){
      assert.ok(samples.some(s=>s.left==null&&s.rate<.01))
      assert.ok(samples.at(-1).left<2)
    }
  }
})

test('Without a speed sample the drive still reaches the sprite road and resumes from there',()=>{
  const pace=new IntroPace()
  let t=0
  for(let i=0;i<60*30;i++){
    const rate=pace.step(t,1/60,false)
    t=advanceTitle(t,1/60,2,false,false,rate)
  }
  assert.equal(chapter(t),1)
  assert.ok(t>=eras[1].at+1)
  assert.ok(pace.rate<.01)
  assert.equal(pace.remaining,null)
  pace.estimate(5,1e6)
  const held=t
  for(let i=0;i<60*5;i++){
    const rate=pace.step(t,1/60,false)
    t=advanceTitle(t,1/60,20,false,false,rate)
  }
  assert.ok(t>held+4&&t<held+5*1.58)
  assert.ok(pace.remaining>length-t-10&&pace.remaining<length-t)
})

test('A late first packet starts the countdown at the measured finish, with no false short estimate',()=>{
  const pace=new IntroPace()
  let t=0
  for(let i=0;i<6*60;i++){
    const rate=pace.step(t,1/60,false)
    assert.equal(pace.remaining,null)
    t=advanceTitle(t,1/60,2,false,false,rate)
  }
  assert.ok(t>boot)
  pace.estimate(73,500000,2e6)
  const rate=pace.step(t,1/60,false)
  // 73 to the first view, 4 for the lake, 2.5 to set up, 17 for the live shot.
  assert.ok(Math.abs(pace.remaining-96.5)<.1)
  assert.ok(rate>.9&&rate<1,'Ease the projection into the new pace')
})

test('The historic worker follows changing rates, keeping the road moving through a delayed cut',()=>{
  const t=eras[4].at+1
  const at=(ms,rate)=>({t,rate,motion:ms/1000,at:ms,limit:projectionLimit(t,50,false,false)})
  const a=projectTitle(at(0,.25),1000)
  const b=projectTitle(at(1000,.5),1500,a)
  const c=projectTitle(at(1500,0),30000,b)
  assert.equal(a.t,t+.25)
  assert.equal(b.t,t+.5)
  assert.equal(c.t,b.t)
  assert.equal(c.motion,30)
  const d=projectTitle(at(30000,1.35),30100,c)
  assert.ok(Math.abs(d.t-c.t-.135)<1e-6)
})
