import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {U,V,BLOCK,UNITS,mountainGrid,ridgeLines,sightlines,deltaRanges} from '../src/mountain-grid.js'
import {LENGTH,route} from '../src/route.js'

const bytes=readFileSync(new URL('../public/terrain/massif.bin', import.meta.url))
const survey=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2)
test('The compact massif stores just the posts addressed by the half-resolution view, including shared edges',()=>{
  const patches=survey.subarray(0,BLOCK*7)
  const full=mountainGrid(patches,false),small=mountainGrid(patches,false,2)
  assert.deepEqual(small.boxes,full.boxes)
  assert.equal(small.xyz.length,7*17*33*3)
  assert.equal(small.centres.length,small.xyz.length/3)
  let j=0
  for(let k=0;k<7;k++)for(let y=0;y<=V;y+=2)for(let x=0;x<=U;x+=2){
    const i=(k*(V+1)+y)*(U+1)+x
    for(let axis=0;axis<3;axis++)assert.equal(small.xyz[3*j+axis],full.xyz[3*i+axis])
    assert.equal(small.centres[j++],full.centres[i])
  }
})
test('The western icefall rises toward the névé without opening shafts through the shelf',()=>{
  let samples=0,breaks=0
  const toe=[],rim=[]
  for(let i=0;i<survey.length;i+=BLOCK){
    const pitch=survey[i+2]
    for(let u=1;u<U;u++){
      const x=(survey[i]+u*pitch)*7.03125/UNITS-10800
      if(x< -1671||x> -1447)continue
      for(let v=1;v<V;v++){
        const s=(survey[i+1]+v*pitch)*5.2734375/UNITS-8100
        const upstream=s-6811-.72*(x+1550)
        if(Math.abs(upstream)>66)continue
        const k=i+4+v*(U+1)+u
        const height=survey[k]/16-128
        // Distance from the chord joining the two adjacent posts.
        // A continuous slope contributes zero, however steep it is.
        const depth=Math.abs(survey[k-1]+survey[k+1]-2*survey[k])/32
        // The two outlets climb roughly one metre per metre behind
        // the rock step. Check the thickness envelope along the grade.
        assert.ok(height-upstream>1130&&height-upstream<1300)
        assert.ok(depth<23)
        if(upstream< -44)toe.push(height)
        if(upstream>44)rim.push(height)
        if(depth>2.5)breaks++
        samples++
      }
    }
  }
  assert.ok(samples>=500)
  assert.ok(toe.length>60&&rim.length>60)
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
  assert.ok(mean(rim)-mean(toe)>85&&mean(rim)-mean(toe)<145)
  assert.ok(breaks/samples>.22&&breaks/samples<.72)
})

test('Each fine delta bound encloses every triangle, including shared posts',()=>{
  const {clusters,boxes}=mountainGrid(survey,false)
  const ranges=deltaRanges(survey,boxes)
  let count=0
  for(let i=0;i<clusters;i++){
    const index=boxes[8*i+7]
    if(!index)continue
    assert.ok(survey[i*BLOCK+2]<=2)
    assert.equal(index,count+1)
    for(let j=0;j<128;j++,count++){
      const x=(j%8)*4,z=(j>>3)*4
      const lo=ranges[count]&65535,hi=ranges[count]>>>16
      for(let a=x;a<=x+4;a++)for(let b=z;b<=z+4;b++){
        const y=survey[i*BLOCK+4+(U+1)*b+a]
        assert.ok(y>=lo&&y<=hi)
      }
    }
  }
  assert.ok(count>0&&count===ranges.length)
})
test('Occlusion is valid only within the baked eye box, including on later laps',()=>{
  const raw=gunzipSync(readFileSync(new URL('../public/terrain/sight.bin',import.meta.url)))
  const saved=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length)
  const count=survey.length/BLOCK
  const {mask,offset}=sightlines(saved,count)
  assert.throws(()=>sightlines(saved,count+1),/Rebuild/)
  assert.throws(()=>sightlines(saved.slice(0,-4),count),/Rebuild/)
  const start=offset(0,13,305)
  assert.ok(start>=0&&start%count===0)
  assert.ok(mask.subarray(start,start+count).some(bits=>bits!==0))
  for(const shift of [-32400,32400,324000])assert.equal(offset(0,13,305+shift),start)
  assert.equal(offset(1100,13,305),-1)
  assert.equal(offset(0,-200,305),-1)
  assert.equal(offset(0,400,305),-1)
  const {x,h}=route(24750)
  assert.ok(offset(x,h+2,24750)>=0)
  assert.equal(offset(x,h+2,24750),offset(x,h+2,24750-LENGTH))
  const previous=saved.slice(0)
  new Uint32Array(previous)[0]=0x4c574f32
  assert.throws(()=>sightlines(previous,count),/Rebuild/)
})
test('Sightline volumes cover the entire drive in both directions across the coastal seam',()=>{
  const raw=gunzipSync(readFileSync(new URL('../public/terrain/sight.bin',import.meta.url)))
  const {offset}=sightlines(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),survey.length/BLOCK)
  for(const lap of [0,1,7,14])for(let d=0;d<LENGTH;d+=13){
    const road=route(lap*LENGTH+d)
    for(const eye of [-13,0,13]){
      const row=offset(road.x+eye/2,road.h+9,d+eye)
      assert.ok(row>=0,`No mask at lap ${lap} d=${d} eye=${eye}`)
      assert.equal(offset(road.x+eye/2,road.h+9,d+eye-LENGTH),row)
    }
  }
})
test('The inlet has two fixed headlands, an open mouth and clearance beneath the road',()=>{
  const {xyz}=mountainGrid(survey,false)
  let bluff=-Infinity,point=-Infinity,mouth=-Infinity,posts=0
  for(let i=0;i<xyz.length;i+=3){
    // This part of the coast lives in the negative end of the survey.
    const x=xyz[i],y=xyz[i+1],d=LENGTH-xyz[i+2]
    if(d<30500||d>32200)continue
    if(Math.abs(x+655)<36&&Math.abs(d-31310)<54)bluff=Math.max(bluff,y)
    if(Math.abs(x+352)<36&&Math.abs(d-31550)<54)point=Math.max(point,y)
    if(Math.abs(x+154)<36&&Math.abs(d-30750)<54)mouth=Math.max(mouth,y)
    if(Math.abs(x)>200)continue
    for(const lap of [0,1,7,14]){
      const r=route(d+lap*LENGTH)
      if(Math.abs(x-r.x)>=38)continue
      assert.ok(y<r.h-10,`Survey approaches the verge at ${d} m on lap ${lap}`)
      posts++
    }
  }
  assert.ok(posts>400&&Number.isFinite(mouth)&&mouth<-.6)
  assert.ok(bluff>90&&point>45&&point<bluff)
})
test('Full relief is a complete, non-overlapping balanced cover of the elevation data',()=>{
  const {clusters,boxes}=mountainGrid(survey,false)
  assert.ok(clusters>0&&clusters<2200)
  const size=96*UNITS
  const map=new Uint8Array(size*size)
  for(let i=0;i<clusters;i++){
    const off=i*BLOCK,x=survey[off]/U,y=survey[off+1]/V,s=survey[off+2]
    assert.ok([1,2,4,8,16,32].includes(s))
    assert.ok(Number.isInteger(x/s)&&Number.isInteger(y/s))
    assert.ok(boxes[i*8+5]>=8)
    for(let j=y;j<y+s;j++)for(let k=x;k<x+s;k++){
      assert.equal(map[j*size+k],0)
      map[j*size+k]=s
    }
  }
  assert.equal(map.includes(0),false)
  assert.ok(map.includes(1),"Dense sampling at the head of the lake")
})
for(const lod of [1,2,4])test('Mixed resolution relief boundaries match at draw stride '+lod,()=>{
  // Cancel oppositely oriented horizontal and vertical edges. Only the
  // two off-route boundaries, at x = ±10.8km, are allowed to be open.
  const edges=new Map()
  for(let i=0;i<survey.length;i+=BLOCK){
    const x=survey[i],z=survey[i+1],step=survey[i+2],flags=survey[i+3]
    const point=(a,b)=>{
      const y=survey[i+4+b*(U+1)+a]
      return ((x+a*step)*(6144*UNITS)+(z+b*step)%(6144*UNITS))*65536+y
    }
    for(let side=0;side<4;side++){
      if((side===2&&x===0)||(side===3&&x+U*step===3072*UNITS))continue
      const stride=(flags&1<<side)?2*lod:lod
      const at=t=>side<2?point(t,side*V):point((side-2)*U,t)
      for(let t=0;t<(side<2?U:V);t+=stride){
        const key=at(t)+'/'+at(t+stride)
        const sign=side%2?1:-1
        if(edges.has(key)){
          assert.equal(edges.get(key),-sign)
          edges.delete(key)
        }else edges.set(key,sign)
      }
    }
  }
  assert.equal(edges.size,0)
})

test('Lake depths agree with exposed posts at every survey resolution',async()=>{
  const {default:sharp}=await import('sharp')
  const path=new URL('../public/terrain/soundings.webp',import.meta.url)
  const {data,info}=await sharp(readFileSync(path)).extractChannel(0).raw().toBuffer({resolveWithObject:true})
  const {width,height}=info
  // The deformed shoreline shares grid coordinates with the bed atlas.
  // Folded, unused boundary vertices are excluded by testing interiors.
  const pitches=new Set()
  let wet=0,dry=0
  for(let b=0;b<survey.length;b+=BLOCK){
    const ox=survey[b]/UNITS-1472,oz=survey[b+1]/UNITS-2176,pitch=survey[b+2]/UNITS
    if(ox>=width||oz>=height||ox+U*pitch<0||oz+V*pitch<0)continue
    for(let i=4;i<V;i+=4)for(let j=4;j<U;j+=4){
      const x=ox+j*pitch,z=oz+i*pitch
      if(x<0||x>=width||z<0||z>=height)continue
      const y=survey[b+4+i*(U+1)+j]/16-128
      const depth=Math.min(40,Math.max(0,4.1-y))
      const encoded=data[z*width+x]
      assert.ok(Math.abs(encoded-255*Math.sqrt(depth/40))<.51,'Lake bed at '+[x,z])
      pitches.add(pitch)
      if(depth>0)wet++
      else dry++
    }
  }
  assert.ok(wet>500&&dry>500)
  assert.ok(pitches.has(.25)&&pitches.has(1)&&pitches.size>=4)
})

test('Ridges follow the shorter diagonal while all folded seam cells keep their stitching',()=>{
  const sides=ridgeLines(survey)
  let flipped=0
  for(let id=0;id<survey.length/BLOCK;id++){
    const start=id*BLOCK,stitch=survey[start+3]
    for(let y=0;y<V;y++){
      const bits=sides[id*V+y]
      for(let x=0;x<U;x++){
        const a=start+4+y*(U+1)+x
        const boundary=(y===0&&stitch&1)||(y===V-1&&stitch&2)||
          (x===0&&stitch&4)||(x===U-1&&stitch&8)
        const other=Math.abs(survey[a]-survey[a+U+2])
        const normal=Math.abs(survey[a+1]-survey[a+U+1])
        const split=(bits>>>x)&1
        if(split!==Number(!boundary&&other<normal))assert.fail('Bad split in block '+id)
        flipped+=split
      }
    }
  }
  assert.ok(flipped>sides.length*6)
})
