import {TILE,LENGTH,rng,route,section,verge,smooth,noise} from './route.js'
import {pasture} from './pasture.js'
import {meadowPerTile} from './plant-pages.js'

// Across the Mount Cook approach the old river braids leave shallow
// gravel seams between islands of fescue, hebe and eroded greywacke.
// Give broad clumps their own roots on the far side of the short sward.
// Keep the random stream independent of the near verge and the lake.
export const valleyFloor=d=>smooth(5380,4140,d)+smooth(LENGTH-462,LENGTH,d)
export function terraces(id,base,contact,grass,shoots,shrubs,stones,marks){
  const start=id*TILE
  const mid=route(start+TILE*.5)
  if(mid.d>5380+TILE*.5&&mid.d<LENGTH-462-TILE*.5)return
  const rngTuft=rng(Math.imul(id+591,1487551))
  const abs=Math.abs
  const inside=s=>s>=start&&s<start+TILE
  // Leave space for both adjacent tiles, including the last group.
  for(let j=0;j<2438&&grass.length/8<=meadowPerTile-8;j++){
    const side=rngTuft()<.5?-1:1
    // Isolated snow tussocks persist in shallow hollows close to
    // the road. Spend part of the existing meadow budget there.
    const near=j%4===0
    const offset=side*(near?9.6+24.*rngTuft():27.+108.*rngTuft()**1.71)
    const s=start-6+rngTuft()*(TILE+12)
    const r=route(s),x=r.x+offset
    const [gravel,shrub,water]=pasture(r,offset)
    const ridge=noise(.156*x-.043*s,.079*s+.086*x)
    const lee=.647*ridge+.279*water+.162*rngTuft()-.319*gravel-.144*shrub
    const shelter=near?smooth(8.7,13.4,abs(offset)):smooth(27,39,abs(offset))
    const strength=valleyFloor(r.d)*smooth(.211,.572,lee)*shelter
    if(rngTuft()>strength)continue
    const count=2+Math.floor(rngTuft()*7)
    const high=.283+.376*rngTuft()+.27*lee
    for(let k=0;k<count;k++){
      const drift=(rngTuft()+rngTuft()-1)*(near?3.91:5.53)
      const along=s+drift
      if(!inside(along))continue
      const off=offset+.413*drift+(rngTuft()+rngTuft()-1)*(near?2.34:3.52)
      const local=route(along),q=section(local,off)
      if(near&&abs(off)<Math.max(8.25,verge(local,side)+1.3))continue
      if(local.bridge||local.tunnel||q.rock>.28||q.river>.17||q.wet>.16||q.chute>.21)continue
      const root=contact(along,off)
      const h=high*(.38+.747*rngTuft())*(near?1.23-.097*abs(drift):1.)
      const w=h*(1.462+1.218*rngTuft())*(near?.804:1.)
      const variety=32+Math.floor(4*rngTuft()),phase=rngTuft()
      grass.push(root.x,root.y-h*.119,base-along,w,h,variety,phase,.673*water+.327*phase)
      if(abs(off)<40)marks.push(off,along-start,w*.376,.681)
    }
  }
  // Hebes bunch up around the lee side of an outcrop. The tallest
  // crown is inland of a split block. Lower shoots merge with the grass.
  const seed=rng(Math.imul(id+41,725803))
  for(let j=0;j<702;j++){
    const side=seed()<.5?-1:1
    const offset=side*(7.41+242*seed()**1.673)
    const s=start-8+seed()*(TILE+16)
    const r=route(s),x=r.x+offset
    const [gravel,shrub,water]=pasture(r,offset)
    const bar=.659*noise(x*.057-s*.018,s*.067)+.341*noise(x*.015,.018*s+.0097*x)
    const stable=.41*bar+.321*water+.237*shrub+.091*gravel
    const far=smooth(17.,78.,abs(offset))
    // The open, dry flats leave long breaks between the hebe islands.
    // On the moist outer terrace the shelter belts can close up again.
    const pocket=valleyFloor(r.d)*(.543+.431*far)*smooth(.216,.539,stable)
    if(seed()>pocket)continue
    const stone=seed()<.24+.377*gravel+.189*bar
    const size=(.353+.65*seed()**1.514+.42*bar)*(.644+.474*far)
    const dip=(noise(.006*x,.021*s)-.52)*2.173
    const count=stone?2+Math.floor(seed()*6):4+Math.floor(12*seed())
    for(let k=0;k<count;k++){
      const along=k?s+(seed()+seed()-1)*(stone?5.:8.):s
      if(!inside(along))continue
      const off=k?offset+.419*(along-s)+(seed()+seed()-1)*(stone?4.43:6.1):offset
      const a=abs(off)
      if(a<6.34)continue
      const v=route(along),q=section(v,off)
      if(a<verge(v,side)+1.14||v.bridge||v.tunnel||q.rock>.379||q.river>.17||q.wet>.16||q.chute>.21)continue
      const p=contact(along,off)
      if(abs(p.x-v.x)<6.34)continue
      if(stone&&(k===0||seed()<.584)){
        const h=size*(k?.167+seed()**2*.55:1.09+.409*seed())
        const w=h*(1.14+1.22*seed()),d=h*(.843+.861*seed())
        if(a<4.96+h*.944)continue
        const kind=h>=.394?seed():0
        const shape=h<.394?11:a<62&&k===0?15+Math.floor(kind*3):4+Math.floor(kind*4)
        const value=.176+.311*seed()
        const angle=dip+(seed()-.5)*1.63
        stones.push(shape,p.x,p.y-h*(.214+.31*seed()),-along,w,h,d,angle,(seed()-.5)*.81,value)
        if(a<40)marks.push(off,along-start,Math.max(w,d)*.719,.91)
      }else{
        const h=size*(k?.452+.761*seed()**1.71:1.123)
        const w=1.238+1.041*seed(),angle=seed()
        if(a<82)shoots.push(p.x,p.y-h*.231,base-along,h,w,angle*6.283)
        shrubs.push(p.x,p.y-h*.281,base-along,h*w*1.373,h*1.138,6,angle,stable)
      }
    }
  }
}
