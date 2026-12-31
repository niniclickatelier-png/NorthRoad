import {route,section,rng,TILE,bend,clamp,smooth,crossings,noise} from './route.js'

// Both the obstacle field and the visible outcrops come from this survey.
export function streamRocks(id){
  const boulders=[]
  const tumble=rng(Math.imul(id+231,0x75e089d))
  // Stones grade from small, wet gravel to large angular blocks at the
  // toe of the cut. Cluster around natural shoals, leaving deeper runs.
  for(let i=0;i<3050;i++){
    const s=id*TILE+tumble()*TILE,r=route(s),c=r.crossing
    if(!c)continue
    const sign=tumble()<.5?-1:1
    const off=sign*(6.47+158*tumble()**1.31)
    const q=section(r,off)
    const level=q.y-c.water
    if(q.river<.061||level< -1.53)continue
    const bluff=level>2.61
    if(bluff&&q.rock<.25||!bluff&&tumble()<.22)continue
    const size=(bluff?1.24+6.1*tumble()**1.82:.295+2.25*tumble()**2.01)
    if(level+size*.61<-.38)continue
    boulders.push([r.x+off,q.y-size*(bluff?.58:.426),-s,size*(1.15+tumble()*.91),size,size*(.966+.74*tumble()),tumble()*6.28,.42+.462*tumble()])
  }
  const r=route((id+.5)*TILE)
  if(r.crossing?.gorge)erratics(id,r.crossing,boulders)
  if(r.crossing?.outwash)bars(id,r.crossing,boulders)
  return boulders
}

// Low, oblique trains of broken rock in the glacial outflow. Some crests
// barely emerge. Submerged blocks still throw a wake. Reconstruct the
// same train on both sides of a tile boundary before clipping its members.
function bars(id,c,stones){
  const start=id*TILE,origin=start-route(start).d
  const random=rng(Math.imul(origin+57,142967))
  const centre=origin+(c.from+c.to)*.5
  for(let i=0;i<65;i++){
    const side=random()<.5?-1:1
    const axis=side*(10.6+141*random()**1.49)
    const width=(random()-.5)*63
    const strike=random()*1.089-.544
    const length=5.31+7.88*random()
    const count=3+Math.floor(7*random())
    const level=.281+random()**2*1.654
    for(let j=0;j<count;j++){
      const along=j?(random()+random()-1)*length:0
      const off=axis+along*strike+(random()-.5)*3.71
      const s=centre+bend(off,c.from)+width+along
      const height=level*(j?.216+.892*random()**1.65:1)
      const theta=-strike+1.94*(random()-.5)
      const tone=.437+.389*random()
      if(s<start||s>=start+TILE||Math.abs(off)<8.91)continue
      const r=route(s),q=section(r,off),depth=c.water-q.y
      if(q.river<.62||depth<.54||depth>2.89)continue
      const h=Math.min(depth*1.321+height,1.91*height+.466)
      if(h*.713<depth-.41)continue
      stones.push([r.x+off,q.y-.287*h,-s,h*(1.211+.47*strike),h,h*(1.021+tone*.45),theta,tone])
    }
  }
}

// Angular blocks in the splash zone and larger, partly submerged granite
// erratics that direct the fastest water. Trace the same placements when
// baking the wake field, including groups that straddle a tile boundary.
function erratics(id,c,stones){
  const lap=route(id*TILE)
  const origin=lap.s-lap.d
  const rand=rng(Math.imul(origin+127,62349))
  const center=origin+(c.from+c.to)*.5
  for(let i=0;i<126;i++){
    const axis=(rand()>.76?-1:1)*(23+rand()**1.31*224)
    const shore=(rand()-.52)*84
    const mouth=center+bend(axis,c.from)+shore
    const diameter=2.81+rand()**1.43*5.46
    const count=2+Math.floor(rand()*6.)
    const strike=rand()*6.28
    for(let j=0;j<count;j++){
      const off=-(axis+(rand()-.5)*diameter*3.59)
      const s=mouth+(rand()-.5)*diameter*2.5
      const height=diameter*(j===0?1:.193+.721*rand()**1.76)
      const w=height*(1.01+.472*rand()),d=height*(1.04+.837*rand())
      const yaw=strike+.58*(rand()-.5),hue=.417+.462*rand()
      if(s<lap.s||s>=lap.s+TILE||Math.abs(off)<12)continue
      const r=route(s),q=section(r,off)
      const above=q.y-c.water
      if(q.river<.13||above>4.65||above< -height*.582)continue
      stones.push([r.x+off,q.y-height*.405,-s,w,height,d,yaw,hue])
    }
  }
}

// A ribbon runs across the road, from the upstream side of the bridge
// to the delta or the next reach. Track pressure against the bed and a
// decaying wake from each shoal. Store downstream velocity, transverse
// diversion, aeration and the height of standing waves at hydraulic jumps.
export function riverFlow(start,end,base,steps,rows,sign,mode,id,bed,level){
  const columns=steps.length
  const size=(rows+1)*columns
  const obstacle=new Float32Array(size),wake=new Float32Array(size),height=new Float32Array(size)
  const c=crossings.find(c=>c.water===level)
  const dy=(end-start)/rows
  const direction=sign||mode
  const course=steps.map(x=>x*direction)
  const first=sign!==0||mode>0?0:columns-1,inc=first===0?1:-1
  const a=Math.floor((base+c.from-228)/TILE)
  const b=Math.floor((base+c.to+228)/TILE)
  for(let n=a;n<=b;n++){
    const mid=route((n+.5)*TILE)
    if(mid.crossing!==c)continue
    for(const [x,y,z,w,h,d] of streamRocks(n)){
      const top=y+h-level
      if(top<-.69||y>level+.85)continue
      const block=smooth(-.69,.49,top)
      const ox=x-route(-z).x,along=ox*direction
      const width=.41+w*.62,span=.25+.61*d
      for(let j=0;j<columns;j++){
        const dx=(course[j]-along)/width
        if(Math.abs(dx)>1.57)continue
        const station=-z-base-start-(sign?0:bend(course[j],c.from))
        const lo=Math.max(0,Math.floor((station-span*1.47)/dy))
        const hi=Math.min(rows,Math.ceil((station+span*1.47)/dy))
        for(let row=lo;row<=hi;row++){
          const dz=(row*dy-station)/span
          const hit=block*smooth(2.147,.037,dx*dx+dz*dz)
          const k=row*columns+j
          obstacle[k]=Math.max(obstacle[k],hit)
        }
      }
    }
  }
  const flow=new Float32Array(4*size)
  for(let j=first;j>=0&&j<columns;j+=inc){
    const prev=j===first?j:j-inc
    const dx=Math.abs(course[j]-course[prev])
    const retention=Math.exp(-dx*.127)
    const spread=clamp(dx*.21/dy,0,.36)
    const bendRate=sign?0:(bend(course[j]+.5,c.from)-bend(course[j]-.5,c.from))
    for(let i=0;i<=rows;i++){
      const k=j+i*columns
      const last=prev+i*columns
      const l=i?k-columns:k,r=i<rows?k+columns:k
      const depth=bed[id+k]
      const shallow=1.-smooth(.065,1.36,depth)
      const isWet=smooth(-.32,.32,depth)
      const slope=clamp((bed[id+last]-depth)/(dx+.36),-1.,1.)
      const shoal=shallow*(.33+.44*Math.abs(slope))
      const obstacleEnergy=Math.max(obstacle[k],shoal)
      const spreadWake=spread*(wake[l+prev-j]+wake[r+prev-j])
      const carry=retention*(wake[last]*(1.-2*spread)+spreadWake)
      const jump=clamp(.42*obstacleEnergy+.65*Math.max(0,slope)+.21*obstacle[last])
      const surge=Math.max(carry,obstacleEnergy,.61*jump)*(.61+.39*isWet)
      wake[k]=surge
      const deviation=.701*(obstacle[l]-obstacle[r])+.379*(wake[l+prev-j]-wake[r+prev-j])
      const ripple=.27*noise(course[j]*.216,(base+start+i*dy)*.15)
      const block=clamp(.68*obstacle[k]+.479*shallow)
      const speed=(.864+ripple+.246*jump)*(1.-.81*block)
      height[k]=.709*jump+.228*carry+.312*Math.abs(deviation)
      flow[4*k]=speed
      flow[4*k+1]=clamp(bendRate*speed+deviation,-1.45,1.45)
      // Keep the pressure wave downstream of each erratic. In the
      // deep pools the bubbles mix through a larger water column.
      const dilution=smooth(.52,2.32,depth)*(.5-.25*obstacle[k])
      flow[4*k+2]=surge*(1.-dilution)
      flow[4*k+3]=height[k]
    }
  }
  return flow
}
