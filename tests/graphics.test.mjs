import test from 'node:test'
import assert from 'node:assert/strict'
import * as graphics from '../src/graphics.js'

const device={name:'working device',lost:new Promise(()=>{})}

test('Safari can fail a WebGPU allocation synchronously before the device loss callback',()=>{
  const message='GPUDevice.createBuffer: Unable to create buffer.'
  for(const failure of [new RangeError(message),new DOMException(message,'OperationError'),
    new Error('GPUDevice.createTexture: Unable to create texture.')]){
    assert.equal(graphics.graphicsFailure(failure),true)
    assert.equal(graphics.graphicsDetail(failure),failure.message)
  }
  for(const unrelated of [new RangeError('Invalid array length'),
    new Error('AudioContext.createBuffer: Unable to create buffer.'),
    new DOMException('Decode failed','OperationError'),
    new TypeError('GPUDevice.createBuffer: Missing required usage')]){
    assert.equal(graphics.graphicsFailure(unrelated),false)
  }
})

test('A killed tab can recover once, preserving the cut if Safari loses history',()=>{
  for(const cut of ['skip','running']){
    const tab=new EventTarget(),stored=new Map()
    tab.history={state:null,replaceState(value){this.state=value}}
    tab.sessionStorage={getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)}
    const opening=graphics.guardOpening(tab)
    opening.commit(cut)
    assert.equal(opening.phase,cut)
    // Abrupt death doesn't send pagehide. Only the session marker survives.
    tab.history.state=null
    const attempt=graphics.guardOpening(tab,true)
    assert.equal(attempt.phase,cut)
    assert.equal(attempt.interrupted,false)
    assert.equal(graphics.guardOpening(tab,true).interrupted,true)
    // A user-requested retry gets one attempt and retains the cut.
    tab.dispatchEvent(new Event('pagehide'))
    const manual=graphics.guardOpening(tab,true)
    assert.equal(manual.interrupted,false)
    assert.equal(manual.phase,cut)
    for(let i=0;i<48;i++)manual()
    assert.deepEqual(tab.history.state,{})
    assert.equal(stored.size,0)
    manual.commit(cut)
    assert.equal(stored.size,0)
  }
})

test('The retry bound and ignition cut survive process loss with session storage blocked',()=>{
  const tab=new EventTarget()
  tab.history={state:{saved:3},replaceState(value){this.state=value}}
  Object.defineProperty(tab,'sessionStorage',{get(){throw Error('blocked')}})
  graphics.guardOpening(tab).commit('running')
  assert.equal(graphics.guardOpening(tab,true).interrupted,false)
  const blocked=graphics.guardOpening(tab,true)
  assert.equal(blocked.interrupted,true)
  assert.equal(blocked.phase,'running')
  blocked.allowRetry()
  const manual=graphics.guardOpening(tab,true)
  assert.equal(manual.interrupted,false)
  assert.equal(manual.phase,'running')
  for(let i=0;i<48;i++)manual()
  assert.deepEqual(tab.history.state,{saved:3})
})

test('Deliberate GPU replacement carries a completed key or Skip across pagehide, even without storage',()=>{
  const tab=new EventTarget()
  tab.history={state:null,replaceState(value){this.state=value}}
  for(const cut of ['skip','running']){
    const opening=graphics.guardOpening(tab)
    opening.commit(cut)
    const retry=graphics.lowRetryURL('https://example.org/',undefined,'default',opening.phase)
    tab.dispatchEvent(new Event('pagehide'))
    tab.history.state=null
    assert.equal(graphics.guardOpening(tab,true,retry.searchParams.get('gpuCut')).phase,cut)
    assert.equal(graphics.lowRetryURL(retry),null)
    assert.equal(graphics.lowRetryURL(retry,345).searchParams.has('gpuCut'),false)
  }
  assert.equal(graphics.lowRetryURL('https://example.org/?gpuCut=invalid').searchParams.has('gpuCut'),false)
})

test('An interrupted phone film stays marked through the handoff and the first driving frames',()=>{
  const tab=new EventTarget()
  const state={album:12}
  tab.history={state,replaceState(next){this.state=next}}
  const stored=new Map()
  tab.sessionStorage={setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)}
  const frame=graphics.guardOpening(tab)
  assert.equal(tab.history.state.endlessRoadOpening,true)
  assert.equal(stored.get('endlessRoadOpening'),'1')
  for(let i=0;i<47;i++)frame()
  assert.equal(tab.history.state.endlessRoadOpening,true)
  frame()
  assert.deepEqual(tab.history.state,state)
  assert.equal(stored.size,0)
  // A navigation must not poison a fresh visit in the same tab. A
  // reload of the interrupted history entry can still skip the film.
  graphics.guardOpening(tab)
  tab.dispatchEvent(new Event('pagehide'))
  assert.equal(stored.size,0)
  assert.equal(tab.history.state.endlessRoadOpening,true)
  Object.defineProperty(tab,'sessionStorage',{get(){throw Error('blocked')}})
  assert.doesNotThrow(()=>{const tick=graphics.guardOpening(tab);for(let i=0;i<50;i++)tick()})
  assert.deepEqual(tab.history.state,state)
})

function adapter(overrides={}){
  return {
    features:new Set(['core-features-and-limits','texture-compression-bc','timestamp-query','shader-f16']),
    limits:{maxSampledTexturesPerShaderStage:48,maxTextureDimension2D:16384,maxBufferSize:4294967296},
    async requestDevice(){return device},
    ...overrides
  }
}

test('Only a missing WebGPU API produces the unsupported browser message',async()=>{
  await assert.rejects(graphics.requestGraphicsDevice(undefined),graphics.WebGPUUnavailable)
  await assert.rejects(graphics.requestGraphicsDevice({requestAdapter:async()=>null}),error=>{
    assert.ok(!(error instanceof graphics.WebGPUUnavailable))
    assert.match(error.message,/adapter/i)
    return true
  })
})

test('A rejected high-performance adapter and empty low-power result reach the browser default',async()=>{
  const requests=[]
  const gpu={async requestAdapter(options){
    requests.push(options)
    if(requests.length===1)throw Error('Adapter reset')
    if(requests.length===2)return null
    return adapter()
  }}
  assert.equal(await graphics.requestGraphicsDevice(gpu),device)
  assert.deepEqual(requests,[{powerPreference:'high-performance'},{powerPreference:'low-power'},undefined])
})

test('The selected adapter supplies its own device, bounded limits and supported optional features',async()=>{
  let descriptor,calls=0
  const gpu={async requestAdapter(){
    calls++
    return adapter({async requestDevice(options){descriptor=options;return device}})
  }}
  assert.equal(await graphics.requestGraphicsDevice(gpu),device)
  assert.equal(calls,1)
  assert.deepEqual(descriptor.requiredLimits,{maxSampledTexturesPerShaderStage:21,maxTextureDimension2D:12288})
  assert.deepEqual(descriptor.requiredFeatures.sort(),['core-features-and-limits','texture-compression-bc','timestamp-query'])
})

test('A weaker second adapter never inherits the first GPU’s features or limits',async()=>{
  const requests=[]
  let descriptor
  const gpu={async requestAdapter(options){
    requests.push(options?.powerPreference)
    if(requests.length===1)return adapter({async requestDevice(){throw Error('Driver reset')}})
    return adapter({limits:{maxSampledTexturesPerShaderStage:24,maxTextureDimension2D:8192},
      features:new Set(),async requestDevice(options){descriptor=options;return device}})
  }}
  assert.equal(await graphics.requestGraphicsDevice(gpu),device)
  assert.deepEqual(requests,['high-performance','low-power'])
  assert.deepEqual(descriptor.requiredFeatures,[])
  assert.deepEqual(descriptor.requiredLimits,{maxSampledTexturesPerShaderStage:21})
})

test('A rejected optional device descriptor gets a fresh adapter and a lean retry',async()=>{
  const attempts=[]
  const gpu={async requestAdapter(options){
    if(options?.powerPreference!=='high-performance')return null
    let used=false
    return adapter({async requestDevice(descriptor){
      assert.ok(!used)
      used=true
      attempts.push(descriptor)
      if(attempts.length===1)throw Error('Optional features rejected')
      return device
    }})
  }}
  assert.equal(await graphics.requestGraphicsDevice(gpu),device)
  assert.equal(attempts.length,2)
  assert.deepEqual(attempts[1].requiredFeatures,['core-features-and-limits'])
  assert.deepEqual(attempts[1].requiredLimits,{maxSampledTexturesPerShaderStage:21})
})

test('Failures retain the device error when later adapters are unavailable',async()=>{
  const gpu={async requestAdapter(options){
    return options?.powerPreference==='high-performance'?
      adapter({async requestDevice(){throw Error('D3D device removed')}}):null
  }}
  await assert.rejects(graphics.requestGraphicsDevice(gpu),/D3D device removed/)
})

test('Recovery prefers a different adapter and works on the WebGPU baseline',async()=>{
  const attempts=[]
  const gpu={async requestAdapter(options){
    attempts.push(options?.powerPreference)
    return adapter({limits:{maxSampledTexturesPerShaderStage:16,maxTextureDimension2D:8192},
      async requestDevice({requiredLimits={},requiredFeatures=[]}={}){
        if(Object.keys(requiredLimits).length||requiredFeatures.length)throw Error('Only default capabilities available')
        return device
      }})
  }}
  assert.equal(await graphics.requestGraphicsDevice(gpu,true),device)
  assert.deepEqual(attempts,['low-power'])
})

test('Recovery can still use a high-performance adapter when other requests fail',async()=>{
  const attempts=[]
  const gpu={async requestAdapter(options){
    attempts.push(options?.powerPreference)
    return options?.powerPreference==='high-performance'?adapter():null
  }}
  assert.equal(await graphics.requestGraphicsDevice(gpu,true),device)
  assert.deepEqual(attempts,['low-power',undefined,'high-performance'])
})

test('A low-power loss demotes that hint on the next navigation',async()=>{
  const attempts=[]
  const gpu={async requestAdapter(options){
    attempts.push(options?.powerPreference)
    return attempts.length===3?adapter():null
  }}
  const url=graphics.lowRetryURL('https://example.org/',undefined,'low-power')
  assert.equal(await graphics.requestGraphicsDevice(gpu,url.searchParams.get('gpuRetry')),device)
  assert.deepEqual(attempts,[undefined,'high-performance','low-power'])
})

test('A device already lost on arrival does not reach the renderer',async()=>{
  const requests=[]
  const dead={lost:Promise.resolve({message:'Adapter removed at creation'})}
  const gpu={async requestAdapter(options){
    requests.push(options?.powerPreference)
    return requests.length===1?adapter({async requestDevice(){return dead}}):adapter()
  }}
  assert.equal(await graphics.requestGraphicsDevice(gpu),device)
  assert.deepEqual(requests,['high-performance','low-power'])
})

test('A lost-on-arrival device preserves its reason when later requests return no adapter',async()=>{
  const gpu={async requestAdapter(options){
    if(options?.powerPreference!=='low-power')return null
    return adapter({async requestDevice(){return {lost:Promise.resolve({message:'D3D device removed'})}}})
  }}
  await assert.rejects(graphics.requestGraphicsDevice(gpu,true),/D3D device removed/)
})

test('An insufficient texture limit is explained before requesting an impossible device',async()=>{
  let calls=0
  const gpu={requestAdapter:async()=>adapter({limits:{maxSampledTexturesPerShaderStage:15},
    async requestDevice(){calls++;return device}})}
  await assert.rejects(graphics.requestGraphicsDevice(gpu,true),/16.*15/)
  assert.equal(calls,0)
})

test('A browser rejection without a message still identifies the failing device request',async()=>{
  const gpu={async requestAdapter(){
    return adapter({async requestDevice(){throw new DOMException('','OperationError')}})
  }}
  await assert.rejects(graphics.requestGraphicsDevice(gpu,true),/device.*OperationError/i)
})

test('An empty device result explains what the browser failed to supply',async()=>{
  const gpu={requestAdapter:async()=>adapter({async requestDevice(){return null}})}
  await assert.rejects(graphics.requestGraphicsDevice(gpu,true),/returned no graphics device/i)
})

test('Missing capability information never causes an above-default limit request',async()=>{
  const calls=[]
  const gpu={requestAdapter:async()=>adapter({limits:{},async requestDevice(descriptor){
    calls.push(descriptor)
    return device
  }})}
  await assert.rejects(graphics.requestGraphicsDevice(gpu),graphics.GraphicsError)
  assert.deepEqual(calls,[])
  assert.equal(await graphics.requestGraphicsDevice(gpu,true),device)
  assert.deepEqual(calls,[{requiredLimits:{},requiredFeatures:[]}])
})

test('A Low preflight loss retries once, even without storage, without moving the player',()=>{
  const href='https://example.org/?quality=low&view=2&s=712#road'
  const retry=graphics.lowRetryURL(href)
  assert.equal(retry.searchParams.get('view'),'2')
  assert.equal(retry.searchParams.get('s'),'712')
  assert.equal(retry.searchParams.get('quality'),'low')
  assert.equal(retry.hash,'#road')
  assert.equal(graphics.lowRetryURL(retry),null)
  assert.equal(graphics.lowRetryURL('https://example.org/').searchParams.has('s'),false)
  assert.equal(graphics.lowRetryURL(retry,819.7).searchParams.get('s'),'820')
})

test('Loss at init reports the original cause once, even before Three installs its backend device',async()=>{
  const lost=Promise.withResolvers(),reported=[]
  const renderer={backend:{device:null}}
  graphics.watchGraphics(renderer,info=>reported.push(info.message),{lost:lost.promise})
  lost.resolve({message:'GPU reset during camera setup'})
  await lost.promise
  renderer.onDeviceLost({message:'second signal'})
  assert.deepEqual(reported,['GPU reset during camera setup'])
  assert.equal(renderer._isDeviceLost,true)
})

test('An internal driver error initiates recovery even without a device loss signal',()=>{
  const reports=[],losses=[]
  const renderer={onError:info=>reports.push(info)}
  const event=new Event('uncapturederror',{cancelable:true})
  graphics.watchGraphics(renderer,info=>losses.push(info.message),{...device,destroy(){}})
  renderer.onError({type:'GPUInternalError',message:'Graphics driver reset',originalEvent:event})
  renderer.onDeviceLost({message:'Device lost'})
  assert.deepEqual(losses,['Graphics driver reset'])
  assert.ok(event.defaultPrevented)
  assert.equal(reports.length,0)
})

test('Uncaptured validation failures can reject setup from the first upload through the film',()=>{
  const events=new AbortController(),reports=[],failures=[]
  const renderer={onError:e=>reports.push(e.message)}
  const fault={type:'GPUValidationError',message:'Invalid pipeline layout'}
  graphics.watchGraphics(renderer,e=>failures.push(e),{...device,destroy(){}},events.signal)
  renderer.onError(fault)
  assert.equal(failures.length,1)
  assert.ok(failures[0] instanceof graphics.GraphicsError)
  assert.match(failures[0].message,/Invalid pipeline layout/)
  assert.deepEqual(reports,[])
  // Once the loader has gone, ordinary validation reports should not
  // turn into a driver disconnect or interrupt a working drive.
  events.abort()
  const next={onError:e=>reports.push(e.message)}
  graphics.watchGraphics(next,e=>failures.push(e),device,events.signal)
  next.onError(fault)
  assert.deepEqual(reports,[fault.message])
  assert.equal(failures.length,1)
})
