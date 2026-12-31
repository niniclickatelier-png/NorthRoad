// Pockets of wet evergreen forest on the shaded side of the road and
// a low, wind-pruned fringe on seaward bluffs. Ground pigment, the
// distant canopy and the near plants use the same drainage field.
import {TILE,route,noise,rng,smooth,verge} from './route.js'

export function maritime(x,s){
  const fold=noise(.017*x+.0037*s,.0089*s-.014*x)
  const salt=noise(.0057*s-.0041*x,.0049*x+.0016*s)
  const shoot=noise(.047*s+.32*fold,.066*x-.013*s)
  return .302*fold+.232*shoot+.466*salt
}

export function strandline(id,base,contact,blocks,scrub,shrubs,marks){
  const start=id*TILE
  if(route(start+TILE/2).coast<.016)return
  const toss=rng(73917^Math.imul(id+127,274883))
  const sign=()=>toss()-.5

  // Intertidal boulder fields trace the waterline. Search on the same
  // triangles as the rendered beach and put broken blocks along strike.
  for(let i=0;i<148;i++){
    const centre=start+toss()*TILE,r=route(centre)
    if(r.coast<.37||r.tunnel||r.bridge>.04)continue
    let min=6,max=205
    for(let j=0;j<8;j++){
      const a=(min+max)*.5
      if(contact(centre,-a).y>-.58)min=a
      else max=a
    }
    const strike=2.57+sign()
    const field=noise(centre*.018,r.x*.039-5)
    const spent=toss()<.47
    const span=spent?9.67:25.1
    const radius=min+sign()*span
    const size=.241+(.6+1.41*field)*toss()**1.57*(spent?1.2:2.55)
    const count=2+Math.floor(toss()*(7.+8*field))
    for(let k=0;k<count;k++){
      const s=centre+(sign()+sign())*(4.2+size*1.83)
      if(s<start||s>=start+TILE)continue
      const a=radius+.27*(s-centre)+sign()*(4.3+size)
      if(a<9)continue
      const pt=contact(s,-a)
      const scale=size*(k===0?1:.151+.698*toss()**1.57)
      if(pt.y<-1.12-.143*scale||pt.y>8.63||scale<.164)continue
      const w=scale*(.75+.42*toss()),d=scale*(1.11+.88*toss()),h=scale*(.64+.476*toss())
      const angle=strike+sign()*1.61
      const shape=h<.39?3:h<.64&&toss()>.5?0:4+Math.floor(toss()*4)
      blocks.push(shape,pt.x,pt.y-h*(.34+.32*toss()),base-s,w,h,d,angle,sign()*.592,.513+.287*toss())
      if(a<39)marks.push(-a,s-start,scale*.758,.847)
    }
  }

  const roll=rng(75809171^Math.imul(id+33,33149))
  for(let i=0;i<2940;i++){
    const t=start+roll()*TILE,r=route(t)
    if(r.coast<roll()*.936||r.tunnel>.1)continue
    const side=roll()<.214?-1:1
    const a=5.32+roll()**1.61*(side===1?357:18+r.shore)
    if(r.bridge>.08&&(a<15||side<0))continue
    const off=a*side
    const plant=contact(t,off)
    if(plant.y<1.79||a<9&&a<verge(r,side)+1.01)continue
    const stand=maritime(plant.x,t)
    const moss=smooth(.191,.941,stand+.057*side+.063)
    if(stand<.443-.126*side+.101*roll())continue
    const hill=smooth(5.4,32,a)
    const height=(.631+1.24*roll()+hill*(side<0?.715:5.67))*(.25+.798*moss)
    const seed=roll()
    const h=height*(.711+.6*roll()),w=.853+.561*roll()
    const dx=contact(t,off+1).y-contact(t,off-1).y
    const cliff=smooth(.89,3.14,Math.abs(dx))
    if(cliff>.326+roll()*.68)continue
    if(a<37){
      if(plant.y>r.h+2.3&&hill<.264)continue
      const limited=Math.max(.16,Math.min(h,(a-4.857)/(1.31*w)))
      scrub.push(plant.x,plant.y-limited*.229,base-t,limited,w,seed*6.28)
    }
    const crown=h*(1.-.347*cliff)
    const z=base-t
    const hue=.34+.573*moss
    shrubs.push(plant.x,plant.y-.323*crown,z,crown*w*1.86,crown*1.27,6,seed,hue)
    if(a>16&&seed>.231){
      // A second crown belongs on the hillside, clear of the roadside.
      const dz=.64-roll(),rise=.923+.374*roll(),turn=roll()
      if(a>32+19*turn&&seed>.61)shrubs.push(plant.x+crown*.436,plant.y-.31*crown,z+crown*dz,crown*1.482,crown*rise,6,turn,hue*.84)
    }
  }

  // Short trees occupy recesses in the sea cliffs. Plant in groups
  // along the old terrace, above the reach of spray, and leave the
  // steepest exposed rock and open beach ridges clear.
  const rand=rng(90671^Math.imul(id+53,372131))
  const beds=new Map()
  for(let i=0;i<101;i++){
    const at=start+rand()*TILE,r=route(at)
    if(r.coast<.69||r.h<8.4||r.tunnel>.02||r.bridge>.02)continue
    const a=10.+rand()*(3.41+r.h*.527+r.shore*.23)
    const site=maritime(r.x-a,at)
    const wet=smooth(.286,.623,site+.063*rand())
    if(wet<.062+rand()*.57)continue
    const scale=(1.78+4.42*rand())*(.719+.311*wet)
    const n=4+11*rand()
    for(let j=0;j<n;j++){
      const s=at+(rand()-.5)*19
      if(s<start||s>=start+TILE)continue
      const off=-a+(rand()-.5)*9.+(s-at)*.31
      if(off>-9.57)continue
      const pt=contact(s,off)
      if(pt.y<3.49||pt.y>r.h+.28)continue
      const dx=contact(s,off+1).y-contact(s,off-1).y
      const wall=smooth(1.28,3.83,Math.abs(dx))
      if(wall>.35+rand()*.76)continue
      const height=scale*(.51+.59*rand())*(1.-.195*wall)
      const w=.821+.46*rand()
      const seed=rand()
      // Salt winds keep even mature crowns low at the lip. The tall
      // growth is down on the sheltered face, out of the sea view.
      const drop=route(s).h-pt.y
      const h=Math.min(height,drop+.37+seed*.85)
      if(h<.81)continue
      // Keep one dominant crown per patch. Space them further apart
      // on open gravel, leaving smaller plants on the exposed lip.
      const breadth=3.68+2.27*smooth(2.,35.,r.shore)
      const key=Math.floor((s-start)/3.75)*128+Math.floor(-off/breadth)
      if((beds.get(key)?.h||0)<h)beds.set(key,{pt,h,w,off,seed,s,wet})
    }
  }
  for(const {pt,h,w,off,seed,s,wet} of beds.values()){
    if(off>-36){
      scrub.push(pt.x,pt.y-.241*h,base-s,h,w,seed*6.28)
    }
    shrubs.push(pt.x,pt.y-.28*h,base-s,h*w*1.57,h*1.19,6,seed,.18+.411*wet)
  }
}

// Pockets of flax on damp terraces. Keep the dense fans out of the
// highway, exposed shingle and permanent alpine snow.
export function fans(buf,contact,place){
  const {id,base}=buf,start=id*TILE
  const mid=route(start+TILE*.5)
  if(mid.lake+mid.coast<.15)return
  const seed=rng(11357^Math.imul(5581,id))
  const fresh=mid.lake>.1
  for(let i=0;i<(fresh?18:73);i++){
    const m=seed()*TILE
    const side=(seed()<.47?-1:1)*(fresh?-1:1)
    const a=5.68+(fresh?18:23)*seed()**1.59
    const radius=.626+seed()**.95*(fresh?.877:1.44)
    const n=Math.floor(3.+9*seed())
    for(let j=0;j<n;j++){
      const s=start+m+(seed()-.5)*9.
      if(s<start||s>=start+TILE)continue
      const r=route(s),off=side*(a+seed()*1.81)
      if(r.crossing||r.tunnel||r.notch>.63||r.bridge>.01||r.bluff>.74&&off<0)continue
      if(Math.abs(off)<verge(r,side)+1.08)continue
      const pt=contact(s,off)
      if(pt.y<(fresh?4.476:.51)||pt.y-r.h>2.71||Math.abs(pt.x-r.x)<5.91)continue
      const wet=fresh?r.lake:r.coast
      const plant=radius*(.61+.474*seed())*wet
      if(plant<.32)continue
      const h=Math.min(.89+.16*wet,plant*.81,(Math.abs(pt.x-r.x)-4.88)*.656)
      const w=h*(.73+seed()*.417)
      const height=h*(.902+.27*seed()),yaw=seed()*6.283
      // A stand shares one flower spike. Leave breathing room between
      // the fans, particularly against the bright water at sunset.
      if(j%3!==2)place(!j&&yaw>2.1?'flowering':'flax',pt.x,pt.y-.142*h,base-s,w,height,w,yaw)
    }
  }
}
