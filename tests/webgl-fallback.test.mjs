import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8')
const main=read('../src/main.js')
const media=read('../src/media.js')
const webglAssets=read('../src/webgl/assets.js')
const webglCar=read('../src/webgl/targa.js')
const webglRenderer=read('../src/webgl/renderer.js')
const webgpuAssets=read('../src/assets.js')

test('a WebGPU adapter failure switches once to a fresh WebGL 2 page',()=>{
  assert.ok(main.includes("adapterUnavailable=!context&&!params.has('renderer')"))
  assert.ok(main.includes("/WebGPU couldn’t (?:access a graphics adapter|create a graphics device)/"))
  assert.ok(main.includes("url.searchParams.set('renderer','webgl2')"))
  assert.ok(main.includes("location.replace(url)"))
  assert.ok(main.includes("if(webgl&&!context)return showBrowserHelp()"))
})
test('the WebGL fallback constructs the NorthRoad Peugeot without a missing GLB',()=>{
  assert.match(webglAssets,/import \{peugeot207\} from '\.\.\/peugeot207\.js'/)
  assert.match(webglAssets,/add\('targa',null,peugeot207,true\)/)
  assert.match(webglAssets,/file\.virtual\?0:mediaSize\(file\.path\)/)
  assert.match(webglAssets,/f\.virtual\?f\.decode\(\):await media\(/)
  assert.doesNotMatch(webglAssets,/models\/webgl\/targa\.glb/)
  assert.match(webglCar,/a\.targa\.userData\.northroadPeugeot/)
  assert.match(webglCar,/numberPlate\(true,isPeugeot\)/)
  assert.match(webglCar,/rack\.visible=false/)
  assert.match(webglRenderer,/auto=targa\(scene,a,light\)/)
})

test('both render paths use the same procedural NorthRoad vehicle',()=>{
  assert.match(webgpuAssets,/import \{peugeot207\} from '\.\/peugeot207\.js'/)
  assert.match(webgpuAssets,/name==='targa'/)
  assert.match(webgpuAssets,/virtual\?decode\(\):await media\(/)
  assert.match(webglAssets,/add\('targa',null,peugeot207,true\)/)
})

test('missing media manifests report the path instead of throwing on undefined.bytes',()=>{
  assert.match(media,/if\(!entry\)throw new Error\('Missing media manifest entry for '\+path\)/)
  assert.match(media,/export const compactPath=path=>files\[path\]\?\.compact\?\?path/)
  assert.match(media,/export const previewPath=path=>files\[path\]\?\.preview\?\?path/)
})
