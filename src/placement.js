import {pinePose} from './pine-pose.js'
import {fans} from './coastal-flora.js'
import {canyonStone} from './forest.js'
import {streamRocks} from './current.js'
import {barrier} from './barrier.js'
import {footing} from './footing.js'
import {valleyFloor} from './terraces.js'
import {ledges} from './ledges.js'
import {plungeRocks} from './spill.js'
// The worker emits 80-byte rows matching Instance in instances.js.
// Coordinates stay tile-local for the whole lifetime of a placement.
import {route,section,noise,rng,TILE,verge} from './route.js'

export function placements(buf){
  const table=new Map()
  const seat=footing(buf.ground,buf.id)
  function place(key,x,y,z,w,h,d,yaw=0,tilt=0,k=1,shadow=true){
    const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.sin(tilt),b=Math.cos(tilt)
    // Protect the surfaced width on curves. Project the rotated rock on
    // the tangent's normal, allowing for the change of tangent across its
    // length. Retain the burial fraction and aspect of any trimmed rock.
    let wash=0,granite=0
    if(key.startsWith('stone')&&h>.06){
      if(w<=0||d<=0)return
      const station=buf.base-z,r=route(station),offset=Math.abs(x-r.x)
      granite=r.wood
      // Iron-stained dry schist takes a warmer light than the fractured
      // bedrock above the scree. Both levels keep the same mineral tint.
      if(h<5){
        wash=valleyFloor(r.d)*Math.min(1,(5.-h)*.52)
        // Fresh pale fractures on loose shards. The larger weathered
        // blocks keep a dark iron stain.
        if(wash>0&&h<.53){
          const split=wash*Math.min(1,(.53-h)*3.6)*Math.max(0,Math.min(1,(k-.454)*2.67))
          k*=1.+.391*split
          wash*=1.-.247*split
        }
        // Charcoal greywacke in the dry beds. Pale broken faces
        // survive on the chips, the larger tops weather to iron grey.
        k*=1.-wash*(.382+.211*Math.min(1.,h*1.83))
        if(wash>0&&(key==='stone15'||key==='stone16'||key==='stone17')){
          // Freshly split blocks have much less oxidised iron on view.
          k*=1.+.63*wash
          wash*=.093
        }
      }
      if(offset<4.35+1.17*(w+d+Math.abs(h*a))&&y+h+Math.abs(d*a)>r.h-1.52){
        if(offset<4.21)return
        const dx=route(station+.5).x-route(station-.5).x
        const axis=s+dx*c
        const radius=.514*(Math.abs(w*(c-dx*s))+Math.abs(d*b*axis))+Math.abs(h*a*axis)
        const extent=.51*(Math.abs(w*s)+Math.abs(d*b*c))+Math.abs(h*a*c)
        const scale=(offset-4.19)/(radius+.011*extent*extent)
        if(scale<.19)return
        if(scale<1){y+=.46*h*(1-scale);w*=scale;d*=scale;h*=scale}
      }
    }
    let rows=table.get(key)
    if(!rows){rows=[];table.set(key,rows)}
    rows.push(w*c,0,-w*s,0,h*a*s,h*b,h*a*c,0,d*s*b,-a*d,d*b*c,0,x,y,z,1,
      k*(1.+.061*wash+.204*granite),k*(1.-.092*wash+.034*granite),k*(1.-.341*wash-.321*granite),+shadow)
  }
  for(let i=0;i<buf.scrub.length;i+=6){
    const [x,y,z,h,w,angle]=buf.scrub.subarray(i,i+6)
    place('scrub',x,y,z,h*w,h,h*(.71+.53*w),angle)
  }
  for(let i=0;i<buf.pine.length;i+=6){
    const [x,y,z,s,k,j]=buf.pine.slice(i,i+6)
    const type=Math.floor(j*4)
    place('pine'+type,x,y,z,...pinePose(x,y,buf.base-z,s,k,type))
  }
  fans(buf,seat,place)
  for(let i=0;i<buf.fallen.length;i+=8)place('windfall',...buf.fallen.slice(i,i+8))
  for(let i=0;i<buf.blocks.length;i+=10)place('stone'+buf.blocks[i],...buf.blocks.slice(i+1,i+10))
  const post='post',black='black',red='red',wood='wood',wire='wire',zinc='zinc',rock='rock',fastener='fastener'
  const round='round',steel='steel',stud='stud'
  function beam(material,x,y,z,w,h,d,yaw=0,tilt=0,shape='box'){
    place(material+'/'+shape,x,y,z+buf.base,w,h,d,yaw,tilt,1,material!==wire&&material!==fastener)
  }
  for(let i=0;i<buf.posts.length;i+=2){
    const s=buf.posts[i],side=buf.posts[i+1],r=route(s),offset=side*Math.max(4.18,verge(r,side)-.147),x=r.x+offset
    const h=Math.min(r.h+.25,section(r,offset).y)
    const yaw=-.17*side-Math.atan(route(s+.5).x-route(s-.5).x)
    beam(post,x,h+.356,-s,.127,1.217,.046,yaw,0,round)
    beam(black,x,h+.835,-s,.129,.167,.048,yaw)
    for(let f of [-1,1]){
      const refl=f===-side?red:post
      beam(refl,x+Math.sin(yaw)*.026*f,h+.837,-s+Math.cos(yaw)*.026*f,.084,.061,.007,yaw)
    }
  }
  function terminal(end,side,dir){
    // Each rail is bolted to its final post, then swept outward and
    // buried in the verge. Angle each pressing about its own tangent.
    let a=route(end),x=a.x+side*3.779,y=a.h+.603
    for(let n=1;n<=4;n++){
      const k=n/4,b=route(end+dir*4.25*k),off=side*(3.779+.86*k*k)
      const u=b.x+off,v=b.h+.603-.922*k*k
      const dx=(u-x)*dir,dy=(v-y)*dir,step=4.25/4
      const yaw=-Math.atan(dx/step),rise=Math.atan2(dy,Math.hypot(dx,step))
      const len=Math.hypot(dx,dy,step)
      beam(zinc,(x+u)/2,(y+v)/2,-(a.s+b.s)/2,side*.177,.327,len+.063,yaw,rise,steel)
      if(n===2){
        const bed=section(b,off+side*.141).y
        beam(wood,u+side*.151,(v+bed)*.5-.129,-b.s,.14,v-bed+.414,.14,yaw)
        beam(fastener,u-.057*side,v,-b.s,.028,.032,.033,yaw,0,stud)
      }
      a=b;x=u;y=v
    }
  }
  for(let i=0;i<buf.rails.length;i+=3){
    const [s,side,bridge]=buf.rails.slice(i,i+3),p=route(s),q=route(s+4)
    const yaw=-Math.atan((q.x-p.x)/4),rise=q.h-p.h
    const along=Math.hypot(q.x-p.x,4),slope=Math.atan2(rise,along)
    const len=Math.hypot(along,rise)+.031
    const h=(p.h+q.h)*.5,z=-s-2
    const x0=p.x+side*(bridge?3.875:3.96),x=x0+(q.x-p.x)*.5
    if(bridge){
      // Creosoted hardwood with a shallow galvanized cap, scarf joints
      // and diagonal braces on driven blocks. The bearing is below grade.
      const span=p.h-p.crossing.water
      beam(wood,x0,p.h+.426,-s,.192,1.5,.202,yaw)
      beam(zinc,x0,p.h+1.18,-s,.206,.036,.219,yaw)
      for(const y of [.415,1.043])beam(wood,x-.064*side,h+y,z,.136,.161,len,yaw,slope)
      const rise0=s%8===0?.57:-.57
      beam(wood,x+.033*side,h+.729,z,.105,.11,Math.hypot(along,rise+rise0),yaw,Math.atan2(rise+rise0,along))
      beam(zinc,x-.064*side,h+1.135,z,.156,.023,len,yaw,slope)
      beam(rock,x-.14*side,h-.131,z,.619,.616,len+.093,yaw,slope)
      beam(wood,x-.22*side,h-.865,z,.53,.912,len+.061,yaw,slope)
      if(side<0){
        const cx=(p.x+q.x)*.5
        beam(rock,cx,h-.341,z,7.95*Math.cos(yaw),.644,len+.093,yaw,slope)
        beam(wood,p.x,p.h-.832,-s,8.49,.428,.41)
        if((p.d-p.crossing.from)%24===8){
          for(let k of [-1,1]){
            const bx=p.x+k*2.43
            beam(rock,bx,p.h-span*.5-1.39,-s,1.486,span+.35,1.69,yaw,0,round)
            const m=Math.ceil(span*.86)
            for(let j=0;j<m;j++){
              const yy=p.h-1.57-j*(span/m)
              beam(rock,bx,yy,-s,1.56,.146,1.79,yaw,0,round)
            }
          }
          beam(rock,p.x,p.h-1.49,-s,8.49,.73,2.07)
        }
      }
    }else{
      if(!barrier(route(s-4),side))terminal(s,side,-1)
      if(!barrier(q,side)){
        beam(wood,q.x+side*3.93,q.h+.261,-s-4,.21,1.099,.21,yaw)
        terminal(s+4,side,1)
      }
      const y=section(p,side*3.96).y
      beam(wood,x0,y+.256,-s,.173,1.065,.17,yaw)
      beam(wood,x0-side*.107,p.h+.586,-s,.098,.324,.123,yaw)
      // Nonuniform sign flips keep the corrugation on the carriageway side.
      beam(zinc,x-.181*side,h+.603,z,.174*side,.327,len+.052,yaw,slope,steel)
      for(const dh of [-.057,.057])beam(fastener,x0-.213*side,p.h+.602+dh,-s,.023,.021,.021,0,0,stud)
      beam(zinc,x0-.171*side,p.h+.603,-s,.192*side,.328,.158,yaw,0,steel)
    }
    if(s%16===0){
      const y=p.h+(bridge?1.04:.79)
      beam(post,x0-side*.141,y,-s,.069,.134,.042,yaw)
      beam(side<0?red:post,x0-side*.141,y,-s+.024,.062,.074,.016,yaw)
    }
  }
  for(let j=0;j<buf.fences.length;j+=2){
    const [s,side]=buf.fences.slice(j,j+2),r=route(s),q=route(s+4)
    const x=r.x+side*9.8,h=section(r,side*9.8).y,y=section(q,side*9.8).y
    beam(wood,x,h+.401,-s,.098,1.356,.118,.23+.247*noise(s,side))
    for(let k of [.289,.637,.978]){
      beam(wire,x+(q.x-r.x)/2,(h+y)/2+k,-s-2,.009,.009,Math.hypot(4,q.x-r.x,y-h),-Math.atan((q.x-r.x)/4),Math.atan((y-h)/4))
    }
  }

  function distribute(index,points){
    const cast=index!==1&&index!==3
    for(const [x,y,z,w,h,d,t,k] of points){
      place('stone'+index,x,y,z+buf.base,w,h,d,t,0,k,cast)
    }
  }
  for(let i=0;i<buf.debris.length;i+=10){
    const [shape,x,y,z,w,h,d,yaw,tilt,k]=buf.debris.slice(i,i+10)
    place('stone'+shape,x,y,z+buf.base,w,h,d,yaw,tilt,k,shape!==3)
  }
  const rand=rng(Math.imul(buf.id+23,0x7ae19825))
  const talus=[],rocks=[]
  for(let i=0;i<buf.boulders.length;i+=6){
    const [x,y,z,s,k,o]=buf.boulders.slice(i,i+6)
    const r=route(-z),off=x-r.x
    if(Math.abs(off)>7 && r.snow>0 && s<.74)continue
    if(Math.abs(off)>7.25&&section(r,off).rock>.38)continue
    const f=s<.18?1.15:1.83
    if(s<.58){
      rocks.push([x,y-s*.26,z,s*1.51,s*.73,s*2.05,6*k,.76+o*.94])
    }else if(o>.56)talus.push([x,y-s*.42,z,s*f*1.7,s*f*.47,s*1.9,6*k,.62+rand()*.68])
  }
  const boulders=[],faults=[[],[],[],[]]
  // Glacial cobbles break the water line at shoals and at the piers.
  const river=route((buf.id+.5)*TILE)
  if(river.crossing||route(buf.id*TILE).crossing||route((buf.id+1)*TILE).crossing){
    for(let j=0;j<2688;j++){
      const s=buf.id*TILE+rand()*TILE,r=route(s),c=r.crossing
      if(!c)continue
      const off=(rand()-.5)*198
      const point=section(r,off)
      if(point.river<.6)continue
      const land=point.y
      if(land>c.water+2.7||land<c.water-1.22)continue
      const k=rand()
      const q=.07+1.15*k**3
      if(land+q*.7<c.water-.07)continue
      const piece=[r.x+off,land-q*.33,-s,q*1.474,q,q*1.27,rand()*6.27,.53+rand()*.53]
      if(q>.62)boulders.push(piece)
      else rocks.push(piece)
    }
  }
  if(river.crossing) {
    const shoals=[],bars=rng(Math.imul(buf.id+28,2398753))
    for(let i=0;i<1345;i++){
      const s=buf.id*TILE+bars()*TILE,r=route(s),c=r.crossing
      if(!c)continue
      const off=(bars()<.5?1:-1)*(5.81+143*bars()**1.73)
      const q=section(r,off)
      if(q.river<.271||q.y-c.water>2.7||q.y<c.water-.438)continue
      const spread=3+Math.floor(13*bars())
      for(let j=0;j<spread;j++){
        const o=off+(bars()-.5)*8.6,t=s+(bars()-.5)*6.3
        if(Math.abs(o)<5.6)continue
        const pt=route(t),site=section(pt,o),b=site.y-c.water
        const h=.125+bars()**2*.613
        if(b>3.2||b<-.47*h)continue
        const scale=h*(.919+.688*bars())
        shoals.push([pt.x+o,site.y-h*.19,-t,h*1.21,scale*.745,h*1.48,bars()*6.283,(.107+bars()*.49)*(.61+.38*Math.min(1,b))])
      }
    }
    distribute(3,shoals)
    boulders.push(...streamRocks(buf.id))
  }
  if(river.lake>.49&&!river.crossing){
    // Locate the strandline on the actual mesh. Moraine fans can put it
    // anywhere between a few metres and two hundred metres off the road.
    const bank=footing(buf.ground,buf.id),tide=rng(Math.imul(buf.id,97761)+89)
    for(let i=0;i<TILE;i+=1.72+tide()*4.43){
      const s=buf.id*TILE+i,r=route(s)
      if(r.lake<.61||tide()>.81)continue
      let a=5.7,b=69.+r.shore*1.64
      for(let j=0;j<8;j++){
        const d=.5*(a+b)
        if(bank(s,d).y>4.1)a=d
        else b=d
      }
      const scale=.26+tide()**2.9*2.54
      const count=2+Math.floor(6*tide())
      for(let k=0;k<count;k++){
        const u=i+(tide()-.5)*5.1
        if(u<0||u>=TILE)continue
        const off=a+4.17*tide()-2.57
        const q=bank(buf.id*TILE+u,off)
        const h=scale*(.28+tide()**1.46)
        if(q.y>6.21||q.y+h*.61<4.1)continue
        boulders.push([q.x,q.y-h*.36,-buf.id*TILE-u,h*1.54,h,h*(1.21+tide()),tide()*6.28,.46+.41*tide()])
      }
    }
  }
  for(let i=0;i<TILE;i+=3){
    const s=buf.id*TILE+i,r=route(s)
    if(r.coast<.92||r.bridge>.09||r.notch>.38)continue
    const line=-(10.2+11*rand())
    if(rand()<.16)continue
    const h=.42+rand()**1.13*2.93
    const q=seat(s,line)
    boulders.push([q.x,q.y-h*.66,-s,h*1.47,h,h*(.74+rand()),rand()*6.28,.53+.45*rand()])
  }
  // Exposed tors and fragments of the original moraine. The wind hollows
  // a thin strip around each group, leaving the troughs almost unbroken.
  if(river.opening>.02){
    const contact=footing(buf.ground,buf.id)
    const frost=rng(Math.imul(buf.id+8,477138))
    for(let i=0;i<85;i++){
      const side=frost()>.372?-1:1
      const base=10+frost()**1.37*242
      const road=frost()*TILE
      const patch=noise((buf.id*TILE+road)*.014,side*base*.0167)
      const density=.68*patch+.32*noise((buf.id*TILE+road)*.055,base*.04)
      if(density<.456+frost()*.146)continue
      const weather=.3+2.83*frost()**1.78
      const crest=Math.min(base*.08,weather*(.59+base*.0094))
      const count=6+Math.floor(14*frost())
      for(let j=0;j<count;j++){
        const u=road+(frost()+frost()-1)*31
        const off=base+(frost()+frost()-1)*21
        if(u<0||u>=TILE||off<7.2)continue
        const s=buf.id*TILE+u,r=route(s)
        if(r.opening<.17||r.lamps>.11)continue
        const q=contact(s,side*off)
        const h=(.59+crest*(.21+1.05*frost()**1.29))*(.47+.53*r.opening)
        const w=h*(1.381+1.62*frost())
        faults[Math.floor(frost()*4)].push([q.x,q.y-h*(.457+.31*frost()),-s,w,h,h*1.83,
          side*.27+frost()*.71,.568+.285*frost()])
      }
    }
  }
  ledges(buf,seat,place)
  plungeRocks(buf,seat,place)
  // Apron stones at the base of a tunnel cutting. The masonry wings
  // meet the hillside inside these two uneven buttresses.
  const bench=rng(Math.imul(buf.id+17,43091))
  for(let i=0;i<TILE;i+=1.68){
    const s=buf.id*TILE+i,r=route(s)
    if(r.notch<.41||r.tunnel>.1)continue
    for(const side of [-1,1]){
      const off=side*(8.79+bench()*6.78)
      const base=seat(s,off)
      const h=1.37+bench()**.74*6.74
      const w=Math.min(1.41*h,1.43*(Math.abs(base.x-r.x)-5.45))
      faults[Math.floor(4*bench())].push([base.x,base.y-h*.389,-s,w,h,w*1.054,bench()*.41-.2,.67+.31*bench()])
    }
  }
  canyonStone(buf.id,seat,(key,x,y,z,...args)=>place(key,x,y,z+buf.base,...args))
  const split=rng(Math.imul(buf.id+397,7448587))
  const large=[]
  for(const point of boulders){
    if(point[4]>1.39&&split()<.704){
      faults[Math.floor(split()*4)].push(point)
    }else large.push(point)
  }
  for(let i=0;i<4;i++)distribute(4+i,faults[i])
  distribute(2,large)
  distribute(0,talus)
  distribute(1,rocks)
  return Object.fromEntries(Array.from(table,([k,v])=>[k,new Float32Array(v)]))
}
