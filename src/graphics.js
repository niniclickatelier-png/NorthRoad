import {allocationFailure} from './gpu-allocation.js'
import {mobile} from './picture.js'

export class WebGPUUnavailable extends Error {
  constructor(){
    super('WebGPU isn’t available on this page. Open it over HTTPS in a browser with WebGPU enabled.')
  }
}

export class GraphicsError extends Error {}

export function graphicsFailure(error){
  return error instanceof GraphicsError||allocationFailure(error)||
    ['AbortError','GPUInternalError','GPUPipelineError','GPUValidationError'].includes(error?.name)
}

export function graphicsDetail(error){
  if(error?.reason==='destroyed'&&!error.message)return 'The browser released the graphics device.'
  return error?.message||error?.reason||error?.type||error?.name||
    (typeof error==='string'&&error)||'The graphics device disconnected.'
}

// Chrome on Windows can return the same hardware for all three hints.
// Change both the order and the device requirements after a loss. The
// reduced road and snow shaders fit the 16 default sampled texture slots.
export const fullTextureSlots=21
const defaultTextureSlots=16
function adapterOrder(recovery){
  const hints=['high-performance','low-power','default']
  if(!recovery)return hints
  const last=hints.includes(recovery)?recovery:'high-performance'
  return ['low-power','default','high-performance'].filter(hint=>hint!==last).concat(last)
}
export async function requestGraphicsDevice(gpu,recovery=false,selected){
  if(gpu==null)throw new WebGPUUnavailable()
  const textures=recovery?defaultTextureSlots:fullTextureSlots
  let preferences=adapterOrder(recovery)
  let adapterError,deviceError,loss
  for(const minimal of [false,true]){
    const retry=[]
    for(const powerPreference of preferences){
      let adapter
      try{
        adapter=await gpu.requestAdapter(powerPreference==='default'?undefined:{powerPreference})
      }catch(error){
        adapterError=graphicsDetail(error)
        continue
      }
      if(!adapter)continue
      const {limits,features}=adapter
      const available=limits?.maxSampledTexturesPerShaderStage??defaultTextureSlots
      if(available<textures){
        adapterError='The terrain needs '+textures+' sampled textures per shader stage. This adapter supports '+available+'.'
        continue
      }
      const requiredLimits=recovery?{}:{maxSampledTexturesPerShaderStage:textures}
      const requiredFeatures=[]
      if(!recovery&&features?.has('core-features-and-limits'))requiredFeatures.push('core-features-and-limits')
      if(!recovery&&!minimal){
        if(features?.has('texture-compression-bc'))requiredFeatures.push('texture-compression-bc')
        if(features?.has('timestamp-query'))requiredFeatures.push('timestamp-query')
        if(!mobile&&limits.maxTextureDimension2D>=12288)requiredLimits.maxTextureDimension2D=12288
      }
      let device
      try{
        device=await adapter.requestDevice({requiredFeatures,requiredLimits})
        if(!device)throw new Error('The browser returned no graphics device.')
        // requestDevice can resolve *after* device.lost. Never give a
        // dead device to Three, even for one configuration or upload.
        const lost=await Promise.race([device.lost,null])
        if(lost){
          loss=lost
          continue
        }
      }catch(error){
        deviceError=graphicsDetail(error)
        // Some drivers reject an advertised feature. Retry only those
        // candidates, with a fresh adapter and no optional requests.
        if(requiredLimits.maxTextureDimension2D||requiredFeatures.some(f=>f!=='core-features-and-limits'))retry.push(powerPreference)
        continue
      }
      selected?.(powerPreference)
      return device
    }
    preferences=retry
  }
  if(loss)throw new DOMException('WebGPU lost the device during startup. '+graphicsDetail(loss),'AbortError')
  if(deviceError)throw new GraphicsError('WebGPU couldn’t create a graphics device. '+deviceError)
  throw new GraphicsError('WebGPU couldn’t access a graphics adapter. '+(adapterError||'Close other graphics-heavy tabs and try again.'))
}

// A navigation releases the lost device, canvas and workers together.
// Bound automatic recovery even when already on Low or storage is blocked.
// Deliberate restarts during a drive always carry the current station.
const committed=phase=>phase==='skip'||phase==='running'
export function lowRetryURL(href,station,preference,phase){
  const url=new URL(href)
  if(station===undefined&&url.searchParams.has('gpuRetry'))return null
  if(station!==undefined)url.searchParams.set('s',Math.round(station))
  url.searchParams.set('quality','low')
  url.searchParams.set('gpuRetry',preference==='low-power'||preference==='default'?preference:'1')
  // replace() creates a new history entry and pagehide clears tab state.
  // Carry only the cut, never the diagnostic, across this deliberate hop.
  if(station===undefined&&committed(phase))url.searchParams.set('gpuCut',phase)
  else url.searchParams.delete('gpuCut')
  return url
}

// A driver reset can leave the next document with only a null adapter.
// Carry the original diagnostic for one navigation, never in a shareable
// URL. The retry bound above is independent of access to tab storage.
const failureKey='endlessroad.graphics.previous'
export function restartGraphics(url,detail){
  try{sessionStorage.setItem(failureKey,detail.slice(0,512))}catch{}
  location.replace(url)
}
export function previousGraphicsFailure(){
  try{
    const detail=sessionStorage.getItem(failureKey)
    sessionStorage.removeItem(failureKey)
    return detail
  }catch{}
}

// On phones the title and the WebGPU camera share memory until the
// handoff. Mark this history entry, with a backup for a process restart
// that loses history.state. 100% only means that the drive is available.
// Keep the guard until two seconds of actual driving frames have retired.
export function guardOpening(tab=mobile?window:null,recovering=false,previousCut){
  if(!tab)return
  const key='endlessRoadOpening',cut='endlessRoadCut',retry='endlessRoadResuming'
  const read=id=>{
    try{return tab.sessionStorage.getItem(id)}catch{}
  }
  const phase=committed(previousCut)?previousCut:tab.history.state?.[cut]||read(cut)
  const interrupted=recovering&&(tab.history.state?.[retry]===true||read(retry)==='1')
  function clearTab(){
    try{for(const k of [key,cut,retry])tab.sessionStorage.removeItem(k)}catch{}
  }
  function mark(id,value){
    try{tab.history.replaceState({...tab.history.state,[id]:value},'')}catch{}
    try{tab.sessionStorage.setItem(id,value===true?'1':value)}catch{}
  }
  mark(key,true)
  // Restore both copies when WebKit lost one of them. A manual retry
  // after a second interruption must remember an intentional Skip too.
  if(committed(phase))mark(cut,phase)
  // Only an abrupt process death leaves this flag behind. A manual
  // retry or a deliberate navigation gets another attempt on Low.
  if(recovering)mark(retry,true)
  function allowRetry(){
    // Some browsers have already detached the document by pagehide.
    // Run this on the Retry button too, while replaceState still works.
    try{tab.sessionStorage.removeItem(retry)}catch{}
    if(!tab.history.state?.[retry])return
    try{
      const state={...tab.history.state}
      delete state[retry]
      tab.history.replaceState(state,'')
    }catch{}
  }
  function leaving(event){
    clearTab()
    if(!event.persisted)allowRetry()
  }
  tab.addEventListener('pagehide',leaving,{once:true})
  let frames=0
  function presented(){
    if(++frames!==48)return
    tab.removeEventListener('pagehide',leaving)
    clearTab()
    try{
      const state={...tab.history.state}
      delete state[key]
      delete state[cut]
      delete state[retry]
      tab.history.replaceState(state,'')
    }catch{}
    return true
  }
  function commit(value){
    if(!committed(value)||frames>=48)return
    presented.phase=value
    mark(cut,value)
  }
  return Object.assign(presented,{phase,interrupted,commit,allowRetry})
}

// Safari can terminate the entire tab before device.lost fires. Mark only
// the risky interval, and only in this tab. Normal reloads run pagehide.
export function highTrial(tab=mobile?window:null){
  const key='endlessroad.high.pending'
  let interrupted=false,pending=false,timer
  if(tab){
    try{interrupted=tab.sessionStorage.getItem(key)==='1'}catch{}
    tab.addEventListener('pagehide',clear)
  }
  function clear(){
    pending=false
    clearTimeout(timer)
    if(tab)try{tab.sessionStorage.removeItem(key)}catch{}
  }
  function begin(quality){
    if(!tab)return
    if(quality!=='high')return clear()
    pending=true
    clearTimeout(timer)
    try{tab.sessionStorage.setItem(key,'1')}catch{}
  }
  function running(){
    if(!pending)return
    clearTimeout(timer)
    timer=setTimeout(clear,8000)
  }
  return {interrupted,begin,running,clear}
}

// Three reports a device loss and uncaptured driver errors through
// separate callbacks. The device promise also covers explicit destruction.
export function watchGraphics(renderer,recover,device=renderer.backend.device,loading){
  const report=renderer.onError
  let lost=false
  function disconnect(info){
    if(lost)return
    lost=true
    // Keep r188's guard against submitting further passes, including
    // temporary render targets inside a pending compileAsync.
    renderer._isDeviceLost=true
    recover(info)
  }
  renderer.onDeviceLost=disconnect
  device.lost.then(disconnect)
  renderer.onError=info=>{
    // Watch validation from the first pipeline through the film, including
    // world assembly before the first camera exists. Keep Three's normal
    // diagnostics after the loader hands control to the driver.
    const validation=info.type==='GPUValidationError'&&loading&&!loading.aborted
    if(!validation&&info.type!=='GPUOutOfMemoryError'&&info.type!=='GPUInternalError')return report.call(renderer,info)
    info.originalEvent?.preventDefault()
    if(lost)return
    disconnect(validation?new GraphicsError('WebGPU validation failed. '+graphicsDetail(info)):info)
    device.destroy()
  }
}

export function offerRestart(station,detail,preference){
  const dialog=document.querySelector('#recover')
  dialog.oncancel=e=>e.preventDefault()
  if(detail)dialog.querySelector('p').textContent=detail+' Restart here with reduced graphics memory use.'
  dialog.querySelector('button').onclick=()=>restartGraphics(lowRetryURL(location.href,station,preference),detail)
  if(dialog.showModal)dialog.showModal()
  else dialog.setAttribute('open','')
}
