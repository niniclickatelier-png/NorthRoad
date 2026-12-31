import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const hud=readFileSync(new URL('../src/hud.js',import.meta.url),'utf8')
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8')

test('every HUD click handler has a corresponding rendered element',()=>{
  const start=hud.indexOf('  const click={')
  assert.notEqual(start,-1,'click-handler map exists')
  const end=hud.indexOf('\n  }',start)
  assert.ok(end>start,'click-handler map closes')
  const block=hud.slice(start,end)
  const keys=[...block.matchAll(/^\s*([A-Za-z][\w-]*):\s*\(/gm)].map(match=>match[1])
  assert.ok(keys.length>0)
  for(const key of keys){
    const generatedButton=new RegExp("button\\('"+key+"'[,)]").test(hud)
    const literalId=new RegExp('id=["\\\\\\']'+key+'["\\\\\\']').test(hud)
    assert.ok(generatedButton||literalId,'HUD element '+key+' must exist')
  }
})

test('NorthRoad does not register the removed Alps intro replay control',()=>{
  assert.doesNotMatch(hud,/\breplay\s*:\s*\(\)\s*=>/)
  assert.doesNotMatch(hud,/button\(['"]replay['"]/)
})

test('the loader failure panel retains a retry action target',()=>{
  assert.match(html,/id=["']retry["']/)
  assert.match(hud,/for\s*\(const\s*\[key,fn\]\s*of\s*Object\.entries\(click\)\)\s*e\[key\]\.onclick\s*=\s*fn/)
})
