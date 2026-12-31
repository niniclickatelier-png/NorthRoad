// Install before navigation, including the first shader compilation.
// The browser runners already fail on console errors. Some WebKit
// versions expose device errors as events without a console entry.
export async function watchGPU(page){
  await page.addInitScript(()=>{
    if(!globalThis.GPUAdapter)return
    const request=GPUAdapter.prototype.requestDevice
    GPUAdapter.prototype.requestDevice=async function(...args){
      const device=await request.apply(this,args)
      device.addEventListener('uncapturederror',e=>console.error('WebGPU',e.error.message))
      device.lost.then(e=>{
        if(e.reason!=='destroyed')console.error('Graphics device lost',e.message)
      })
      return device
    }
  })
}

// Keep gesture requirements, decoding, metering and the real graph.
// Silence only the final output, including in Playwright WebKit.
export async function muteSpeakers(page,startMuted=false){
  await page.addInitScript(muted=>{
    if(!/^https?:/.test(location.protocol))return
    if(muted)localStorage.setItem('longway.prefs',JSON.stringify({muted:true}))
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(...args){
      if(args[0]===this.context.destination){
        const silence=this.context.createGain()
        silence.gain.value=0
        connect.call(silence,args[0])
        args[0]=silence
      }
      return connect.apply(this,args)
    }
  },startMuted)
}
