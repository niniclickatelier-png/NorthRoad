import test from 'node:test'
import assert from 'node:assert/strict'
import {useWebGL,openWebGL} from '../src/render-path.js'
import {browserAdvice,driveLink} from '../src/browser-help.js'
import {corridor,glDimensions} from '../src/webgl/budget.js'
import {LENGTH,TILE} from '../src/route.js'
import {imprint,SPAN,SOIL_W,SOIL_H} from '../src/sod.js'

test('WebGL2 is automatic when the API is absent and never competes with a working WebGPU canvas',()=>{
  assert.equal(useWebGL({}),true)
  assert.equal(useWebGL({gpu:null}),true)
  assert.equal(useWebGL({gpu:{requestAdapter(){}}}),false)
  assert.equal(useWebGL({get gpu(){throw Error('blocked')}}),false)
  assert.equal(useWebGL({gpu:{}},new URLSearchParams('renderer=webgl2')),true)
  assert.equal(openWebGL({getContext(){throw Error('restricted')}}),null)
  assert.equal(openWebGL({getContext(){return null}}),null)
  const calls=[]
  const gl={isContextLost:()=>false}
  assert.equal(openWebGL({getContext(...args){calls.push(args);return gl}}),gl)
  assert.deepEqual(calls,[['webgl2',{alpha:false,antialias:true,depth:true,stencil:false,powerPreference:'low-power'}]])
  assert.equal(openWebGL({getContext(){return {isContextLost:()=>true}}}),null)
  const aa=[]
  const limited={getContext(type,opts){aa.push(opts.antialias);return opts.antialias?null:gl}}
  assert.equal(openWebGL(limited),gl)
  assert.deepEqual(aa,[true,false])
  aa.length=0
  assert.equal(openWebGL(limited,false),gl)
  assert.deepEqual(aa,[false])
})

test('No graphics backend gives iPad troubleshooting steps and a clean Safari handoff',()=>{
  for(const v of ['17.0','26.1']){
    const advice=browserAdvice({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X) Version/'+v+' Safari/605.1',maxTouchPoints:5})
    assert.ok(advice.safari)
    assert.match(advice.detail,/WebGL/)
    assert.match(advice.detail,/Feature Flags.*WebGPU/)
    assert.match(advice.label+' '+advice.detail,/iPadOS 26/)
  }
  assert.equal(driveLink('https://example.org/?s=34&renderer=webgl2&gpuRetry=1'),'https://example.org/?s=34')
})

test('WebGL2 uses one bounded screen buffer even with tablet or desktop DPR',()=>{
  for(const [w,h] of [[1024,1366],[844,390],[2560,1440],[375,636],[3840,2160]]){
    const {width,height,scale}=glDimensions(w,h,3)
    assert.ok(width*height<=420000)
    assert.equal(scale,1)
    assert.ok(Math.abs(width/height-w/h)<.02)
    assert.deepEqual(glDimensions(h,w,3),{width:height,height:width,scale:1})
  }
})

test('Bounded WebGL2 corridor spans lap seams, includes tunnels and keeps the road continuous',()=>{
  for(const s of [0,2000,5390,12130,19600,LENGTH-1,LENGTH*7]){
    const jobs=corridor(s),tiles=jobs.filter(Number.isInteger)
    assert.equal(new Set(tiles).size,tiles.length)
    assert.ok(tiles.length<=14)
    const here=Math.floor(s/TILE)
    for(let id=here-2;id<=here+8;id++)assert.ok(tiles.includes(id))
    if(s===12130)assert.ok(jobs.some(job=>job.bore===0))
  }
})

test('The WebGL terrain index joins each of the four edges to the corresponding coarser patch',async()=>{
  const {summitIndex}=await import('../src/webgl/valley.js')
  for(let y=0;y<=16;y++)for(let x=0;x<=8;x++){
    assert.equal(summitIndex(x,y,0),y*9+x)
    assert.equal(summitIndex(x,y,15),9*(x===0||x===8?y&~1:y)+(y===0||y===16?x&~1:x))
  }
  assert.equal(summitIndex(1,0,1),0)
  assert.equal(summitIndex(1,16,2),144)
  assert.equal(summitIndex(0,1,4),0)
  assert.equal(summitIndex(8,1,8),8)
})

test('Roadside contact shadows keep their position in both full and small terrain masks',()=>{
  for(const [width,height] of [[128,256],[SOIL_W,SOIL_H]]){
    const stamps=[-SPAN/4,TILE/4,1.5,1,SPAN/4,3*TILE/4,1.5,1]
    const data=imprint(stamps,width,height)
    const weight=(u,v)=>data[2*(v*height*width+u*width)]
    assert.ok(weight(.25,.25)>200)
    assert.ok(weight(.75,.75)>200)
    assert.equal(weight(.5,.5),0)
    assert.equal(weight(.75,.25),0)
  }
})

test('The CPU survey produces transferable surfaces and bounded scenery without storage buffers',async()=>{
  const {scenery}=await import('../src/webgl/scenery.js')
  const tile=scenery(35)
  assert.equal(tile.sod.byteLength,128*256*2)
  assert.ok(tile.sod.some(x=>x>0))
  assert.ok(tile.rail.length>=16)
  assert.equal(tile.rail.length%16,0)
  assert.ok(tile.rock.length<=512*16)
  assert.ok(tile.grass.length<=1800*8&&tile.shrubs.length<=2700*8&&tile.conifers.length<=3500*8)
  assert.ok(!tile.sward&&!tile.highCrowns&&!tile.points)
  for(const part of [tile.ground,tile.road,scenery({bore:0}).roof]){
    const {p,idx,uv,state,n}=part
    assert.equal(p.length,n.length)
    assert.equal(uv.length/2,state.length/4)
    assert.ok(idx.every(i=>i<p.length/3))
    assert.ok(p.every(Number.isFinite))
  }
  for(const water of [0,1,2,3]){
    const {p,index}=scenery({water,lap:1})
    assert.ok(index.length>0&&index.every(i=>i<p.length/3))
    assert.ok(p.every(Number.isFinite))
  }
})

test('WebGL streaming reaches shaders and first frame without a phantom WebGPU probe step',async()=>{
  const {viewProgress}=await import('../src/load-progress.js')
  const gl=(stage,n=0)=>viewProgress(true,stage,n,14,true)
  assert.ok(gl('chunks')<gl('chunks',7))
  assert.equal(gl('chunks',14),gl('shaders'))
  assert.equal(gl('shaders',14),gl('frame'))
  assert.ok(gl('frame',14)<=100)
})

test('Aborting a film or drive explicitly removes its controls on older WebKit',async()=>{
  const {listeners}=await import('../src/platform.js')
  const signal=new AbortController()
  const target=new EventTarget()
  let taps=0
  const on=listeners(signal.signal)
  on(target,'tap',()=>taps++)
  target.dispatchEvent(new Event('tap'))
  signal.abort()
  on(target,'tap',()=>taps++)
  target.dispatchEvent(new Event('tap'))
  assert.equal(taps,1)
})
