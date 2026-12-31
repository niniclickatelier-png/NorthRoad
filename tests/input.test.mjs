import test from 'node:test'
import assert from 'node:assert/strict'
import {input} from '../src/input.js'
import {Look} from '../src/camera-rig.js'

test('Independent camera and steering drags keep their original roles until released',t=>{
  globalThis.window=Object.assign(new EventTarget(),{innerWidth:1000,innerHeight:500})
  globalThis.document=new EventTarget()
  t.after(()=>{delete globalThis.window;delete globalThis.document})
  const canvas=Object.assign(new EventTarget(),{setPointerCapture(){}})
  const look=new Look(),actions=[]
  const controls=input(canvas,key=>actions.push(key),null,look)
  const send=(type,pointerId,clientX,clientY,pointerType='touch',shiftKey=false)=>
    canvas.dispatchEvent(Object.assign(new Event(type),{pointerType,button:0,pointerId,clientX,clientY,shiftKey}))

  send('pointerdown',1,300,110)
  send('pointermove',1,620,300)
  assert.ok(look.held&&look.x>1&&look.y<0)
  assert.ok(actions.includes('look'))
  assert.deepEqual(controls.read(),{steering:0,brake:0,throttle:0,clutch:0})
  send('pointerdown',2,350,370)
  send('pointermove',2,510,120)
  assert.equal(controls.read().throttle,1)
  assert.equal(controls.read().steering,1)
  send('pointercancel',1)
  assert.equal(look.held,false)
  assert.equal(controls.read().throttle,1)
  send('lostpointercapture',2)
  assert.equal(controls.read().throttle,0)

  send('pointerdown',3,310,390,'mouse')
  send('pointermove',3,200,240,'mouse')
  assert.ok(look.held&&look.x<0&&look.y>0)
  assert.equal(controls.read().steering,0)
  window.dispatchEvent(new Event('blur'))
  assert.equal(look.held,false)
  send('pointerdown',4,310,190,'mouse',true)
  send('pointermove',4,140,350,'mouse',true)
  assert.equal(controls.read().steering,-1)
  assert.equal(controls.read().brake,1)
  send('pointerup',4)
  assert.equal(controls.read().steering,0)
  assert.ok(!actions.includes('tap'))
  for(const [y,kind] of [[350,'mouse'],[350,'touch'],[100,'touch']]){
    send('pointerdown',5,400,y,kind)
    send('pointermove',5,403,y,kind)
    send('pointerup',5,404,y,kind)
    send('lostpointercapture',5,404,y,kind)
    // A round trip is a drag, even if it ends over a dashboard button.
    send('pointerdown',6,400,y,kind)
    send('pointermove',6,420,y,kind)
    send('pointerup',6,400,y,kind)
  }
  assert.equal(actions.filter(a=>a==='tap').length,3)
  controls.dispose()
})
