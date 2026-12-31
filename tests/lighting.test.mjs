import test from 'node:test'
import assert from 'node:assert/strict'
import {COLS,ROWS,PITCH,SLOTS,offsetAt,lightGrid} from '../src/light-grid.js'
import {route,section,originAt,TILE,mod} from '../src/route.js'

test('Irradiance sites match the road and the valley on both sides of a wrap',()=>{
  for(const tile of [-1,0,4,5,44,76,179,180,43850]){
    const grid=lightGrid(tile)
    assert.equal(grid.length,ROWS*COLS*4)
    for(let row=0;row<ROWS;row++){
      const s=tile*TILE+row*PITCH,r=route(s)
      assert.equal(mod(s-originAt(s),TILE*SLOTS)/PITCH,mod(tile,SLOTS)*ROWS+row)
      for(let i=0;i<COLS;i++){
        const j=4*(row*COLS+i)
        const off=offsetAt(i-(COLS-1)/2)
        assert.ok(Math.abs(grid[j]-r.x-off)<.0003)
        const y=Math.abs(off)<3.64?r.h+.064-.012*Math.abs(off):section(r,off).y
        assert.ok(Math.abs(grid[j+1]-y)<.0001)
        assert.ok(Math.abs(grid[j+2]-r.x)<.0003)
        // The three packed albedo bytes and tunnel flag share a u32 lane.
        const code=new DataView(grid.buffer).getUint32((j+3)*4,true)
        assert.ok((code&255)>0&&(code>>>24)<128)
      }
    }
  }
})
test('Lateral irradiance addressing and atlas depth are within texture limits',()=>{
  for(let i=0;i<COLS;i++){
    const x=offsetAt(i-(COLS-1)/2)
    const k=Math.sign(x)*4*Math.log2(1+Math.abs(x)/8)+(COLS-1)/2
    assert.ok(Math.abs(i-k)<1e-6)
  }
  assert.ok(ROWS*SLOTS*COLS<65536)
  assert.ok(9*(ROWS*SLOTS+1)<=8192)
})
