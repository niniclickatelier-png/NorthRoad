import {TILE,LENGTH,mod,noise,route,rng,section,smooth,band,graniteCut,graniteFoot} from './route.js'
import {timberline} from './clearance.js'

// Keep the same random sequence and root positions in the valleys. Thin
// each population before its own outer limit, with stunted trees above.
export function pineCard(cards,r,base,point,w,h,kind,seed,hue,reach,burial){
  const offset=Math.abs(point.x-r.x)
  const cover=timberline(point.x,r.s,offset,point.y-r.h,reach)
  if(seed*7.31%1>=cover)return
  const scale=.53+.47*cover
  w*=scale;h*=scale
  cards.push(point.x,point.y-h*burial,base-r.s,w,h,kind,seed,hue)
}

// An open understory in dry gaps, dark fallen needles under closed crowns.
// The same cover runs across the shoulders independent of tile ownership.
export function canopy(x,s){
  const creek=noise(.017*x+.008*s,.012*s-.009*x)
  const ridge=noise(.027*s+.19*creek,.043*x-.013*s)
  const wood=noise(.0057*s-.0031*x,.0044*x+.0018*s)
  return .354*creek+.268*ridge+.378*wood
}

// A sapling, a river seedling and an old pine can all land on the same
// bench. Choose the dominant stem first and leave room around the roots.
// Compact the cards through the same test near the road. Distant stands
// keep their existing density.
export function woodland(id,base,marks){
  const start=id*TILE,stems=[],pine=[]
  // At the new cut and the bend below it, leave gaps for a second
  // generation of trees in the light between the mature stands.
  function cleared(d,off,h){
    if(off>0&&off<16&&graniteCut(d)>.185)return true
    if(h<10||Math.abs(off)>11.4)return false
    return off>0?d>20243&&d<20278:d>20278&&d<20302
  }
  function plant(x,y,s,off,h,seed,habit,radius,shade){
    if(cleared(mod(s,LENGTH),off,h))return
    stems.push({x,y,s,off,h,seed,habit,radius,shade})
  }
  function resolve(cards){
    if(!stems.length&&(!cards.length||route(start+.5*TILE).wood<.1))return pine
    const cells=new Map()
    const pitch=6
    const key=(x,s)=>Math.floor(x/pitch)+8192*Math.floor((s-start)/pitch)
    // Opposite margins about one slightly winding line per boundary.
    // Its maximum slope is .32 so .54 on each side guarantees at
    // least one full spacing even for two different X coordinates.
    const bend=(x,n)=>.88*Math.sin(.36*x+3.113*n)
    const gap=h=>1.25+.098*h
    function room(x,s,h){
      const margin=.54*gap(h)
      if(s-start<margin+bend(x,id)||start+TILE-s<margin-bend(x,id+1))return false
      const k=key(x,s)
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        const cell=cells.get(k+i+j*8192)
        if(!cell)continue
        for(const q of cell){
          if((q.x-x)**2+(q.s-s)**2<gap(Math.min(q.h,h))**2)return false
        }
      }
      let cell=cells.get(k)
      if(!cell)cells.set(k,cell=[])
      cell.push({x,s,h})
      return true
    }
    stems.sort((a,b)=>b.h-a.h)
    for(const {x,y,s,off,h,seed,habit,radius,shade} of stems){
      if(!room(x,s,h))continue
      pine.push(x,y,base-s,h,seed,habit)
      if(Math.abs(off)<36)marks.push(off,s-start,radius,shade)
    }
    let to=0
    for(let i=0;i<cards.length;i+=8){
      const x=cards[i],s=base-cards[i+2],h=cards[i+4]
      const r=route(s),off=x-r.x
      if(cleared(r.d,off,h))continue
      if(Math.abs(off)<74){
        if(!room(x,s,h))continue
        if(Math.abs(off)<36)marks.push(off,s-start,h*.202,.88)
        // Tall crowns on nearby banks need real branch volume between
        // the trunks. Derive the mesh from the matching atlas species.
        if(r.wood>.1&&Math.abs(off)<45&&h>2+.41*Math.abs(off)){
          pine.push(x,cards[i+1]+.036*h,base-s,h,cards[i+6],.25*(cards[i+5]-3.5))
          continue
        }
      }
      for(let j=0;j<8;j++)cards[to++]=cards[i+j]
    }
    cards.length=to
    return pine
  }
  return {plant,resolve}
}

// Follow the eroded banks up into the cirque. The roots are measured
// on rendered triangles even beyond the highest-detail terrain band.
export function riverside(id,base,contact,conifers,shrubs,scrub,plant){
  const start=TILE*id
  const mid=route(start+.5*TILE)
  if(mid.d<16660||mid.d>18490)return
  const roll=rng(Math.imul(id,312713)+599719)
  for(let i=0;i<6940;i++){
    const s=start+roll()*TILE
    const r=route(s)
    const extent=band(16770,17435,18048,18384,r.d)
    if(roll()>extent)continue
    const side=roll()<.617?-1:1
    const a=16+roll()**1.13*672
    const off=side*a
    const x=r.x+off
    const near=1-smooth(43,135,a)
    const cover=canopy(x,s)
    if(cover<.238+.288*roll()+near*.171)continue
    const bed=section(r,off)
    const ground=contact(s,off)
    const rise=r.crossing?ground.y-r.crossing.water:45
    if(rise<1.41||bed.gravel>.5||bed.river>.99||bed.chute>.02)continue
    const span=1.6+smooth(110,369,a)*3.03
    const dx=contact(s,off+span).y-contact(s,off-span).y
    const ds=contact(s+span,off).y-contact(s-span,off).y
    const slope=Math.hypot(dx,ds)/(2*span)
    if(slope>1.29+roll()*.478||bed.rock>.733)continue
    const growth=smooth(.296,.804,cover)
    const zone=(.43+.396*growth+.247*smooth(1.24,.37,slope))*(.53+.47*smooth(1.7,8.3,rise))
    const h=(8.13+roll()**.937*19.26)*zone
    const angle=roll()
    const kind=roll()<.21?4:roll()<.58?5:7
    if(a<57&&roll()<.7)plant(ground.x,ground.y-.038*h,s,off,h,angle,roll(),h*.21,.93)
    else pineCard(conifers,r,base,ground,h*(.393+.208*roll()),h,kind,angle,growth,688,.079)
  }
  if(!mid.crossing?.gorge)return
  // Small shrubs take root in the cracks and wet seams where pines
  // cannot grow. Lean the fringe over the water at the bottom.
  for(let i=0;i<3580;i++){
    const s=start+roll()*TILE
    const r=route(s)
    if(!r.crossing?.gorge)continue
    const off=(roll()>.432?-1:1)*(6.3+roll()**1.097*275)
    const q=section(r,off),a=Math.abs(off)
    const p=contact(s,off)
    const height=p.y-r.crossing.water
    if(height<.52||q.chute>0)continue
    const patch=.731*noise(s*.068,off*.12)+.269*canopy(p.x,s)
    const flood=smooth(23,2,height)
    const cliff=smooth(.41,.801,q.rock)
    if(patch+.12*flood<.353+.307*roll()+.135*cliff)continue
    const h=(.417+roll()**1.56*3.537)*(.538+.78*patch)
    const seed=roll(),w=1.44+roll()
    const root=p.y-h*(.233+.136*cliff)
    if(a<86){
      scrub.push(p.x,root,base-s,h,w*.71,seed*6.283)
    }
    shrubs.push(p.x,root,base-s,h*w,h,6,seed,patch)
  }
}

// Ribs jointed along the wall continue below the splash line. Only the
// crowns and projecting edges of these deeply seated slabs are exposed.
export function canyonStone(id,seat,place){
  const start=id*TILE
  const c=route(start+.5*TILE).crossing
  if(!c?.gorge&&!c?.estuary)return
  const salt=c.estuary
  const chip=rng(Math.imul(id,622171)+19421)
  for(let k=0;k<(salt?1782:956);k++){
    const s=start+chip()*TILE,r=route(s)
    if(!r.crossing?.gorge&&!r.crossing?.estuary)continue
    const off=salt?13+207*chip()**1.34:(chip()>.768?1:-1)*(49+236*chip())
    const q=section(r,off)
    if(salt?q.y<1.036||q.y>46:q.rock<.22||q.river<.046||q.y-r.crossing.water<4.39)continue
    const pt=seat(s,off),height=pt.y-r.crossing.water
    const delta=1.77
    const x=seat(s,off+delta).y-seat(s,off-delta).y
    const y=seat(s+delta,off).y-seat(s-delta,off).y
    const gradient=Math.hypot(x,y)*.5/delta
    if(gradient<.54||height<1.||height>(salt?40:14)+chip()*10)continue
    const strata=.68*noise(s*.038+off*.009,.023*off)+.32*noise(s*.021,off*.062)
    if(strata<.161+.264*chip())continue
    const ridge=(.79+strata*.528)*smooth(44,143,Math.abs(off))
    const heading=.737+1.16*(noise(s*.014,off*.018)-.481)
    const extent=4.36+13.61*chip()**1.97
    const wide=extent*(1.312+chip()*.887)
    const tall=(.692+.662*chip())*extent
    const depth=extent*(.89+.671*chip())
    const size=salt?.289+.39*ridge:.339+.628*ridge
    const hue=.604+.338*chip()
    const base=pt.y-(salt?.611:.784)*tall*size
    const pitch=chip()*.207-.216
    place('stone'+(4+Math.floor(chip()*4)),pt.x,base,-s,wide*size,tall*size,depth*size,heading,pitch,hue)
  }
}

// A vertical joint can overhang the channel. Displace its wall laterally,
// with the offset vanishing at the waterline and under contiguous soil.
export function undercut(r,q,off){
  const a=Math.abs(off)
  if(a<37||a>415||q.y<r.crossing.water+.4||q.rock<.23)return 0
  const y=q.y-r.crossing.water
  const v=smooth(37,147,a)*smooth(415,281,a)*smooth(.4,6.58,y)*smooth(.23,.687,q.rock)
  const u=r.s+.29*y-.146*off
  const crack=noise(.037*u,y*.023)
  const base=noise(.078*u,y*.051+.075*crack)
  const ledge=noise(u*.065,(y+.154*u)*.139)
  const fissure=noise(u*.211+.39*ledge,(y+.12*u)*.226)
  const rib=smooth(.241,.596,crack)+smooth(.444,.622,base)*.61
  const fault=4.28*(smooth(.333,.612,ledge)-.46)-2.81*smooth(.14,.013,Math.abs(base-.31))
  const slab=14.17*(crack-.51)+6.8*(base-.516)+3.89*(rib-.769)
  return Math.sign(off)*v*(slab+fault+2.79*(fissure-.55))
}

// Old pines survive on the convex benches. The forest breaks at granite
// outcrops, avalanche clearings and the increasingly exposed ocean bluff.
// Give these older cohorts tall clear stems above a younger, lower storey.
export function oldGrowth(id,base,contact,plant,conifers){
  const start=id*TILE
  if(route(start+.5*TILE).wood<.057)return
  youngPines(start,contact,plant)
  const draw=rng(Math.imul(id,56717)+606431)
  for(let j=0;j<1730;j++){
    const s=start+TILE*draw(),r=route(s)
    const side=draw()>.491?-1:1
    const a=6.18+Math.pow(draw(),1.5)*172
    const off=a*side
    const x=r.x+off
    const crown=canopy(x,s)
    const ridge=noise(.0037*s,28+.0071*x)
    const pocket=noise(.016*s+.018*x,.022*s-.026*x)
    const stand=.63*crown+.179*pocket+.191*ridge
    const opening=Math.max(
      band(15800,16031,16241,16339,r.d),band(16818,16864,17009,17078,r.d),
      band(18112,18191,18551,18719,r.d),band(20013,20133,20224,20275,r.d))
    const frost=smooth(.11,.65,r.wood)*(1.-.88*opening)
    const exposed=(side<0?smooth(.229,.74,r.coast):smooth(.438,.98,r.coast))
    const sheltered=1.-exposed*smooth(.823,.21,pocket)*1.27
    const forest=frost*Math.max(.0,sheltered)*smooth(.56,.08,r.notch)
    const spacing=(.147+.753*smooth(.245,.671,pocket))*(side<0?.916:.731)
    if(draw()>forest*spacing||stand<.284+.495*draw())continue
    if(r.bridge>.11&&a<28||r.snow>.22||r.falls>.19&&off<0)continue
    const q=section(r,off)
    if(q.river>.067||q.chute>0||q.y<1.85||q.rock>.36+.184*draw())continue
    const point=contact(s,off)
    const dx=contact(s,off+2).y-contact(s,off-2).y
    const ds=contact(s+2,off).y-contact(s-2,off).y
    const grade=Math.hypot(dx,ds)*.25
    if(grade>.538+.546*draw()||a<7.31&&grade>.343)continue
    const age=smooth(.33,.733,stand+.12*draw())
    const h=(10.31+10.85*age+11.97*draw())*(1.-.367*exposed)*(.7+.34*smooth(1.06,.28,grade))
    const seed=draw()
    const variation=draw()
    if(a<39+19*draw()){
      // Keep the bridge camera unobstructed.
      if(r.crossing&&a<12&&Math.abs(r.d-r.crossing.from)<53)continue
      const type=variation>.515?.793+.205*seed:.268+.22*seed
      plant(point.x,point.y-.011*h,s,off,h,seed,type,Math.min(3.5,h*.101),.97)
    }else{
      const kind=variation<.117?4:variation>.576?5:7
      pineCard(conifers,r,base,point,h*(.372+.197*draw()),h,kind,seed,stand,179,.053)
    }
  }
}

// Group the youngest trees around seed parents on the sunny benches.
// A separate draw per pocket keeps each cluster stable over tile joins.
function youngPines(start,contact,plant){
  const first=mod(start,LENGTH)
  if(first>20332||first+TILE<19310)return
  for(const [d,side,height] of [
    [19331,-7.5,5],[19336,-11.1,8],[19351,-9.2,5.8],[19365,11.8,6.1],[19379,9.3,7],
    [19783,-14.8,20],[19790,-14.9,10],[19793,-11.1,8],[19805,-19,17],
    [19808,17,11.4],[19818,18,6],[19835,18,9],[19842,16.1,8],
    [20234,-8.8,6],[20238,-12.5,6],[20253,12.6,7],[20258,14,4.5],[20264,11,7.5],
    [20287,-13.2,7],[20294,-9.6,4.7],[20298,-13.2,6],
  ]){
    if(d<first-10||d>first+TILE+10)continue
    const draw=rng(Math.imul(d,63493))
    for(let i=0;i<7;i++){
      const s=start-first+d+(i?17*(draw()-.5):0)
      const off=side+(i?8*(draw()-.5):0),h=i?height*(.33+.47*draw()):height
      const seed=draw(),habit=i?.006+.207*draw():.51+.201*draw()
      if(s<start||s>=start+TILE||Math.abs(off)<6.68)continue
      const q=section(route(s),off)
      if(q.rock>.421)continue
      const root=contact(s,off)
      const grade=.5*Math.hypot(contact(s,off+1).y-contact(s,off-1).y,
        contact(s+1,off).y-contact(s-1,off).y)
      if(grade>.923)continue
      plant(root.x,root.y-.024*h,s,off,h,seed,habit,h*.181,.88)
    }
  }
}

// Windthrow follows the slope. Reject pieces that would bridge a gully
// or touch the carriageway. Record root contact under the whole span.
export function forestFloor(id,base,contact,marks,scrub,shrubs){
  const start=id*TILE
  const fallen=[],blocks=[]
  if(route(start+TILE*.5).wood<.17)return {fallen,blocks}
  graniteBlocks(start,base,contact,blocks,marks,scrub,shrubs)
  const roll=rng(Math.imul(id,333559)+60457)
  for(let j=0;j<52;j++){
    const s=start+7+roll()*(TILE-14)
    const u=(roll()-.5)*10,side=roll()<.5?-1:1
    const a=8.61+27.2*roll()**1.59,off=side*a,r=route(s)
    if(r.wood<roll()||r.notch>.05||r.bridge>.61||r.snow>.176)continue
    if(section(r,off).rock>.363||canopy(r.x+off,s)<.34)continue
    const radius=.075+.176*roll()**1.41
    const t=s+u,b=off+(roll()-.5)*6.
    if(Math.abs(b)<7.96)continue
    const low=contact(s,off),high=contact(t,b)
    const vx=high.x-low.x,vy=high.y-low.y-.24*radius
    const span=Math.hypot(vx,u),length=Math.hypot(span,vy)
    if(span<1.374||vy*vy>.227*span*span||low.y<1.84)continue
    let clear=true
    for(let n=0;n<=6;n++){
      const v=n/6,along=s+v*u
      const sideX=low.x+v*vx-route(along).x
      const gap=low.y+v*vy-contact(along,sideX).y
      if(Math.abs(sideX)<7.76||gap>radius*.61||gap< -radius*1.21){clear=false;break}
    }
    // Keep parallel logs from intersecting each other through the middle.
    for(let k=0;k<fallen.length&&clear;k+=8){
      const separation=Math.hypot(fallen[k]-low.x,fallen[k+2]+s-base)
      clear=separation>.873*(length+fallen[k+4])
    }
    if(!clear)continue
    fallen.push(low.x,low.y+radius*.606,base-s,2*radius,length,2*radius,Math.atan2(vx,-u),Math.atan2(span,vy))
    for(let n=0;n<=length*3;n++){
      const t=n/(length*3)
      marks.push(off+t*(b-off),s+t*u-start,radius*1.415,.83)
    }
  }
  // At bridge approaches the road bench remains clear, even though
  // grazing and fallen blocks extend down to the river's cut bank.
  for(let j=0;j<87;j++){
    const s=start+roll()*TILE,side=roll()>.56?1:-1
    const a=7.7+roll()**1.49*32.68,r=route(s)
    if(roll()>r.wood||r.notch>.07||r.snow>.165)continue
    const patch=.51*noise(s*.036,a*.013)+.49*noise(s*.013,side*3.57)
    if(patch<.355+.321*roll()&&r.bridge<.2)continue
    const b=.34+roll()**1.82*3.81,heading=roll()*3.576
    const n=4+Math.floor(roll()*12)
    for(let i=0;i<n;i++){
      const t=s+8.*(roll()+roll()-1)
      const off=side*(a+(roll()-.5)*7.67)
      if(t<start||t>=start+TILE||Math.abs(off)<5.34)continue
      const st=route(t),q=section(st,off)
      if(q.rock>.428||q.chute>.02||q.y<1.68||q.river>.31)continue
      const pt=contact(t,off)
      if(st.crossing&&pt.y<st.crossing.water+1.52)continue
      if(i>1&&roll()<.56){
        const h=.296+roll()**1.27*1.38,w=.814+roll()*.712
        const seed=roll()
        scrub.push(pt.x,pt.y-.279*h,base-t,h,w,seed*6.283)
        shrubs.push(pt.x,pt.y-.25*h,base-t,h*w*1.36,h*1.013,6,seed,patch)
        continue
      }
      const h=i===0?b:.186+b*.42*roll()**2.31
      if(Math.abs(off)<5.11+h*1.41)continue
      const w=h*(.911+.836*roll()),d=h*(1.06+.474*roll())
      const shape=h<.333?0:roll()<.4?2:4+Math.floor(roll()*4)
      const tint=.347+.337*roll()
      blocks.push(shape,pt.x,pt.y-h*(.422+roll()*.292),base-t,w,h,d,heading+roll()-.5,(roll()-.5)*.418,tint)
      marks.push(off,t-start,Math.max(w,d)*.644,.87)
    }
  }
  return {fallen,blocks}
}

// Broken slabs and smaller blocks below the granite rib on the
// opposite shoulder. The cutting itself is built in route.section.
function graniteBlocks(start,base,contact,blocks,marks,scrub,shrubs){
  const first=mod(start,LENGTH)
  if(first>19858||first+TILE<19630)return
  const lap=start-first
  // Closely spaced joints on the low face give way to massive,
  // weathered slabs at the top of the bank. Dip a short run of
  // blocks together. The open clefts between runs show the bed.
  for(let tier=0;tier<3;tier++){
    const draw=rng(27101+30913*tier)
    let edge=19630
    while(edge<19858){
      edge+=.3+8.31*draw()**2
      const dip=draw()*.37-.155,tilt=draw()*.4-.22
      const count=2+Math.floor(4*draw())
      for(let j=0;j<count;j++){
        const scale=.48+draw()*.95
        const z=(3.2+.674*tier)*scale
        const d=edge+.5*z
        edge+=z*(.671+.43*draw())
        const seed=rng(Math.round(1199*d))
        if(d<first||d>=first+TILE)continue
        const s=d+lap,cover=graniteCut(d)
        if(cover<.544||seed()<.12)continue
        const off=graniteFoot(s)+.92+tier*1.24+(seed()-.5)*.95
        const root=contact(s,off)
        const kind=seed()<.21?15+Math.floor(seed()*3):4+Math.floor(seed()*4)
        const w=(3.14+.47*tier)*(.83+.53*seed())
        const h=(2.37+2.87*seed()+.61*tier)*(.68+.37*scale)
        const flash=.761+.481*seed()
        const yaw=dip+.41*(seed()-.5)+Math.PI*(seed()>.5?1:0)
        const pitch=tilt+.247*(seed()-.5)
        const y=root.y-(.614+.141*seed())*h
        blocks.push(kind,root.x,y,base-s,w,h,z,yaw,pitch,flash)
        marks.push(off,s-start,Math.min(2.32,.54*w),.91)
      }
    }
  }
  const shoot=rng(Math.imul(first,31931))
  for(let i=0;i<164;i++){
    const d=first+TILE*shoot(),s=lap+d
    if(graniteCut(d)<.441)continue
    const ledge=graniteFoot(s)+5.31*shoot()
    const moisture=noise(.063*s,.681*ledge)
    if(moisture<.324)continue
    const h=(.49+1.27*shoot()**2)*(.547+moisture)
    for(let j=0;j<4;j++){
      const t=s+(j?2.5*(shoot()+shoot()-1):0)
      if(t<start||t>=start+TILE)continue
      const off=ledge+shoot()-.5,root=contact(t,off)
      const crown=h*(j?.33+.411*shoot():1)
      const seed=shoot(),w=.951+shoot()*.652,x=root.x-.209*crown
      scrub.push(x,root.y-.17*crown,base-t,crown,w,seed*6.283)
      shrubs.push(x,root.y-.19*crown,base-t,crown*w*1.43,crown,6,seed,moisture)
    }
  }
  // Station, signed offset, shape, dimensions, yaw, pitch, burial, tint.
  for(const [d,off,kind,w,h,z,yaw,tilt,depth,tint] of [
    [19770.4,-8.86,5,3.61,2.34,2.63,.611,.063,.28,1.22],
    [19772.7,-10.13,2,5.24,3.19,3.78,1.31,.157,.26,1.47],
    [19773.6,-7.73,4,2.43,1.52,2.15,.95,.183,.28,1.57],
    [19777.8,-9.89,6,4.53,3.07,3.41,-.22,-.234,.37,1.39],
    [19780.5,-8.69,7,3.94,2.71,3.28,-.453,-.104,.32,1.42],
    [19781.6,-7.44,2,2.97,1.82,2.31,-.21,.168,.31,1.64],
    [19784.7,-9.36,4,2.23,1.8,2.61,.423,.306,.37,1.12],
  ]){
    if(d<first||d>=first+TILE)continue
    const s=lap+d,root=contact(s,off)
    blocks.push(kind,root.x,root.y-depth*h,base-s,w,h,z,yaw,tilt,tint)
    marks.push(off,s-start,Math.max(w,z)*.61,.93)
  }
}
