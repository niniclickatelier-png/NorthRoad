import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const {URL_BASE='http://localhost:4178/',N=3}=process.env
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage({viewport:{width:1344,height:756}})
  await page.routeWebSocket(/./,()=>{})
  page.setDefaultTimeout(120000)
  const errors=[]
  page.on('console',m=>{
    if(['error','warning'].includes(m.type())){
      if(errors.length<8)console.warn(m.type(),m.text().slice(0,420))
      if(m.type()==='error'||m.text().includes('GPU'))errors.push(m.text())
    }
  })
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(URL_BASE+'?s=7521&paused&clean')
  await page.waitForFunction(()=>!!window.ready)
  await page.evaluate(()=>window.ready)
  const samples=await page.evaluate(async n=>{
    const {rt,preset,drive}=longway
    const {renderer,sun,cube}=rt.world
    const gpuSize=t=>renderer.backend.get(t).texture.width
    const sizes=[]
    // At this station stageTerrain primes one future tile an attribute
    // per exposure. Complete both meshes before measuring resize deltas.
    for(let i=0;i<18;i++)await rt.render(drive.state,{},1/24)
    const callback=async(q,w)=>{
      preset(q)
      rt.resize(w,w*9/16)
      await rt.render(drive.state,{},1/24,true)
      const {uniformBuffers,textures,programs,total,attributes,indexAttributes}=renderer.info.memory
      sizes.push({q,w,contexts:Object.keys(renderer._renderContexts._renderContexts).length,
        maps:sun.levels.map(x=>gpuSize(x.node.value)).join('/'),cube:gpuSize(cube.texture),
        attributes,indexAttributes,uniformBuffers,textures,programs,MB:Math.round(total/1e6)})
    }
    for(let i=0;i<n;i++){
      await callback('high',1440)
      await callback('low',960)
      await callback('medium',1280)
      await callback('high',1344)
    }
    return sizes
  },+N)
  console.table(samples)
  assert.equal(errors.length,0)
  for(const row of samples){
    const expected={high:['3072/3072/2048',512],medium:['2304/3072/2048',384],low:['1536/2048/2048',256]}
    assert.deepEqual([row.maps,row.cube],expected[row.q])
    assert.equal(row.contexts,samples[0].contexts)
    assert.equal(row.attributes,samples[0].attributes)
    assert.equal(row.indexAttributes,samples[0].indexAttributes)
  }
  const last=samples.at(-1)
  assert.ok(last.uniformBuffers<=samples[3].uniformBuffers+10)
  assert.ok(last.textures<=samples[3].textures+1)
  assert.ok(last.MB<=samples[3].MB+1)
}finally{await browser.close()}
