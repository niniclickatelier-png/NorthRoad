import {focusSelector,listeners} from './platform.js'
import {clamp} from './route.js'
import {mobile} from './picture.js'
const driving=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyA','KeyD','KeyW','KeyS','KeyX'])
const dead=(v,d=.109)=>Math.sign(v)*clamp((Math.abs(v)-d)/(1-d))

export function input(canvas,action,gesture,look){
  const down=new Set(),subs=new AbortController()
  const on=listeners(subs.signal)
  const pointer={id:null,start:0,y:0,x:0,speed:0}
  const gaze={id:null,x:0,y:0}
  const centre=()=>{
    if(gaze.id===null)return
    gaze.id=null
    look.release()
  }
  const release=()=>{
    if(pointer.touch)gesture?.()
    pointer.touch=false
    pointer.id=null
    pointer.x=pointer.speed=0
  }
  const clear=()=>{down.clear();release();centre()}
  on(window,'blur',clear)
  on(document,'visibilitychange',clear)
  on(window,'keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return
    if(e.target.matches('input,select,textarea')&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(e.code))return
    if(e.code==='Space'&&e.target.matches('button,summary')&&e.target.matches(focusSelector))return
    if(driving.has(e.code)){
      e.preventDefault()
      if(!e.repeat)action('driving')
      down.add(e.code)
    }else if(!e.repeat&&action(e.code.replace(/^Numpad([0-5])$/,'Digit$1'),e))e.preventDefault()
  })
  on(window,'keyup',e=>down.delete(e.code))
  on(canvas,'pointerdown',e=>{
    if(e.button!==0)return
    // Assign the role once. Two thumbs can steer and look independently
    // even when an accelerating finger crosses the middle of the screen.
    const touch=mobile||e.pointerType==='touch'
    const viewing=touch?e.clientY<window.innerHeight*.5:!e.shiftKey
    const drag=viewing?gaze:pointer
    if(drag.id!==null)return
    canvas.setPointerCapture(e.pointerId)
    drag.id=e.pointerId
    drag.start=e.clientX
    drag.originY=drag.y=e.clientY
    drag.tapped=e.timeStamp
    if(viewing){
      gaze.x=e.clientX
      look.begin()
    }else pointer.touch=e.pointerType==='touch'
  })
  on(canvas,'pointermove',e=>{
    if(e.pointerId===gaze.id){
      if(gaze.tapped!==-Infinity&&Math.hypot(e.clientX-gaze.start,e.clientY-gaze.originY)<=7)return
      gaze.tapped=-Infinity
      look.drag((e.clientX-gaze.x)/window.innerWidth,(e.clientY-gaze.y)/window.innerHeight)
      gaze.x=e.clientX;gaze.y=e.clientY
      action('look')
      return
    }
    if(e.pointerId!==pointer.id)return
    if(Math.hypot(e.clientX-pointer.start,e.clientY-pointer.y)>7)pointer.tapped=-Infinity
    const w=Math.min(156,window.innerWidth*.19)
    const h=Math.min(135,window.innerHeight*.23)
    pointer.x=dead((e.clientX-pointer.start)/w,.045)
    pointer.speed=dead((pointer.y-e.clientY)/h,.17)
    if(pointer.touch)gesture?.(pointer)
  })
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])on(canvas,ev,e=>{
    const drag=e.pointerId===gaze.id?gaze:e.pointerId===pointer.id?pointer:null
    if(!drag)return
    const tap=ev==='pointerup'&&e.timeStamp-drag.tapped<480&&
      Math.hypot(e.clientX-drag.start,e.clientY-drag.originY)<=7
    if(drag===gaze)centre()
    else release()
    if(tap)action('tap',e)
  })
  const has=(a,b)=>+(down.has(a)||down.has(b))
  const buttons={0:'Space',2:'KeyC',3:'KeyR',4:'BracketLeft',5:'BracketRight',9:'KeyP',12:'KeyE',13:'KeyQ'}
  const sample={steering:0,brake:0,throttle:0,clutch:0}
  const last=[]
  const mapping=Object.entries({...buttons,10:'KeyL',11:'KeyB'})
  let gamepads=!!navigator.getGamepads
  function read(){
    let pad
    // A host app can deny Gamepad access even when touch is allowed.
    if(gamepads)try{
      for(const p of navigator.getGamepads())if(p?.connected){pad=p;break}
    }catch{gamepads=false}
    let horizontal=0,accel=0,brake=0,clutch=0
    if(pad){
      const button=i=>pad.buttons[i]?.value||0
      for(const [i,code] of mapping){
        const pressed=button(i)>.43
        if(pressed&&!last[i])action(code)
        last[i]=pressed
      }
      horizontal=dead(pad.axes[0]||0)+button(15)-button(14)
      accel=dead(button(7),.035)
      brake=dead(button(6),.035)
      clutch=button(1)
    }else last.length=0
    sample.steering=clamp(has('ArrowRight','KeyD')-has('ArrowLeft','KeyA')+horizontal+pointer.x,-1,1)
    sample.throttle=Math.max(has('ArrowUp','KeyW'),pointer.speed,accel)
    sample.brake=Math.max(has('ArrowDown','KeyS'),-pointer.speed,brake)
    sample.clutch=Math.max(+down.has('KeyX'),clutch)
    return sample
  }
  return {clear,read,dispose(){subs.abort()}}
}
