import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import sharp from 'sharp'
import {cushions,riverScrub,shadowWindow,understory,postShadows} from '../src/cushions.js'
import {COUNT} from '../src/mountain-grid.js'
import {LENGTH} from '../src/route.js'

const root=new URL('../public/terrain/',import.meta.url)
const bytes=readFileSync(new URL('massif.bin',root))
const survey=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2)

test('Both two-metre surveys have complete windows in the channel atlas',async()=>{
  const {width,height}=await sharp(readFileSync(new URL('channels.jpg',root))).metadata()
  assert.equal(width,4096/2)
  assert.equal(height,(6144+4096)/2)
})

test('The distant crowns stay on dry triangles and cast into the same survey box on each lap',()=>{
  const field=cushions(survey)
  const {ground,sites,size}=field
  const {width,height,left,start}=shadowWindow
  const cover=understory(field)
  assert.equal(cover.length,width*height)
  assert.equal(sites.length,size.length)
  let dark=0
  for(let i=0;i<sites.length;i+=4){
    const x=sites[i],y=sites[i+1],d=-sites[i+2]
    const floor=ground(x,d)
    assert.ok(floor>4.1&&floor>=y-size[i+1]*.89&&floor<y)
    assert.ok(Math.abs(ground(x,d+LENGTH)-floor)<1e-6)
    const col=Math.round(x)-left,row=Math.round(d)-start
    assert.ok(col>3*size[i]&&col<width-2*size[i])
    assert.ok(row>3*size[i+2]&&row<height-2*size[i+2])
    if(cover[row*width+col]>105)dark++
  }
  assert.ok(sites.length>4000)
  assert.ok(dark>.98*sites.length/4)
})

test('Filtering canopy visibility at a quarter post matches the original bilinear sample',()=>{
  const field=cushions(survey)
  const map=understory(field)
  const {width,left,start}=shadowWindow
  const xyz=new Float32Array(COUNT*3)
  let k=0
  for(let i=0;i<map.length-width&&k<COUNT;i+=13){
    if(map[i]<32||map[i]>=249)continue
    xyz[3*k]=left+i%width+.25
    xyz[3*k+2]=-start-Math.floor(i/width)-.625
    k++
  }
  assert.ok(k>200)
  const cover=postShadows(field,{xyz,boxes:[1450,90,-7200,0,600,120,400,0]})
  for(let j=0;j<k;j++){
    const a=Math.floor(xyz[j*3]-left),b=Math.floor(-xyz[j*3+2]-start)
    const p=b*width+a
    const value=((.75*map[p]+.25*map[p+1])*.375+(.75*map[p+width]+.25*map[p+width+1])*.625)/255
    assert.ok(Math.abs(value-cover[j])<1e-6)
  }
})

test('River crowns root on the final triangles and share the shadow attribute with the lake',()=>{
  const river=riverScrub(survey),lake=cushions(survey)
  const {ground,sites,size,window}=river
  const {left,start,width,height}=window
  const cover=understory(river)
  const xyz=new Float32Array(2*COUNT*3)
  const boxes=[]
  let shaded=0
  assert.ok(sites.length>=COUNT*4)
  for(let i=0;i<sites.length;i+=4){
    const x=sites[i],y=sites[i+1],s=-sites[i+2]
    const floor=ground(x,s)
    assert.ok(floor>13&&y>floor&&y-.89*size[i+1]<floor)
    assert.ok(Math.abs(floor-ground(x,s+LENGTH))<1e-5)
    const u=Math.round(x)-left,v=Math.round(s)-start
    assert.ok(u>3*size[i]&&u<width-3*size[i]&&v>3*size[i+2]&&v<height-3*size[i+2])
    if(cover[u+v*width]>105)shaded++
  }
  assert.ok(shaded>.94*sites.length/4)
  for(const [j,patch] of [river,lake].entries()){
    const w=patch.window??shadowWindow
    boxes.push(w.left+w.width/2,110,-w.start-w.height/2,0,w.width/2,110,w.height/2,0)
    for(let k=0;k<COUNT;k++)xyz.set(patch.sites.slice(k*4,k*4+3),(COUNT*j+k)*3)
  }
  const both=postShadows([lake,river],{xyz,boxes})
  for(const [j,patch] of [river,lake].entries()){
    const alone=postShadows(patch,{xyz,boxes})
    const side=a=>a.subarray(j*COUNT,(j+1)*COUNT)
    assert.ok(side(alone).some(v=>v>.6))
    assert.deepEqual(side(both),side(alone))
  }
})
