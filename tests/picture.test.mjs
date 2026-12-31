import test from 'node:test'
import assert from 'node:assert/strict'
import {touchDevice,picture} from '../src/picture.js'
import {pixels,Adaptive} from '../src/cadence.js'
import {highTrial,watchGraphics} from '../src/graphics.js'

test('Phone and tablet detection survives rotation and attaching a pointing device',()=>{
  assert.ok(touchDevice(true,'',0))
  assert.ok(touchDevice(false,'Mozilla/5.0 (iPhone; CPU iPhone OS)',0))
  assert.ok(touchDevice(false,'Mozilla/5.0 (Macintosh; Intel Mac OS X)',5))
  assert.ok(touchDevice(false,'Mozilla/5.0 (Linux; Android 15)',5))
  assert.equal(touchDevice(false,'Mozilla/5.0 (Macintosh; Intel Mac OS X)',0),false)
  assert.equal(touchDevice(false,'Mozilla/5.0 (Windows NT 10.0)',0),false)
})

test('All three mobile presets stay distinct and bounded at high DPR in both orientations',()=>{
  for(const [w,h,dpr] of [[390,844,3],[440,956,3],[1024,1366,2]]){
    let shown=0,drawn=0,sun=0,cube=0,sky=0
    for(const q of ['low','medium','high']){
      const {width,height,scale}=pixels(w,h,dpr,q,true)
      assert.deepEqual(pixels(h,w,dpr,q,true),{width:height,height:width,scale})
      const area=width*height,samples=area*scale**2
      const level=picture(q,true)
      assert.ok(area>shown*1.4&&area<=1450000)
      assert.ok(samples>drawn*1.4&&samples<=1060001)
      assert.ok(level.sun>sun&&level.sun<=2048)
      assert.ok(level.cube>cube&&level.cube<=256)
      assert.ok(level.sky>sky&&level.sky<=2304)
      // Each incremental cloud strip must contain whole 8x8 workgroups.
      assert.equal(level.sky/Math.max(32,level.sky/128)%8,0)
      assert.equal(level.sky*5/32%8,0)
      shown=area;drawn=samples
      sun=level.sun;cube=level.cube;sky=level.sky
    }
  }
  assert.deepEqual(picture('film',true),picture('film',false))
  assert.equal(picture('high',false).shown,5200000)
})

test('Each preset gives the moving camera more samples even below the pixel cap',()=>{
  for(const [w,h,dpr] of [[1280,720,1],[1920,1080,1],[2560,1440,2],[844,390,1]]){
    let previous=0
    for(const q of ['low','medium','high']){
      const {width,height,scale}=pixels(w,h,dpr,q,w<1000)
      const samples=width*height*scale**2
      assert.ok(samples>previous*1.17,w+' '+q+' uses '+samples+' after '+previous)
      assert.ok(scale<=1&&scale>=.5)
      previous=samples
    }
  }
})

test('Only interrupted mobile High setups leave a restart marker',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const tab=new EventTarget()
  const saved=new Map()
  tab.sessionStorage={setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k),removeItem:k=>saved.delete(k)}
  const trial=highTrial(tab)
  assert.equal(trial.interrupted,false)
  trial.begin('high')
  assert.ok(highTrial(tab).interrupted)
  trial.running()
  t.mock.timers.tick(7000)
  // A quick second switch must cancel the original expiry.
  trial.begin('low')
  assert.equal(saved.size,0)
  trial.begin('high')
  trial.running()
  t.mock.timers.tick(1100)
  assert.ok(highTrial(tab).interrupted)
  t.mock.timers.tick(7000)
  assert.equal(saved.size,0)
  trial.begin('high')
  tab.dispatchEvent(new Event('pagehide'))
  assert.equal(highTrial(tab).interrupted,false)
  Object.defineProperty(tab,'sessionStorage',{get(){throw Error('No storage')}})
  assert.doesNotThrow(()=>{const blocked=highTrial(tab);blocked.begin('high');blocked.clear()})
})

test('Allocation failures and duplicate device loss signals offer one restart without hiding validation errors',async()=>{
  const loss=Promise.withResolvers(),reports=[]
  let restarts=0,destroyed=0
  const device={lost:loss.promise,destroy(){destroyed++;loss.resolve({reason:'destroyed'})}}
  const renderer={backend:{device},onError(info){assert.equal(this,renderer);reports.push(info.type)}}
  watchGraphics(renderer,()=>restarts++)
  renderer.onError({type:'GPUValidationError'})
  assert.deepEqual(reports,['GPUValidationError'])
  assert.equal(restarts,0)
  const event=new Event('uncapturederror',{cancelable:true})
  for(let i=0;i<2;i++)renderer.onError({type:'GPUOutOfMemoryError',originalEvent:event})
  renderer.onDeviceLost()
  await device.lost
  assert.ok(event.defaultPrevented)
  assert.equal(renderer._isDeviceLost,true)
  assert.equal(restarts,1)
  assert.equal(destroyed,1)
})

test('A delayed exposure or sustained pressure keeps relative preset budgets intact',()=>{
  for(const [w,h,dpr,small] of [[1280,720,1,false],[844,390,3,true],[440,956,3,true]]){
    const last=[0,0,0,0]
    for(const q of ['low','medium','high']){
      const {width,height,scale}=pixels(w,h,dpr,q,small)
      const a=new Adaptive(scale)
      const sample=i=>{
        const area=width*height*a.scale**2
        assert.ok(area>last[i]*1.17,'quality overlap at '+q+', overload stage '+i)
        assert.ok(a.scale>=.5&&a.scale<=scale)
        last[i]=area
      }
      a.relieve(115)
      sample(0)
      a.relieve(200)
      sample(1)
      for(let i=0;i<90;i++)a.sample(42)
      sample(2)
      for(let i=0;i<360;i++)a.sample(20)
      sample(3)
    }
  }
})
