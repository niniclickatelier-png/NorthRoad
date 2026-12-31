// Type 902/16. Teeth on the input and pinion shafts, then the 6:29
// final drive. Use the same rolling radius as the visible wheels.
import {rollingRadius} from './stance.js'
import {clamp,mix,relax,smooth,band} from './math.js'

export const inputTeeth=[0,11,18,23,26,29]
const pinion=[0,34,32,28,25,23]
export const ratios=inputTeeth.map((teeth,i)=>teeth?pinion[i]/teeth:0)
const rpmPerMetre=60*29/(6*2*Math.PI*rollingRadius)
export const shaftRPM=(gear,speed)=>speed*ratios[gear]*rpmPerMetre

// One clock for the clutch, lever, audio transients and both camera rigs.
// Phase 1 is at rest with both hands back on the rim. Gear 0 is neutral.
export const gate={release:.19,grip:.30,out:.42,across:.52,in:.63,letGo:.73,coupled:.84}
export const rail=[0,-1,0,0,1,1]
export const warm=4.6
export const idle=900,redline=5800,speedLimit=27.75

export function drivetrain(speed,gear=4){
  return {gear,rpm:Math.max(idle,shaftRPM(gear,speed)),ignition:warm,
    shift:1,shiftId:0,shiftFrom:gear,shiftTo:gear,shiftDuration:1,shiftRPM:0,
    clutch:+!!gear,pedal:0,throwout:0,load:.14,overrun:0,blip:0,
    shake:1,mount:0,tremor:0,kick:0,recoil:0,recoilRate:0,surge:0}
}

export function ignition(v){
  Object.assign(v,drivetrain(0,0),{shake:v.shake,shiftId:v.shiftId+1,
    ignition:0,speed:0,rpm:0,load:0,accel:0})
}

export function select(v,to){
  if(v.shift<1||!Number.isInteger(to)||to<0||to>5)return false
  if(to===v.gear)return true
  // Leave room for acceleration during the reach and for a downhill
  // coast across neutral. A safe ratio now can overspeed at the bite.
  const reserve=to<v.gear?.72+.31*Math.max(0,v.accel):.3
  if(shaftRPM(to,v.speed+reserve)>redline-100)return false
  v.shift=0
  v.shiftId++
  v.shiftFrom=v.gear
  v.shiftTo=to
  v.shiftRPM=v.rpm
  v.shiftDuration=to===1&&v.gear===0?1.12:to<v.gear?1.04:.96
  return true
}

export function nextGear(v,step){
  if(step!==1&&step!==-1)return -1
  if(!v.gear&&step===1){
    // Neutral on a descent can carry the car beyond first gear.
    let to=1
    while(to<5&&shaftRPM(to,v.speed+.3)>redline-100)to++
    return to
  }
  return v.gear+step
}

const upshift=[0,3150,3260,3110,2810,Infinity],downshift=[0,0,1350,1670,1820,2110]
function assisted(v,grade,power){
  const n=v.gear,rpm=shaftRPM(n,v.speed)
  if(v.speed<2&&n!==1)return select(v,1)
  if(!n)return select(v,v.speed>14?4:v.speed>8?3:v.speed>4?2:1)
  const braking=v.brake>.15
  // Shift earlier on a light pedal. Leave a wide dead band after a
  // change, particularly where the road turns downhill over a crest.
  const hill=clamp((grade-.018)/.066)
  const up=upshift[n]+power*795+hill*(n>=3?1260:670)
  const down=downshift[n]+hill*(n===4?1120:870)+(braking?460:0)
  if(!braking&&rpm>up)select(v,n+1)
  else if(n>1&&rpm<down)select(v,n-1)
}

function coldRPM(t){
  // Compression strokes, first firing, fast idle, then choke backing off.
  const crank=smooth(.08,.26,t)*(218+32*Math.sin(42*t))
  const catchRPM=950+1190*band(.71,2.13,2.13,3.96,t)+120*Math.exp(-((t-1)**2)/.03)
  return mix(crank,catchRPM,smooth(.63,.94,t))
}

const pull=[0,4.22,3.43,2.8,2.43,1.99]
export function transmission(v,dt,demand,resistance,grade,clutch){
  const {speed,throttle}=v
  v.ignition=Math.min(warm,v.ignition+dt)
  v.pedal=relax(v.pedal,clamp(clutch),28,dt)
  const running=v.ignition>=warm
  if(running&&v.assistance&&v.shift===1&&v.pedal<.1)assisted(v,grade,throttle)

  const shifting=v.shift<1
  const p=v.shift=Math.min(1,v.shift+dt/v.shiftDuration)
  if(shifting&&p>=gate.out)v.gear=p<gate.in?0:v.shiftTo
  const n=v.gear,shaft=shaftRPM(n,speed)
  const torque=pull[n]*(.7+.3*smooth(700,2950,shaft)-.18*smooth(3900,redline,shaft))
  const sustain=n?clamp(resistance/torque):0
  const driver=mix(throttle,Math.min(sustain,throttle),smooth(speedLimit-1,speedLimit,speed))
  const gas=v.cruise?(n?clamp((demand+resistance)/torque):0):driver
  const cut=band(gate.release,gate.grip,gate.in,gate.coupled,p)
  const was=v.throwout
  v.throwout=Math.max(v.pedal,cut)
  // Feather the friction plate to launch. In the tall ratios the driver
  // must select a lower gear instead of slipping it all the way from rest.
  const takeup=n<=2?mix(.74*smooth(0,.36,gas),1,smooth(650,1350,shaft)):smooth(560,940,shaft)
  v.clutch=n?(1-v.throwout)*takeup:0
  // Wind-up and release of the rubber mounts, including a pedal-only
  // clutch kick. No duplicate jolt on shifting with the pedal held down.
  if(n&&running)v.recoilRate+=(was-v.throwout)*(was<v.throwout?25:52)*
    (.42+.58*smooth(750,3600,shaft))*(.61+.39*gas)
  const limiter=1-smooth(redline-225,redline,shaft)
  const opening=gas*(1-cut)*limiter
  const target=shaftRPM(v.shiftTo,speed)
  const down=v.shiftTo&&(v.shiftTo<v.shiftFrom||!v.shiftFrom&&target>v.shiftRPM+90)
  const match=down?clamp((target-v.shiftRPM+220)/1700):0
  v.blip=match*band(.315,.46,.49,.63,p)
  const drift=10*Math.sin(v.time*4.28)+7*Math.sin(v.time*7.71)
  const launch=idle+drift+gas*725
  const free=v.assistance&&!n?launch:idle+drift+throttle*(redline-idle)
  let rpm=mix(free,Math.max(launch,shaft),n?1-v.pedal:0)
  if(shifting){
    const fall=smooth(.226,.65,p)
    const drop=mix(v.shiftRPM,Math.max(idle,target-65),fall)
    const blip=mix(v.shiftRPM,Math.max(idle,target+match*260),smooth(.336,.55,p))
    rpm=mix(rpm,down?blip:drop,band(.19,.32,.625,.79,p))
  }
  if(!running)rpm=mix(coldRPM(v.ignition),rpm,smooth(3.7,warm,v.ignition))
  v.rpm=relax(v.rpm,clamp(rpm,0,redline),shifting?37:n&&v.pedal<.05?29:7.2,dt)
  const lift=smooth(1170,2350,v.rpm)*(1-smooth(.015,.135,gas))*v.clutch
  v.overrun=relax(v.overrun,lift,lift>v.overrun?10:18,dt)
  const load=Math.max(opening*(.44+.56*v.clutch),.82*v.blip)
  v.load=relax(v.load,running?load:0,load<v.load?20:11,dt)

  // Only engine torque crosses the clutch. The tyres can still brake and
  // the hill can still pull the car while the lever is between gates.
  const drive=running?gas*limiter*torque*v.clutch:0
  const coast=v.cruise?Math.min(0,demand+resistance):
    -lift*(.22+.24*ratios[n])-smooth(redline-100,redline,shaft)*v.clutch
  return drive+coast-resistance-(v.cruise?0:5.7*v.brake)
}

// The body responds to the beating of the rubber mounts, below the film
// Nyquist limit. Sampling the actual firing rate at 24 Hz aliases badly.
export function mounts(v,dt){
  const rev=clamp(v.rpm/redline)
  v.mount=(v.mount+dt*(6.35+3.6*rev)*2*Math.PI)%(2*Math.PI)
  const low=1-smooth(950,1730,v.rpm)
  const catchKick=band(.59,.78,.85,1.32,v.ignition)
  const strength=(.23+.56*low+.56*rev+.39*v.load+1.43*catchKick)*smooth(30,300,v.rpm)
  v.tremor=v.shake*strength*(.68*Math.sin(v.mount)+.32*Math.sin(v.time*31.7))
  v.recoilRate-=(36*36*v.recoil+25*v.recoilRate)*dt
  v.recoil+=v.recoilRate*dt
  v.kick=v.shake*v.recoil
  v.surge=v.kick*.010+v.tremor*.00036
}
