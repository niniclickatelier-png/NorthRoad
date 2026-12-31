import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import sharp from 'sharp'
import {atDelta,deltaBlocks,deltaSurface,foreshore} from '../src/floodplain.js'
import {footing} from '../src/footing.js'
import {makeTile} from '../src/tiles.js'
import {TILE,LENGTH,route} from '../src/route.js'

const root=new URL('../public/terrain/',import.meta.url)
const file=readFileSync(new URL('massif.bin',root))
const delta=deltaSurface(deltaBlocks(new Uint16Array(file.buffer,file.byteOffset,file.byteLength/2)))

test('The scenery worker and the packed depth map agree at the delta and on later laps',async()=>{
  const {data,info}=await sharp(readFileSync(new URL('soundings.webp',root))).raw().toBuffer({resolveWithObject:true})
  assert.equal(info.channels,3)
  let shoal=0,exposed=0,rough=0
  for(let i=100;i<1111;i+=4)for(let j=42;j<735;j+=4){
    const x=1462.5+j*1350/768,d=9112.5+i*2025/1536
    const height=delta(x,d)
    if(!Number.isFinite(height))continue
    const h=delta(x,d+LENGTH)
    assert.ok(Math.abs(h-height)<1e-4)
    const k=3*(i*info.width+j)
    const value=255*Math.sqrt(Math.min(40,Math.max(0,4.1-height))/40)
    assert.ok(Math.abs(data[k+1]-value)<.51,'Depth at '+[x,d])
    if(data[k+2]){
      assert.ok(height>1.42&&height<4.79)
      rough++
    }
    if(value>=1&&value<90)shoal++
    if(!value)exposed++
  }
  assert.ok(shoal>1600&&exposed>9000&&rough>1400)
})

test('The two surfaces support the same deterministic scrub and stones on a return visit',()=>{
  const id=55,base=TILE*id
  assert.ok(atDelta(id)&&atDelta(id+180)&&atDelta(id-180))
  assert.ok(!atDelta(50)&&!atDelta(59))
  const ground=footing(makeTile(id,true).ground,id)
  const run=()=>{
    const stones=[],scrub=[],shrubs=[]
    foreshore(id,base,ground,delta,stones,scrub,shrubs,[])
    return {stones,scrub,shrubs}
  }
  const first=run()
  assert.deepEqual(first,run())
  const {stones,shrubs}=first
  assert.ok(stones.length>500&&shrubs.length>500)
  for(let i=0;i<stones.length;i+=10){
    const [,x,y,z,,h]=stones.slice(i,i+6)
    assert.ok(-z>=0&&-z<TILE)
    assert.ok(x-route(base-z).x>12.5)
    assert.ok(y+.93*h>4.13)
    assert.ok(y+.42*h>=delta(x,base-z)-.0001)
  }
  for(let i=0;i<shrubs.length;i+=8){
    const [x,y,z,,h]=shrubs.slice(i,i+5)
    const root=y+.301*h/1.38
    assert.ok(root>=4.77&&root>=delta(x,base-z)-.0001)
  }
})
