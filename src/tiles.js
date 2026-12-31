import {shelfRocks} from './reefs.js'
import {sealHeight,sealSteps} from './road-profile.js'
import {wetRoad} from './spill.js'
import {foreshore} from './floodplain.js'
import {trimScrub} from './clearance.js'
import {strandline} from './coastal-flora.js'
import {pasture} from './pasture.js'
import {terraces,valleyFloor} from './terraces.js'
import {barrier} from './barrier.js'
import {drift} from './debris.js'
import {canopy,riverside,undercut,oldGrowth,forestFloor,woodland,pineCard} from './forest.js'
import {footing} from './footing.js'
import {imprint} from './sod.js'
import {lightGrid} from './light-grid.js'
import {TILE,route,section,smooth,mix,mod,noise,rng,bedrock,verge} from './route.js'
const {min,max,abs,sin,cos}=Math
const groundSteps=[0,3.18,3.46,3.64,3.98,4.38,4.96,5.6,6.2,7,7.9,9,10.2,11.6,13.1,14.8,17,20,24,28,33,40,48,57,67,80,95,112,132,155,182,213,252,300,354,416,500,610,750,960,1250,1600,1930]
function symmetric(list){return [...list.slice(1).reverse().map(n=>-n),...list]}
const ribbon=symmetric(sealSteps)
const dirt=symmetric([...groundSteps.slice(0,8),...Array.from({length:52},(_,i)=>6+i*.298),22,23.5,25.5,28,30,33,36,...groundSteps.slice(21).flatMap((x,i)=>{
  const y=i?groundSteps[i+20]:36
  // The last buttresses can still reach above the horizon at 400 m.
  // A single cell spanning 60 m fans its short ripples into long fins.
  const n=x>416?1:Math.ceil((x-y)/(x>213?25:x>92?7.6:3.6))
  return Array.from({length:n},(_,k)=>mix(y,x,(k+1)/n))
})])
// The phone keeps the complete shoulder and ridge silhouette. Use one
// common cross-section throughout the drive, including the banks. The
// shared samples meet exactly at each seam and the road stays unchanged.
const mobileGround=dirt.filter((off,i)=>{
  const d=abs(off)
  return d<6||d>305||(i-(dirt.length>>1))%(d<22?3:2)===0
})
// The banks need more transverse samples than the high alpine meadows.
// Keep all original vertices. At the boundary with a coarser neighbour,
// interpolate the extra points exactly along its straight edges.
const bank=dirt.flatMap((x,i)=>{
  const y=dirt[i+1]||x
  const n=Math.abs(x)<301&&Math.abs(y)<301?Math.max(1,Math.ceil((y-x)/(Math.abs(x)>161?4:1.94))):1
  return Array.from({length:n},(_,j)=>x+(y-x)*j/n)
})
const edges=bank.map(x=>{
  const i=dirt.findIndex(v=>v>=x)
  if(i<1||dirt[i]===x)return null
  return [bank.indexOf(dirt[i-1]),bank.indexOf(dirt[i]),(x-dirt[i-1])/(dirt[i]-dirt[i-1])]
})
function strip(offsets,steps){
  const count=offsets.length*(steps+1)
  if(count>65535)throw new RangeError('Road strip exceeds 16-bit index range')
  const p=new Float32Array(count*3),uv=new Float32Array(count*2),state=new Float32Array(count*4)
  const idx=new Uint16Array((offsets.length-1)*steps*6)
  let t=0
  for(let k=0;k<steps;k++)for(let i=0;i<offsets.length-1;i++){
    const a=k*offsets.length+i,b=a+1,c=a+offsets.length,d=c+1
    idx[t++]=a;idx[t++]=b;idx[t++]=c;idx[t++]=b;idx[t++]=d;idx[t++]=c
  }
  return {p,uv,idx,state}
}

export function makeTile(id,local=false,delta,compact=false,webgl=false){
  const start=id*TILE,road=strip(ribbon,90)
  const mid=route(start+TILE*.5)
  const base=local?start:0
  const channel=!!mid.crossing
  const shape=compact?mobileGround:channel?bank:dirt
  const dense=!compact&&mid.alpine+mid.coast+mid.lake+mid.wood>.2
  const sections=channel?(compact?135:Math.min(244,Math.floor(65535/shape.length)-1)):dense?270:90
  const ground=strip(shape,sections)
  let openCountry=true,snowy=false
  ground.depth=new Float32Array(ground.p.length/3)
  ground.verge=new Float32Array(ground.depth.length)
  ground.veil=new Uint8Array(4*ground.depth.length)
  ground.ao=new Float32Array(ground.p.length/3)
  for(const type of [0,1]){
    const rows=type?sections:90
    for(let k=0;k<=rows;k++){
      const s=start+k*TILE/rows, r=route(s)
      if(r.snow||r.wood)openCountry=false
      if(r.snow)snowy=true
      const buf=type?ground:road
      const steps=type?shape:ribbon
      for(let i=0;i<steps.length;i++){
        const off=steps[i],a=abs(off)
        const q=type?section(r,off):null
        const t=k*steps.length+i
        const lane=mod(s,2880)
        let dx=type?bedrock(s,q.y,off,q.rock*(1.-q.chute*.787*(r.cataract?smooth(10,2,abs(r.d-r.cataract.s)):0.))):0
        if(type&&(r.crossing?.gorge||r.crossing?.estuary&&off>0))dx+=undercut(r,q,off)
        buf.p.set([r.x+off+dx,type?q.y:r.h+sealHeight(off),base-s],3*t)
        buf.uv.set([off,k===rows&&lane===0?2880:lane],2*t)
        if(type){
          const localFlood=r.crossing&&q.river>.03
          const pool=localFlood?r.crossing.water:q.wet>.56?(off>0?4.1:-.6):-300
          buf.depth[t]=q.y-pool
          buf.verge[t]=a<16?verge(r,off<0?-1:1):4.28
          const cover=pasture(r,off)
          if(r.wood>0)cover[2]=r.wood*canopy(r.x+off,s)
          for(let i=0;i<4;i++)buf.veil[4*t+i]=Math.round(255*cover[i])
          const bank=q.gravel
          buf.state.set([q.rock,r.wood,r.snow*(1.-bank)*(1.-r.tunnel*smooth(9,5,a)),(off<0&&r.falls>0)?-r.falls*(.161+.839*q.chute):Math.max(q.wet,bank*2)],4*t)
        }
        else buf.state.set([wetRoad(r,off),r.snow,r.tunnel,r.bridge],4*t)
      }
    }
  }

  if(channel&&!compact)for(const k of [0,sections]){
    if(route(start+(k?1.5:-.5)*TILE).crossing)continue
    const offset=shape.length*k
    for(let i=0;i<shape.length;i++){
      if(!edges[i])continue
      const [a,b,u]=edges[i]
      for(let lane=0;lane<2;lane++){
        const p=ground.p
        p[(offset+i)*3+lane]=mix(p[(offset+a)*3+lane],p[(offset+b)*3+lane],u)
      }
    }
  }
  // Concavity between neighbouring samples is a short-range occlusion
  // estimate. Cache it per vertex so indirect light reaches exposed ribs.
  const span=shape.length, p=ground.p
  for(let t=0;t<ground.ao.length;t++){
    const off=shape[t%span]
    let cavity=0
    if(t>=span&&t<ground.ao.length-span&&abs(off)>5&&abs(off)<190){
      const i=t*3
      for(const j of [3,3*span]){
        const lat=Math.sign(off)*(p[i+j]+p[i-j]-2*p[i])
        const height=(p[i+1+j]+p[i+1-j]-2*p[i+1])
        cavity+=max(0,min(1, (height-lat)*.46))
      }
    }
    ground.ao[t]=1-.249*cavity
  }

  const contact=footing(ground,id)
  const marks=[],scrub=[],grass=[],shrubs=[],conifers=[],boulders=[],posts=[],fences=[],rails=[]
  const {plant,resolve}=woodland(id,base,marks)
  const rand=rng(Math.imul(id,0x369dea0f))
  // The compatibility drive uses individual tufts and no compute sward.
  const seeds=webgl?4200:37800
  for(let i=0;i<seeds;i++){
    const s=start+rand()*TILE, r=route(s)
    const side=rand()>.5?1:-1
    const off=side*(4.19+Math.pow(rand(),1.391)*31),a=abs(off)
    const q=section(r,off),x=r.x+off
    if(a<8.7&&a<verge(r,side)+.16*noise(s*.483,off*.965)-.164||q.river>.18||r.bridge>.12&&(!r.crossing?.gorge||a<6.041)||r.tunnel>.12||q.wet>.48&&a>7.6||q.y-r.h>4||q.rock>.5&&a>7)continue
    const density=.28*noise(x*.41,s*.4)+.32*noise(x*.23,s*.15)+.4*noise(x*.075,s*.059)
    if(rand()<1.062*r.snow||density<.185||q.rock>.38&&a>7.2)continue
    const [gravel,bush,water,nz]=pasture(r,off)
    if(nz>0&&rand()<nz*(.662*gravel+.11*bush+.08*(1.-density)))continue
    const mat=rand()>.523+.78*(density-.48)
    const lakeside=side>0&&r.lake>.56?(.685+.253*smooth(8300,9200,r.d)):1
    const baseHeight=lakeside*(mat?.101+rand()*.221:.224+rand()**1.86*.67)*(1.09-.65*r.wood)*mix(.354,1,smooth(4.28,6.1,a))*(.21+1.41*density)
    const rush=smooth(.274,.756,.78*density+.22*water)
    const slide=smooth(.19,.482,q.rock)*(1.-smooth(.31,.739,noise(s*.072,x*.116)+.145*water))
    if(slide>.66&&density<.737)continue
    let h=baseHeight*mix(1,.658+.39*rush-.263*gravel,nz)*(1.-.763*slide)
    let species=(rand()<.285?0:rand()<.37?1:rand()<.47?2:3)+(density*.4+r.wood>.61?8:0)
    let w=h*(1.+nz*(mat?.56:.231))*(mat?1.93+rand()*1.65:1.06+.908*rand())
    const seed=rand()
    // Cull only after sampling to leave the opposite bank unchanged.
    if(q.chute>.6)continue
    // Pine needles smother grass on closed benches. Keep the sunny
    // fringe and islands of taller growth in the natural openings.
    if(r.wood>.035){
      const shade=r.wood*smooth(.241,.72,canopy(x,s))*smooth(4.22,6.85,a)
      if(seed<shade*(1.24-.78*density))continue
      h*=1-.37*shade
      w*=1-.21*shade
    }
    let cover=mix(density,.088+.84*density-.21*water,nz)
    // Snow tussock favours the folds between wind-scoured alluvial bars.
    // Around those islands grow low mats of fescue and moss. Use the same
    // root samples for both, so the rate of change stays local to a patch.
    if(nz>0){
      const fold=noise(.087*x-.033*s,.062*s+.023*x)
      const tuft=noise(.367*x+.14*s,.251*s-.121*x)
      const lee=smooth(.321,.672,.489*fold+.23*tuft+.281*density-.083*gravel)
      const ripe=seed*.372+.42*density+.208*tuft
      const stand=!mat&&ripe>.671-.329*lee
      const size=stand?.694+.318*lee:.431+.241*lee
      const width=stand?.921+.137*lee:.615+.257*lee
      const k=nz*(1.-.42*r.lake)
      h*=mix(1,size,k)
      w*=mix(1,width,k)
      if(k>.07){
        species=species%4+(stand?24:16)
        const flats=valleyFloor(r.d)
        h*=1-flats*(.385-.159*lee)
        w*=1-flats*(.369-.19*lee)
        cover=.47*water+.29*tuft+.24*fold+flats*.052
      }
    }
    marks.push(off,s-start,w*.377,(.641+seed*.28)*(species>=16&&species<20?.62:1))
    const root=contact(s,off)
    grass.push(root.x,root.y-.091*h,base-s,w,h,species,seed,cover)
  }
  // Broken shelter belts of scrub favour damp drainage lines, with dwarf
  // shoots clustered around each established crown. Keep the verge open.
  const roll=rng(Math.imul(id,488657)+131)
  for(let j=0;j<788;j++){
    const side=roll()>.5?1:-1
    const edge=roll()<.296
    const s=start+roll()*TILE,off=side*(edge?7.46+roll()*4.54:8.6+344*roll()**1.68)
    const r=route(s),x=off+r.x
    if(r.snow>.53||r.bridge>.1||r.tunnel>.09)continue
    const damp=.51*noise(x*.018,s*.011)+.31*noise(x*.056,s*.024)+.18*noise(x*.316,s*.128)
    const [gravel,shrub,moisture,nz]=pasture(r,off)
    const spot=.31*damp+.473*shrub+.174*moisture-.109*gravel
    const patch=.013*nz+mix(edge?(.67*noise(side*29,s*.019)+.33*damp):damp,spot,nz*.491)
    if(patch+.13*r.wood+.06*r.coast<.574+roll()*.096+.079*r.snow)continue
    const radius=.54+roll()**1.4*1.38+.56*r.wood
    const count=2+Math.floor(roll()*9)
    for(let k=0;k<count;k++){
      const st=s+(roll()-.5)*19
      if(st<start||st>=start+TILE)continue
      const local=off+(roll()-.5)*(edge?4.81:21)
      const a=abs(local)
      if(a<5.89)continue
      const v=route(st),q=section(v,local),x=v.x+local
      if(a<9&&a<verge(v,side)+.38||q.rock>.44&&a>8.5||q.wet>.51&&a>8||q.gravel>.16||v.tunnel>.12||v.bridge>.14)continue
      // Dense stands shade out the highest brush at the sides of the road.
      const shade=v.wood*smooth(41,10,a)*smooth(.138,.771,canopy(x,st))
      const open=valleyFloor(v.d)*(.382+.618*smooth(87,17,a))
      const h=(.46+roll()**1.46)*radius*mix(1,.673+.311*shrub,nz)*
        (.47+patch*.765)*(local>0&&v.lake>.56?.48:1)*(1.-shade*.724)*(1.-open*.315)
      const w=.86+roll()*.81
      const angle=roll()
      if(q.chute>.48)continue
      if(angle<shade*.44||(angle*11.41)%1<open*.247)continue
      const root=contact(st,local)
      if(a<82){
        scrub.push(root.x,root.y-h*.223,base-st,h,w,angle*6.283)
      }
      shrubs.push(root.x,root.y-h*.271,base-st,h*w*1.36,h*1.124,6,angle,patch)
    }
  }
  for(let i=0;i<1460;i++){
    const s=start+rand()*TILE,r=route(s)
    const side=rand()>.5?1:-1
    const off=side*(6.1+Math.pow(rand(),1.33)*295),a=abs(off),x=r.x+off
    const q=section(r,off)
    if(a<9&&a<verge(r,side)+.5||r.snow>.3||q.wet>.42||r.crossing&&q.y<=r.crossing.water+1.71||q.river>.28||r.bridge>.5&&a<85||q.rock>.39&&a>7.9&&a<90)continue
    const density=noise(x*.056,s*.042)*.58+noise(x*.016,s*.013)*.42
    const root=contact(s,off)
    const forest=.78*r.wood-.32*r.coast+.25*r.alpine
    if((r.d>10600&&r.d<31700)&&density+forest*.57>.887&&a>8&&r.snow<.75&&!(r.lake>.61&&side>0&&a<24)){
      if(r.crossing?.gorge&&q.rock>.41)continue
      const h=(4.5+rand()**.87*14)*(.61+forest*.75)
      if(a<57&&i<669){
        const shape=rand(),angle=rand()
        if(q.chute>.48)continue
        plant(root.x,root.y-.194-h*.008,s,off,h,shape,angle,h*.239,.849)
      }
      else if(a>=48||a>22&&i>995){
        const kind=rand()<.49?4:rand()<.51?5:7
        const span=h*(.481+.22*rand()),angle=rand()
        if(q.chute>.48)continue
        pineCard(conifers,r,base,root,span,h,kind,angle,density,302,.054)
      }
    }else if(density>.544&&rand()>.38){
      const [gravel,shrub,moisture,nz]=pasture(r,off)
      if(nz>0&&shrub+rand()*.409<.522*nz)continue
      const h=(.39+rand()**1.72*1.39)*(.52+density)*mix(1.,.62+.843*shrub,nz)
      const angle=rand(),height=a<43?h*(.43+rand()*.53):0,angle2=a<43?rand():0
      if(q.chute>.48)continue
      shrubs.push(root.x,root.y-.226*h,base-s,h*1.58,h,6,angle,density)
      if(a<43)shrubs.push(root.x+.24*h,root.y-.211*h,base-s+.24*h,h*1.74,height,6,angle2,density)
    }
  }
  // Alpine stands gather along the edges of the braided floodplain.
  // The same drainage field spans tile joins. Leave clearings in between.
  if(mid.d>10600&&mid.d<31700&&mid.wood<.8&&mid.snow<.42){
    const grove=rng(Math.imul(id,3893917)+16)
    for(let i=0;i<3300;i++){
      const s=start+grove()*TILE,off=(grove()>.5?1:-1)*(71+grove()*535)
      const r=route(s),x=r.x+off
      const wet=.473*noise(x*.0067,s*.009)+.417*noise(x*.021,s*.013)+.11*noise(x*.069,s*.071)
      if(wet<.682+.06*grove()||r.snow>.46||r.bridge>.24)continue
      if(r.lake>.17&&off>0||r.coast>.12&&off<0)continue
      const q=section(r,off)
      if(q.rock>.46||q.gravel>.18||q.y<2.87)continue
      const height=(4.6+grove()*8.43)*(.51+smooth(.679,.925,wet))
      const type=grove()>.5?7:grove()<.66?4:5
      const root=contact(s,off)
      pineCard(conifers,r,base,root,(.44+grove()*.48)*height,height,type,grove(),wet,606,.087)
    }
  }
  // On the lake-facing bank, low scrub takes root just above flood
  // level and shelters the cobble shoals. Retain the view over it.
  if(mid.lake>.36){
    const grow=rng(Math.imul(id,421239)+45683)
    for(let i=0;i<2246;i++){
      const s=start+grow()*TILE,r=route(s)
      const off=6.29+(22.1+r.shore*1.033)*grow()**1.446
      const [gravel,shrub]=pasture(r,off)
      if(off<verge(r,1)+.61||r.bridge>.076)continue
      const p=contact(s,off)
      const height=p.y-4.1
      const wet=smooth(6.8,1.22,height)*smooth(.33,1.45,height)
      if(height<.621||height>19.5)continue
      if(.665*shrub+.158*wet-.11*gravel+.37*noise(.043*s,.089*off)<.479+.279*grow())continue
      const h=(.153+grow()**1.46*1.214)*(.565+.688*wet+.638*shrub)*smooth(5.0,11,off)
      const w=.88+grow()*.782,angle=grow()
      if(off<31&&h>.48){
        scrub.push(p.x,p.y-.254*h,base-s,h,w,angle*6.283)
      }
      shrubs.push(p.x,p.y-.303*h,base-s,h*w*1.8,h*1.32,6,angle,shrub)
    }
  }
  // Dark mats of hebe occupy protected folds of the moraine. Crowns
  // overlap within a colony. Keep the stony runnels and ridges open.
  if(mid.lake>.15){
    const grow=rng(Math.imul(id,28771)+48721)
    for(let i=0;i<610;i++){
      const center=start+grow()*TILE,off=-(12+grow()**1.349*239)
      const r=route(center),[scree,shrub]=pasture(r,off)
      if(r.lake<.22||r.bridge>.18||shrub-.49*scree<.512+.396*grow())continue
      const count=3+Math.floor(grow()*13)
      const size=.516+grow()**1.76*1.85
      for(let j=0;j<count;j++){
        const s=center+(grow()+grow()-1)*16.1
        const distance=off+(grow()+grow()-1)*9.3
        if(s<start||s>=start+TILE||distance>-10.39)continue
        const p=contact(s,distance),v=route(s)
        if(p.y<4.7||v.cataract&&abs(v.d-v.cataract.s)<42||v.tunnel>.17||v.crossing&&p.y<v.crossing.water+2.8)continue
        const h=size*(.64+grow()**1.17*1.039)
        const w=.796+grow()*.796,angle=grow()
        if(distance>-36&&h>.641){
          scrub.push(p.x,p.y-.238*h,base-s,h,w,angle*6.283)
        }
        shrubs.push(p.x,p.y-.341*h,base-s,h*w*1.724,h*1.316,6,angle,shrub)
      }
    }
  }
  // A few stunted groups survive in the lee below the high col.
  // Follow a sheltered band instead of a regular line along the verge.
  if(mid.opening>.04){
    const lee=rng(Math.imul(id+31,182371))
    for(let i=0;i<23;i++){
      const focus=start+lee()*TILE
      const side=lee()>.42?-1:1
      const distance=16+lee()*143
      const zone=noise(focus*.0046,distance*.0063)
      if(zone<.474||lee()<.38)continue
      const width=5.1+lee()*13.52
      for(let k=0;k<Math.round(12*zone);k++){
        const s=focus+(lee()+lee()-1)*width*2.2,off=side*(distance+(lee()+lee()-1)*width)
        if(s<start||s>=start+TILE||Math.abs(off)<12)continue
        const r=route(s)
        if(r.opening<.63||section(r,off).rock>.34)continue
        const root=contact(s,off)
        const h=(1.73+lee()**.97*5.32)*(.53+zone*.56)
        plant(root.x,root.y-.139*h,s,off,h,lee(),lee(),h*.21,.812)
      }
    }
  }
  riverside(id,base,contact,conifers,shrubs,scrub,plant)
  oldGrowth(id,base,contact,plant,conifers)
  const pine=resolve(conifers)
  // Shade-loving undergrowth collects at the foot of the slope.
  if(mid.wood>.05){
    const scatter=rng(Math.imul(id,85227))
    for(let j=0;j<1420;j++){
      const s=start+scatter()*TILE,r=route(s)
      const off=(scatter()<.5?-1:1)*(5.11+32*scatter()**1.29)
      if(r.tunnel>.1||r.bridge>.1&&(!r.crossing?.gorge||Math.abs(off)<6.04))continue
      const q=section(r,off)
      const patch=noise((r.x+off)*.138,s*.14)
      if(q.river>.21||patch+scatter()*.29<.58||r.wood<scatter())continue
      const h=(.25+.95*scatter()**1.45)*(.4+.96*patch)
      const root=contact(s,off)
      const w=1.58+scatter(),angle=scatter()
      if(q.chute>.48)continue
      if(Math.abs(off)<23&&patch>.627){
        scrub.push(root.x,root.y-.231*h,base-s,h,.63*w,angle*6.283)
      }
      shrubs.push(root.x,root.y-h*.26,base-s,h*w,h,6,angle,patch)
    }
  }
  for(let i=0;i<284;i++){
    const s=start+rand()*TILE,r=route(s),side=rand()>.5?1:-1
    const off=side*(3.65+rand()**2*43), a=abs(off)
    const q=section(r,off)
    if(r.bridge>.15||r.tunnel>.1||a<9&&a<verge(r,side)-.21)continue
    let scale=a<6?.035+rand()*.14:(.1+rand()**3*2.65)*(.3+q.rock)
    const root=contact(s,off)
    boulders.push(root.x,root.y-.05*scale,-s,scale,rand(),rand())
    marks.push(off,s-start,scale*.64,.89)
  }
  for(let side of [-1,1]){
    for(let i=0;i<TILE;i+=4){
      const s=start+i,r=route(s),off=side*4.22
      const rail=barrier(r,side)
      if(r.tunnel>.02)continue
      if(rail)rails.push(s,side,+(r.crossing!=null&&r.d>=r.crossing.from&&r.d<r.crossing.to))
      else if(i%36===0&&!barrier(route(s-4),side)&&!barrier(route(s+4),side)){
        // Sparse paired guide posts in the straight open country.
        // Keep the short interval on bridges, approaches and cuttings.
        if(r.d>=4270||r.bridge>.01||r.crossing||s%108===0)posts.push(s,side)
      }
      if(!rail&&r.bridge<.01&&noise(s/402,side*13)>.717&&r.lake+r.coast+r.alpine<.2)fences.push(s,side)
    }
  }
  const {fallen,blocks}=forestFloor(id,base,contact,marks,scrub,shrubs)
  shelfRocks(id,base,blocks)
  strandline(id,base,contact,blocks,scrub,shrubs,marks)
  foreshore(id,base,contact,delta,blocks,scrub,shrubs,marks)
  const debris=webgl?[]:drift(id,ground,marks)
  const fringe=grass.length
  if(!webgl)terraces(id,base,contact,grass,scrub,shrubs,debris,marks)
  trimScrub(base,scrub,shrubs,marks,start)
  const roots=new Float32Array(grass)
  return {id,base,road,ground,openCountry,snowy,debris,fallen,blocks,points:webgl?null:lightGrid(id),sod:webgl?imprint(marks,128,256):imprint(marks),scrub:new Float32Array(scrub),grass:roots,
    tussocks:roots.subarray(fringe),shrubs:new Float32Array(shrubs),conifers:new Float32Array(conifers),pine,boulders,posts,fences,rails}
}
