import {LENGTH,LANE,hash,clamp,smooth,band,mix,frame} from '../route.js'

// Each of the sites is on an unobstructed forward shot. The two bends
// have shallow verges and no guard rail. Choose once per 32.4 km lap,
// never by a probability per animation frame.
export function sites(lap){
  const base=lap*LENGTH
  return {
    crossing:base+(hash(421*lap)<.5?2214:5994),
    meeting:base+[8900,24825,31150][Math.floor(hash(997*lap)*3)]
  }
}
const {max,min,sqrt,abs}=Math
export const touchdown=20
export const arrival=1.55
export const departure=1.81
export const pullCycle=6.93
export const pulls=[1.32,2.61]
const clear=-4.52
const walkingSpeed=1.09

function flockAt(station,speed,distance){
  const sheep=[
    [5.24,.19,1,.37],[6.53,-.77,.85,0],[7.37,1.22,.95,.19]
  ].map(([x,along,size,phase])=>({start:x,x,s:station+along,size,phase,travel:0,look:0,rest:1}))
  // Choose a single stopping curve on approach. Recomputing from the
  // diminishing speed every step can make the stop drift down the road.
  const decel=max(2,.56*speed*speed/(distance-10))
  return {station,decel,sheep,walking:false,yielding:true,elapsed:0}
}
function moveFlock(group,v,dt){
  const d=group.station-v.s
  const left=max(0,d-10)
  if(d<23||d<64&&2*left<6.55*v.speed)group.walking=true
  if(group.walking){
    group.elapsed+=dt
    for(const ewe of group.sheep){
      const t=group.elapsed
      const reaction=t-(ewe.heard??Infinity)
      const hold=band(0,.26,2.5,2.82,reaction)
      ewe.look=band(.05,.48,2.48,2.95,reaction)
      // The planted feet and the walk cycle advance by the same distance.
      // All three eventually settle and graze on the opposite bank.
      const stride=smooth(0,.52,t)*(1-hold)*smooth(-9.7,-7.1,ewe.x)
      ewe.rest=1-stride
      ewe.travel+=dt*walkingSpeed*stride
      ewe.x=ewe.start-ewe.travel
    }
    if(group.sheep.every(e=>e.x<clear))group.yielding=false
  }
  if(!group.yielding)return Infinity
  const a=group.decel
  return clamp(2.5*(sqrt(2*a*left)-.5*a-v.speed),-5.5,2.18)
}

function traveller(v,site){
  const s=site+81
  return {s,gap:s-v.s,offset:-LANE,age:0,seen:0,speed:13,reply:null,beam:0,wave:0}
}
function pass(other,v,dt){
  other.age+=dt
  other.s-=dt*other.speed*Math.cos(frame(other.s).yaw)
  other.gap=other.s-v.s
  const clearance=smooth(78,16,other.gap)*smooth(-34,-7,other.gap)
  other.offset=-mix(LANE,2.34,clearance*smooth(-1.46,-.65,-v.offset))
  if(other.reply!==null){
    const t=other.age-other.reply
    // Flash straight away, then raise the hand when close. Even a
    // driver who slows to a stop after signalling can see the wave.
    other.wave=smooth(.14,.66,t/other.reaction)*band(-22,-6,36,69,other.gap)
    other.beam=max(band(.14,.215,.487,.61,t/other.reaction),
      smooth(.99,1.24,t)*band(23,27,34,40,other.gap))
  }
}

// These events live on the vehicle's fixed clock. The cover, photographic
// renderer and intro have no Visits on their simulation state. ready()
// lets a slow or missing optional mesh skip a sighting without ever
// stopping the player in front of an empty road.
export class Visits {
  constructor(station,enabled=true,ready=()=>true){
    this.enabled=enabled
    this.ready=ready
    this.reset(station)
  }
  reset(s){
    this.lap=Math.floor(s/LENGTH)
    this.sites=sites(this.lap)
    this.kea=this.flock=this.other=null
    this.parked=this.beam=this.look=0
    this.flashed=this.honked=this.missed=-Infinity
    this.left=-2.4
  }
  toggle(s){
    this.enabled=!this.enabled
    this.reset(s)
  }
  honk(v){
    if(v.time-this.honked<.57)return false
    this.honked=v.time
    const group=this.flock
    if(group?.yielding&&group.walking&&!group.watched){
      let closest=Infinity
      for(const ewe of group.sheep){
        if(ewe.x<clear)continue
        const d=abs(ewe.x-v.offset)
        if(d<closest){group.watched=ewe;closest=d}
      }
      if(group.watched)group.watched.heard=group.elapsed
    }
    return true
  }
  flash(v){
    if(v.time-this.flashed<.88)return false
    this.flashed=v.time
    const car=this.other
    if(car&&car.gap>3&&car.reply===null){
      car.reply=car.age
      car.reaction=clamp(car.gap/(v.speed+car.speed),.24,1)
    }
    return true
  }
  observe(dt,forward){
    if(this.other&&forward&&this.other.gap>9)this.other.seen+=min(dt,.1)
  }
  advance(v,r,throttle,dt){
    if(v.s>=(this.lap+1)*LENGTH)this.reset(v.s)
    this.beam=band(0,.048,.334,.445,v.time-this.flashed)
    if(!this.enabled)return Infinity
    const still=v.open&&v.speed<.027&&throttle<=.002&&!r.tunnel
    if(still&&!this.kea){
      this.parked+=dt
      if(this.parked>12&&this.ready('kea')&&this.parked>=touchdown-arrival){
        this.kea={age:0,leaving:null}
      }
    }else if(!still)this.parked=0
    const bird=this.kea
    if(bird){
      bird.age+=dt
      if(!still&&bird.leaving===null)bird.leaving=bird.age
      const flight=bird.leaving===null?0:bird.age-bird.leaving
      // Follow the initial push off the rail, then let the kea fly
      // forward and left across the windscreen. The lens follows the
      // same point as the feet, without reacting to each wingbeat.
      if(flight>0){
        const offset=bird.offset??={x:0,y:0,z:0}
        offset.x=-3.41*flight**1.74
        offset.y=1.71*flight*smooth(0,.26,flight)
        offset.z=-1.5*flight*flight
      }
      // Visible or off camera, the buckle and its sound follow the
      // same two bites. Drawing a paused frame must never issue a cue.
      const approach=bird.leaving??bird.age
      const t=approach-arrival
      if(t>=pulls[0]){
        const cycle=Math.floor(t/pullCycle),k=t-cycle*pullCycle
        bird.tug=cycle*2+Number(k>=pulls[1])-Number(k<pulls[0])
      }
      this.look=smooth(0,2.16,approach)*smooth(1.25,0,flight)
      if(flight>departure)this.kea=null
    }
    const d=this.sites.crossing-v.s
    if(d<335&&d>=81&&this.ready('flock')&&d<=125){
      // A route jump can land partway through the approach. Only start
      // with at least 18 m of margin at 4.5 m/s².
      if(d>18+v.speed*v.speed/9)this.flock=flockAt(this.sites.crossing,v.speed,d)
      this.sites.crossing=-Infinity
    }
    if(this.flock){
      if(this.flock.station<v.s-50)this.flock=null
      else return moveFlock(this.flock,v,dt)
    }
    const gap=this.sites.meeting-v.s
    if(gap<420&&gap>=67&&this.ready('other')&&gap<=99){
      if(v.offset>.69&&v.speed>4)this.other=traveller(v,this.sites.meeting)
      this.sites.meeting=-Infinity
    }
    if(this.other){
      const car=this.other
      pass(car,v,dt)
      // Offsets run along world X. On the steepest traverses a metre
      // of offset leaves only 80 cm between the two wing mirrors.
      const inside=2.34-2.29/Math.cos(r.yaw)
      this.left=mix(-2.4,-inside,band(-33,-7,18,153,car.gap))
      if(car.gap<0&&!car.passed){
        car.passed=true
        if(car.reply===null&&car.seen>1.25)this.missed=v.time
      }
      if(car.gap< -115)this.other=null
    }
    return Infinity
  }
}
