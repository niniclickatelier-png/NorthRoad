import test from 'node:test'
import assert from 'node:assert/strict'
import {browserAdvice,driveLink,webGPUMissing} from '../src/browser-help.js'
import {touchDevice} from '../src/picture.js'

const mac='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15'
const phone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15'
const safari=version=>' Version/'+version+' Mobile/15E148 Safari/604.1'

test('Only a missing API warrants browser help, even inside an app',()=>{
  assert.ok(webGPUMissing({}))
  assert.ok(webGPUMissing({gpu:null}))
  assert.equal(webGPUMissing({userAgent:phone+' Twitter for iPhone',gpu:{requestAdapter:()=>null}}),false)
  assert.equal(webGPUMissing({get gpu(){throw new Error('Access denied')}}),false)
})

test('A desktop iPad stays on the tablet budget with a trackpad and gets compass guidance',()=>{
  const userAgent=mac+' Version/26.0 Safari/605.1.15'
  for(const maxTouchPoints of [1,5]){
    assert.ok(touchDevice(false,userAgent,maxTouchPoints))
    const help=browserAdvice({userAgent,maxTouchPoints})
    assert.ok(help.safari)
    assert.match(help.label,/iPadOS 26/)
    assert.match(help.detail,/compass/i)
    assert.doesNotMatch(help.detail,/this in-app browser/i)
  }
  assert.equal(touchDevice(false,userAgent,0),false)
  assert.ok(!browserAdvice({userAgent,maxTouchPoints:0}).safari)
  assert.ok(touchDevice(false,'AppleWebKit/605.1.15',5,'MacIntel'))
  assert.ok(!browserAdvice({userAgent:'Linux; Android 16; wv',maxTouchPoints:5,platform:'MacIntel'}).safari)
})

test('Old iOS and iPadOS give upgrade steps and an alternative device',()=>{
  for(const [userAgent,os] of [[mac+' Version/18.5 Safari/605.1.15','iPadOS'],
    [phone+safari('18.6'),'iOS'],[phone.replace('18_6','16_5')+' Mobile/15E148','iOS'],
    [phone.replace('18_6','18_2')+' Mobile/15E148 Telegram/11','iOS']]){
    const help=browserAdvice({userAgent,maxTouchPoints:5})
    assert.equal(help.title,'Update '+os)
    assert.ok(help.detail.includes(os+' 26'))
    assert.match(help.detail,/Software Update/)
    assert.match(help.detail,/Chrome or Safari/)
    if(userAgent.includes('Telegram'))assert.ok(help.safari)
  }
})

test('Frozen OS versions and embedded browsers do not imply outdated software',()=>{
  for(const suffix of [safari('26.1'),' Mobile/15E148',' Mobile/15E148 Telegram/12.0',
    safari('26.0')+' Twitter for iPhone',' CriOS/147.0 Mobile/15E148 Safari/604.1']){
    const help=browserAdvice({userAgent:phone+suffix})
    assert.ok(help.safari)
    assert.match(help.label,/iOS 26/)
    assert.doesNotMatch(help.title,/Update/)
    if(/Telegram|Twitter/.test(suffix))assert.match(help.detail,/in-app/i)
  }
})

test('Only an insecure context recommends HTTPS and handoff keeps the route without recovery flags',()=>{
  assert.match(browserAdvice({userAgent:phone},false).detail,/HTTPS/)
  const help=browserAdvice({userAgent:'Chrome/159'})
  assert.doesNotMatch(help.detail,/HTTPS/)
  assert.ok(!help.safari)
  assert.match(help.detail,/WebGPU/)
  assert.equal(driveLink('https://host.test/play?s=890&gpuRetry=1&quality=low&gpuCut=skip#lake'),
    'https://host.test/play?s=890&quality=low#lake')
  assert.equal(driveLink('http://host.test/?view=2'),'https://host.test/?view=2')
})
