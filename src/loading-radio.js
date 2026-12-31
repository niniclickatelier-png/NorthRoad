import {listeners} from './platform.js'
import {icon} from './icons.js'

// A browser can leave resume() pending until a gesture. Observe a silent
// context first, without starting a download or waiting on it to boot.
export function loadingRadio(root,sound,autoplay,signal){
  const bind=listeners(signal)
  const listen=root.querySelector('#listen'),label=listen.querySelector('span')
  const next=root.querySelector('#tune-next')
  next.innerHTML=icon('next')
  let candidate,failed=false
  function show(){
    const on=sound.enabled&&!sound.stopped&&sound.ctx?.state==='running'
    const playing=on&&!!sound.live
    listen.setAttribute('aria-pressed',String(!!on))
    label.textContent=playing?sound.title:on?'Tuning in…':failed?'Retry radio':'Listen while loading'
    listen.setAttribute('aria-label',on?'Pause radio · '+label.textContent:label.textContent)
    listen.title=on?'Pause radio':label.textContent
    next.hidden=!playing
  }
  function unavailable(){
    failed=true
    if(sound.enabled&&!sound.live)sound.toggle(false)
    show()
  }
  sound.onSong=show
  sound.error=unavailable
  function play(){
    try{
      failed=false
      if(candidate)candidate.onstatechange=null
      // Keep resume() on the original click stack for Safari.
      sound.listen(candidate)
      candidate=null
      sound.ctx.onstatechange=show
      show()
    }catch{unavailable()}
  }
  function attempt(){
    if(!autoplay||document.hidden||!sound.gain||!sound.level||sound.ctx)return
    try{
      candidate??=new AudioContext({latencyHint:'interactive'})
      const check=()=>{
        if(candidate?.state==='running'&&!document.hidden)play()
      }
      candidate.onstatechange=check
      check()
    }catch{} // A gesture may still allow creation on this device.
  }
  bind(listen,'click',()=>{
    if(sound.enabled&&sound.ctx.state==='running'){
      sound.toggle(false)
      show()
    }else play()
  })
  bind(next,'click',()=>sound.next())
  bind(document,'visibilitychange',()=>{
    sound.pause(document.hidden)
    if(!document.hidden)attempt()
    show()
  })
  attempt()
  return function release(){
    if(candidate){
      candidate.onstatechange=null
      candidate.close().catch(()=>{})
      candidate=null
    }
    if(sound.ctx)sound.ctx.onstatechange=null
    sound.onSong=()=>{}
    sound.error=()=>{}
  }
}
