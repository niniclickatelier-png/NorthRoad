import {pasture} from './pasture.js'
import {valleyFloor} from './terraces.js'
import {footing} from './footing.js'
import {band,noise,rng,route,section,TILE,smooth,verge} from './route.js'

// Exposed schist has a preferred direction of fracture. On each bar a
// few split slabs have survived, followed by a train of progressively
// smaller stones pointing downstream. Most lie nearly flush with the sod.
function shingle(id,contact,marks,out){
  const random=rng(Math.imul(id+371,316617))
  const scatter=rng(Math.imul(id+3997,1793861))
  const start=id*TILE
  for(let i=0;i<327;i++){
    const centre=start+random()*TILE
    const side=random()<.5?1:-1
    const offset=side*(5.15+random()**1.77*27)
    const r=route(centre)
    const [gravel,brush,,nz]=pasture(r,offset)
    const shelf=noise(.16*offset-.038*centre,.056*centre)
    if(r.bridge>.07||nz<.43||r.tunnel>.05||.562*gravel+.521*shelf-.131*brush<.041+.54*random())continue
    const angle=2.17*noise(.018*centre,.026*offset)-.93
    const parent=.106+random()**2*(.436+.736*gravel+.362*shelf)
    const run=1.29+parent*4.2+random()*2.71
    const count=3+Math.floor(15*random()**1.46+gravel*9)
    const patina=.41+.64*random()
    for(let j=0;j<count;j++){
      const t=j?(random()+random()-1)*run:0
      const s=centre+t
      if(s<start||s>=start+TILE)continue
      const off=offset+.44*t*angle+(j?(random()+random()-1)*(.86+parent*2.83):0)
      const v=route(s),a=Math.abs(off)
      const h=j?.036+parent*(.051+.491*random()**2)*(1.-.65*Math.abs(t)/run):parent
      if(a<Math.max(5.04,verge(v,side)+.12)+h*1.35)continue
      const q=section(v,off)
      if(q.wet>.16||q.river>.17||q.rock>.322||v.bridge>.01)continue
      const p=contact(s,off)
      if(Math.abs(p.x-v.x)<5+h*1.3)continue
      const w=h*(1.07+1.32*random()),d=h*(1.13+1.26*random())
      const skew=angle+(random()+random()-1)*1.42
      const dip=(random()-.5)*.715
      const k=patina*(.612+.65*random()+(random()>.851?.85:0))
      const shape=h>.36?4+Math.floor(4*random()):h>.067?11:3
      const burial=.19+.44*random()
      // A split parent projects above the grass while its train of
      // shingle lies almost flush with the gravel. Leave the banks
      // beside the lake and the strip beside the lane unchanged.
      const core=!j&&h>.36&&a>7.2&&shape!==4&&valleyFloor(v.d)>.5
      if(core){
        const size=h+.923*smooth(6.8,10.9,a)*smooth(1.41,.38,h)*(.41+.71*shelf)
        const span=size*(.724+.392*w/h),depth=size*(.64+.397*d/h)
        const index=15+(shape-5)
        out.push(index,p.x,p.y-(.177+.495*burial)*size,-s,span,size,depth,skew,dip,.173+.48*k)
        marks.push(off,s-start,Math.max(span,depth)*.709,.889)
      }else{
        out.push(shape,p.x,p.y-burial*h,-s,w,h,d,skew,dip,k)
        marks.push(off,s-start,Math.max(w,d)*.684,.816)
      }
      // A fan of light, freshly broken facets trails the upstanding
      // slab. Keep their texture and direction local to that fracture.
      if(j||h<.176||scatter()>valleyFloor(v.d)*(.63+.36*shelf))continue
      const pieces=6+Math.floor(11*scatter()+7*gravel)
      for(let n=0;n<pieces;n++){
        const u=(scatter()+scatter()-.864)*(1.813+1.91*h)
        const at=s+u
        if(at<start||at>=start+TILE)continue
        const b=off+.423*u*angle+(scatter()+scatter()-1)*(1.46+h)
        const scale=(.093+.249*scatter()**1.42)*(.59+.63*h)*(1.-.37*Math.abs(u)/run)
        const rd=route(at)
        if(Math.abs(b)<Math.max(5.,verge(rd,side)+.28)+scale*1.76||rd.bridge||rd.tunnel)continue
        const bank=section(rd,b)
        if(bank.rock>.322||bank.wet>.16||bank.river>.17)continue
        const foot=contact(at,b)
        if(Math.abs(foot.x-rd.x)<5.+scale*1.71)continue
        const span=scale*(1.36+1.54*scatter()),length=scale*(1.12+1.12*scatter())
        const colour=.478+.543*scatter()+.079*k
        out.push(scale>.103?11:3,foot.x,foot.y-(.217+.29*scatter())*scale,-at,span,scale,length,
          angle+(scatter()-.5)*2.92,dip*.39+(scatter()-.5)*.784,colour)
        marks.push(b,at-start,Math.max(span,length)*.662,.78)
      }
    }
  }
}

// Bands of debris follow old outwash channels. A pressure ridge has a
// few exposed erratics, a tail of smaller slabs and a halo of shingle.
// Keep all three on the same triangulated surface that catches the light.
export function drift(id,ground,marks){
  const start=id*TILE,local=route(start+TILE/2)
  const boulders=[]
  const contact=footing(ground,id)
  // A few detached slabs remain intact near the talus toe. Finer stones
  // tumble towards the ditch in clusters under the fractured sections.
  const split=rng(Math.imul(id+397,7448587))
  function apron(s,side,a,mass,angle,lightness){
    if(s<start||s>=start+TILE)return
    const r=route(s)
    if(r.bridge>.01||r.tunnel>.02||a<verge(r,side)+.17)return
    if(r.cataract&&Math.abs(r.d-r.cataract.s)<8.46)return
    const q=contact(s,side*a)
    const relief=q.y-r.h
    if(relief>3.756||relief<-.48)return
    const base=contact(s,side*(a-.64))
    const rise=q.y-base.y
    if(rise>.825||rise<-.57)return
    const height=mass*(.524+.319*split())
    const width=mass*(.813+.561*split())
    const depth=mass*(.774+.515*split())
    const value=(mass<.39?.427:.61)*lightness*(.81+.29*split())
    const shape=mass<.39?3:4+Math.floor(split()*4)
    const burial=height*(.341+.215*split())+Math.max(0,rise)*.096*mass
    const tilt=side*(.298*split()-.143)-side*Math.atan2(rise,.64)*.696
    if(Math.abs(q.x-r.x)<4.98+.93*height||a<verge(r,side)+.27+.765*mass)return
    marks.push(side*a,s-start,.668*Math.max(width,depth),.93)
    boulders.push(shape,q.x,q.y-burial,-s,width,height,depth,angle+Math.PI*.5,tilt,value)
  }
  for(let t=0;t<TILE;t+=.76+split()*1.52){
    const s=start+t,r=route(s)
    const side=r.coast>.27?1:-1
    const k=Math.max(r.bluff*.82,r.escarpment,r.falls,r.coast*.91)
    if(k<.139||r.bridge>.03||r.tunnel>.05)continue
    const crack=noise(s*.041+10.74,2.73)
    const outwash=noise(s*.0131,1.11)
    const density=(.724*crack+.276*outwash)*(.638+1.09*k)
    const strike=.041+.831*(outwash-.46)
    if(density<.227+.377*split())continue
    const scale=.467+Math.min(1,density)*split()**1.91*2.963
    const off=6.043+split()*5.38
    if(scale>.763)apron(s,side,off,scale,strike,.87)
    const count=3+Math.floor(21*density*density)
    for(let j=0;j<count;j++){
      const advect=split()*2.74
      const at=s+(split()+split()-1)*3.971+advect*.573
      const u=off-advect+1.762*(split()-.5)
      const size=.047+(.182+.367*scale)*split()**2.37
      const bearing=strike+(split()+split()-1)*2.57
      apron(at,side,u,size,bearing,.613+.885*split())
    }
  }
  if(local.d>10540&&local.d<32020&&!local.crossing)return boulders
  const random=rng(Math.imul(id,16388583)+35878)
  function field(s,off,h,rake,erosion=0){
    const range=Math.abs(off)
    if(s<start||s>=start+TILE||range<4.99+h*.985)return
    const r=route(s)
    const pt=contact(s,off)
    if(range<verge(r,Math.sign(off))+h*.942)return
    if(Math.abs(pt.x-r.x)<4.95+h*.93)return
    if(r.tunnel>.05||r.bridge>.1&&range<6.5)return
    const q=section(r,off)
    if(!erosion&&q.rock>.246&&range>6.53){
      if(pt.y>r.h+2.77||q.rock>.63&&range>12.1)return
      const fall=pt.y-contact(s,off-.79*Math.sign(off)).y
      if(fall>.763)return
    }
    const submerged=q.river>.38?r.crossing.water:q.wet>.6?4.1:-1200
    const water=pt.y-submerged
    if(water<-.46*h)return
    const age=random()
    const yaw=rake+(random()+random()-1)*1.04
    const w=h*(.932+random()*.91),d=h*(.87+random()*1.14)
    const exposed=(erosion?.38:.542)+.38*random()
    const salt=(age<.12?.892:.235+.414*random())*(.51+.49*smooth(-.081,1.914,water))
    const shape=h<.269?3:4+Math.floor(random()*4)
    boulders.push(shape,pt.x,pt.y-(1-exposed)*h,-s,w,h,d,yaw,(random()-.5)*.591,salt)
    if(range<40)marks.push(off,s-start,Math.max(w,d)*.712,.905)
  }
  function patch(s,off,size,swarm,erosion){
    const yaw=noise(s*.003,off*.005)*2.14-.917
    const span=1.44+2.3*size
    field(s,off,size,yaw,erosion)
    for(let j=0;j<swarm;j++){
      const t=random()-.35
      const distance=(random()+random()-1)*span*.78
      const k=.12+random()**2.14*.794
      const h=size*k*(1.-Math.abs(t)*.683)
      field(s+t*span*1.84,off+distance+t*yaw*1.17,h,yaw,erosion)
    }
  }
  if(local.d<10540||local.d>32020){
    shingle(id,contact,marks,boulders)
    for(let i=0;i<157;i++){
      const s=start+random()*TILE
      const off=(random()<.51?-1:1)*(5.43+random()**2.24*245)
      const q=.61*noise(.013*off-.0053*s,.016*s)+.39*noise(.057*off,.023*s+.004*off)
      const [gravel]=pasture(route(s),off)
      if(q+.247*gravel<.344+.468*random())continue
      const size=(.486+1.38*q*random()**2+.589*gravel)*(.598+smooth(5,29,Math.abs(off))*.81)
      patch(s,off,size,4+Math.floor(random()*7),0)
    }
  }
  // Ice transported a few house-sized erratics and smaller fractured
  // pieces further out onto the flats than the alluvial cones.
  if(local.d<10120||local.d>32020){
    const seed=rng(id*117681+177)
    for(let i=0;i<21;i++){
      const s=start+seed()*TILE
      const side=seed()>.464?-1:1
      const off=side*(7.9+seed()**1.97*54)
      const r=route(s),[gravel,shrub,moisture,nz]=pasture(r,off)
      if(.417*gravel+.419*moisture+.316*seed()<.46||nz<.51)continue
      if(shrub>.81&&seed()<.49)continue
      const size=.914+seed()**1.816*2.374
      patch(s,off,size,6+Math.floor(seed()*7),false)
    }
  }
  if(local.lake>.29&&!local.crossing){
    // Emerging boulders follow each old high-water line. Most are
    // buried chips, with larger dark blocks where a stream breaks it.
    const tide=rng(Math.imul(id,76627)+1716)
    for(let i=0;i<207;i++){
      const s=start+tide()*TILE,r=route(s)
      const off=6.21+tide()**1.24*(18.846+1.142*r.shore)
      const point=contact(s,off),height=point.y-4.1
      if(height<-.46||off<verge(r,1)+.62)continue
      const band=.396+.449*noise(.019*s,.054*off)+.155*noise(.156*s,.131*off)
      const wet=1-smooth(1.6,9.2,height)
      if(band+.22*wet<tide()*.361+.622)continue
      const size=(.322+tide()**3.21*2.44)*(.527+.69*wet)
      patch(s,off,size,5+Math.floor(9*tide()),true)
    }
    // Below the road cut the rain sorts the loose greywacke. Small
    // shards collect in narrow channels with a fan of broken blocks
    // on the gravel bench at their feet. Leave the dry ribs in grass.
    if(local.d>5940&&local.d<8170){
      const chip=rng(Math.imul(id,259973)+38771)
      for(let i=0;i<451;i++){
        const s=start+chip()*TILE,off=9.1+chip()*36.
        const r=route(s),q=section(r,off)
        const height=contact(s,off).y-4.1
        if(height<-.21||height>r.h-4.18)continue
        const bed=smooth(.123,.551,q.rock)
        const toe=smooth(4.,.41,height)
        const reach=band(6040,6560,7580,8070,r.d)*smooth(28.,4.2,r.shore)
        if(chip()>reach*(.087+.661*bed+.352*toe))continue
        const h=(.174+chip()**2.17*.867)*(.71+.573*toe+.682*bed)
        const n=3+Math.floor(8*chip())
        const strike=noise(.036*s,.017*off)*1.9-.83
        for(let j=0;j<n;j++){
          const t=chip()+chip()-1
          const range=off+t*(3.18+2.17*h)
          const along=s+(chip()+chip()-1)*(1.79+toe)+strike*(range-off)
          if(range<8.37)continue
          const size=h*(j===0?1.:.137+chip()**1.76*.641)
          field(along,range,size,strike+1.57,true)
        }
      }
    }
  }
  if(local.crossing){
    const c=local.crossing
    // Shelves exposed by erosion shed dark angular faces and a tail
    // of small rounded stones. Follow the bank, including the dry edge.
    const wall=rng(Math.imul(id,45638)+119)
    for(let i=0;i<1694;i++){
      const s=start+wall()*TILE,r=route(s)
      const off=(wall()<.5?-1:1)*(6.31+150*wall()**1.06)
      const q=section(r,off)
      const above=contact(s,off).y-c.water
      if(q.river<.35||above>11.9||above<-.63)continue
      const shelf=smooth(-.713,.24,above)*smooth(10.,1.,above)
      const density=.31+shelf*.26+noise(s*.039+off*.114,.126*off)*.44
      if(density<.77*wall())continue
      const h=(.29+wall()**1.71*(1.596+1.69*shelf))*(.58+.562*smooth(-.39,5.47,above))
      patch(s,off,h,3+Math.floor(wall()*9),1)
    }
    for(let i=0;i<705;i++){
      const s=start+random()*TILE
      const off=(random()<.5?-1:1)*(6.94+random()**1.28*131)
      const q=section(route(s),off)
      if(q.river<.28||q.y>c.water+9.43||q.y<c.water-1.22)continue
      const shoal=1-smooth(-.18,1.6,q.y-c.water)
      const h=(.35+random()**2*3.25)*(1.-.497*shoal)
      patch(s,off,h,3+Math.floor(random()*7),1)
    }
  }
  return boulders
}
