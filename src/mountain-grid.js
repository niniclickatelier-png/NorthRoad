import {LENGTH} from './route.js'

// Header coordinates are in quarter posts, allowing a local 1.76 m
// pitch in the braided channels without splitting the entire atlas.
export const UNITS=4
export const U=32,V=64,COUNT=(U+1)*(V+1),BLOCK=COUNT+4

// A fixed diagonal cuts notches into a ridge running through the other
// two corners. Join the nearer pair in elevation, one bit per cell.
// The default split stays in place anywhere the edge can fold into a
// lower-resolution neighbour. Neither split changes a cell's extrema.
export function ridgeLines(blocks){
  const rows=new Uint32Array(blocks.length/BLOCK*V)
  for(let start=0,i=0;start<blocks.length;start+=BLOCK){
    const stitch=blocks[start+3]
    const left=stitch&4?1:0,right=stitch&8?U-1:U
    for(let y=0;y<V;y++,i++){
      if((y===0&&stitch&1)||(y===V-1&&stitch&2))continue
      let mask=0
      for(let x=left,a=start+4+y*(U+1)+left;x<right;x++,a++){
        const across=Math.abs(blocks[a]-blocks[a+U+2])
        const along=Math.abs(blocks[a+1]-blocks[a+U+1])
        if(across<along)mask|=1<<x
      }
      rows[i]=mask
    }
  }
  return rows
}

// The lowlands and glacial basin store 4 survey coordinates and 2145
// elevations per patch. The Dolomites are a different, uniform 3D survey
// in which overhangs are represented by horizontal displacements.
export function mountainGrid(heights,detail,pitch=1){
  const W=detail?448:3072,H=detail?448:6144
  const dx=detail?4.4:21600/W,ds=detail?4.4:LENGTH/H
  const s0=detail?14930:-8100,x0=detail?1000:-10800
  const clusters=detail?W*H/(U*V):heights.length/BLOCK
  const posts=(U/pitch+1)*(V/pitch+1),vertices=clusters*posts
  if(!Number.isInteger(clusters)||detail&&heights.length!==W*H*3)throw Error('Incompatible relief survey')
  // The uniform plan coordinates are recoverable from X and Z. Only
  // the folded cirque needs a separate, undisplaced pair of UVs.
  const xyz=new Float32Array(vertices*3),uvs=detail?new Float32Array(vertices*2):null
  const centres=new Float32Array(vertices),boxes=new Float32Array(clusters*8)
  let cursor=0
  for(let id=0;id<clusters;id++){
    const h=id*BLOCK
    const k=detail?id*U%W:heights[h]/UNITS,j=detail?Math.floor(id*U/W)*V:heights[h+1]/UNITS
    const step=detail?1:heights[h+2]/UNITS,join=detail?0:heights[h+3]
    const middle=-s0-(j+.5*V*step)*ds
    let high=-Infinity,low=Infinity,extraX=0,extraZ=0
    for(let row=0;row<=V;row++)for(let col=0;col<=U;col++){
      const x=k+col*step,z=j+row*step
      let east=x0+x*dx,station=s0+z*ds
      const i=detail?((z%H)*W+Math.min(x,W-1))*3:h+4+row*(U+1)+col
      const y=heights[i]/(detail?32:16)-128
      if(detail){
        const u=heights[i+1]/32-128,v=heights[i+2]/32-128
        east+=u;station+=v
        extraX=Math.max(extraX,Math.abs(u))
        extraZ=Math.max(extraZ,Math.abs(v))
      }
      high=Math.max(high,y)
      low=Math.min(low,y)
      // Preserve conservative culling bounds and stitched boundary
      // positions without retaining unused vertices on small devices.
      if(col%pitch||row%pitch)continue
      xyz[cursor*3]=east
      xyz[cursor*3+1]=y
      xyz[cursor*3+2]=-station
      if(detail){
        uvs[cursor*2]=(x+.125)/W
        uvs[cursor*2+1]=(z+.125)/H
      }
      centres[cursor++]=middle
    }
    boxes.set([x0+(k+.5*U*step)*dx,(high+low)*.5,middle,join,
      U*step*dx*.5+extraX,(high-low)*.5+8,V*step*ds*.5+extraZ,0],id*8)
  }
  return {clusters,xyz,uvs,centres,boxes,posts}
}

// The dense, nearly horizontal delta resolves into a handful of scanlines
// when seen from the approach. Cache height bounds for each group of
// 4 x 4 cells there. All 25 posts count, including the shared outside row.
// Each stitched edge folds odd posts back inside the same 4-cell interval.
export function deltaRanges(heights,boxes){
  const packed=[]
  for(let i=0;i<boxes.length;i+=8){
    const start=i/8*BLOCK
    const s=-boxes[i+2]
    if(s<=8600||s>=11200||heights[start+2]>2)continue
    boxes[i+7]=packed.length+1
    for(let z=0;z<V;z+=4)for(let x=0;x<U;x+=4){
      let low=65535,high=0
      for(let j=z;j<=z+4;j++){
        const base=start+4+j*(U+1)
        for(let k=x;k<=x+4;k++){
          const h=heights[base+k]
          low=Math.min(low,h)
          high=Math.max(high,h)
        }
      }
      packed.push(low|(high<<16))
    }
  }
  return new Uint32Array(packed)
}

// One row per eye volume. Each bit marks 8 x 8 cells hidden behind
// another ridge from *every* position inside that volume. Reject no
// cells when the eye falls outside. The marine layer changes only
// the light, so the coast can use the same volumes as the valley.
export function sightlines(data,clusters) {
  const [tag,count,rows,size]=new Uint32Array(data,0,4)
  if(tag!==0x4c574f33||count!==clusters||size!==6||!rows||data.byteLength!==16+4*rows*(size+clusters)){
    throw new Error('Rebuild the sightline table for this survey.')
  }
  const bounds=new Float32Array(data,16,size*rows)
  const mask=new Uint32Array(data,16+4*size*rows)
  function offset(x,y,station){
    const d=station-LENGTH*Math.floor(station/LENGTH)
    const row=Math.floor(d*rows/LENGTH)
    const j=row*size
    if(x<bounds[j]||x>bounds[j+1]||y<bounds[j+2]||y>bounds[j+3]||
       d<bounds[j+4]||d>bounds[j+5])return -1
    return row*clusters
  }
  return {mask,offset}
}
