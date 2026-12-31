import {route,verge,noise,smooth,clamp} from './route.js'

// Shelter follows the same folds across tile boundaries. Both the height
// above the valley and the exposed outer edge limit mature growth.
export function timberline(x,s,offset,rise,reach){
  const approach=Math.min(116,reach*.48)
  if(offset<approach*.45)return 1
  const spur=noise(.0053*x+.0031*s,.0068*s-.0037*x)
  const fold=noise(.019*x-.0071*s,.014*s+.009*x)
  const shelter=.67*spur+.33*fold
  const ceiling=41+129*shelter
  const edge=reach*(.585+.415*shelter)
  const exposure=smooth(approach*.45,approach,offset)*smooth(ceiling-31,ceiling+43,rise)
  return (1-exposure)*smooth(Math.min(reach,edge+.12*reach),edge-.17*reach,offset)
}

// A horizontal disc encloses every fork of the shrub under rotation.
// Shrink both representations about the same buried root and leave the
// guide posts and gravel shoulder open, including on a sharp bend.
export const branchRadius=.811
export function trimScrub(base,shoots,cards,marks,start){
  let mesh=0,to=0,out=0
  // Every forked mesh is emitted together with its silhouette, in the
  // same order. Some silhouettes (including close ones) stand alone.
  for(let i=0;i<cards.length;i+=8){
    const x=cards[i],z=cards[i+2],s=base-z,r=route(s)
    const pair=shoots[mesh]===x&&shoots[mesh+2]===z
    const j=mesh
    if(pair)mesh+=6
    const off=x-r.x,a=Math.abs(off),seed=cards[i+6]
    let w=cards[i+3],h=cards[i+4]
    let size=1
    const roll=seed*19.37%1
    if(a>=60){
      const growth=timberline(x,s,a,cards[i+1]-r.h,363)
      if(roll>=growth)continue
      size=.48+.52*growth
    }else{
      // A low, wind-pruned fringe with clear patches before the taller
      // sheltered crowns. Draw no extra random numbers from the tile.
      const patch=noise(.075*s+.065*x,.053*x-.018*s)
      const fringe=smooth(36,7,a)
      if(roll<fringe*(.13+.53*smooth(.77,.24,patch)))continue
      const limit=.72+.36*patch+.28*seed+1.36*smooth(7,27,a)+6*smooth(23,61,a)
      size=Math.min(1,limit/h,1.75*limit/w)
    }
    if(pair){
      // A broad coastal billboard used to tower over the actual mesh.
      // Match its silhouette before the camera can resolve the forks.
      h=Math.min(h,1.16*shoots[j+3])
      w=Math.min(w,1.52*shoots[j+3]*shoots[j+4])
    }
    if(a<14){
      const gap=a-Math.max(4.57,verge(r,Math.sign(off))+.26)
      const spread=pair?branchRadius*shoots[j+3]*Math.max(shoots[j+4],.71+.53*shoots[j+4]):0
      const radius=Math.max(spread,w*.606+.041)
      if(gap<1.426*radius){
        const dx=route(s+.5).x-route(s-.5).x
        size=Math.min(size,clamp(gap/(radius*Math.hypot(1,dx)+.016*radius*radius)))
      }
    }
    if(size*h<.13)continue
    const y=cards[i+1]+.24*(cards[i+4]-size*h)
    const colour=cards[i+7]
    cards[to++]=x;cards[to++]=y;cards[to++]=z
    cards[to++]=w*size;cards[to++]=h*size;cards[to++]=6;cards[to++]=seed
    // Negative only for paired cards. The shader restores the tint and
    // fades these silhouettes once the forked crown is clearly visible.
    cards[to++]=pair?-1-colour:colour
    if(pair){
      const height=shoots[j+3]
      shoots[out++]=x;shoots[out++]=shoots[j+1]+.23*height*(1-size)
      shoots[out++]=z;shoots[out++]=height*size
      shoots[out++]=shoots[j+4];shoots[out++]=shoots[j+5]
    }
    if(marks&&a<40)marks.push(off,s-start,.48*w*size,pair?.86:.71)
  }
  shoots.length=out
  cards.length=to
}
