// The road is parametrised by station towards -Z, not arc length. The four
// tyres travel further across a traverse. Keep the odometer and gauges in
// metres along the actual driven path, independently of the chapter clock.
import {CRUISE,LANE,clamp,mix,relax,frame,noise} from './route.js'
import {curvature,gripLimit,steeringRatio,wheelbase} from './steering.js'
import {drivetrain,ignition,select,nextGear,transmission,mounts,speedLimit} from './gearbox.js'

export const STEP=1/240, IDLE_RETURN=2.75
export const handsOff=Object.freeze({steering:0,throttle:0,brake:0})
const {abs,sin,cos,max,min}=Math

export function initial(s=0) {
  const road=frame(s)
  const speed=CRUISE/cos(road.yaw)
  return {s,travel:s,time:s/CRUISE,speed,...drivetrain(speed),
    offset:LANE,steer:0,steering:0,wheel:0,brake:0,throttle:0,
    roll:0,bob:0,nod:0,accel:0,cruise:true,assistance:true,handsFree:IDLE_RETURN,
    open:false,color:0,wishes:false,wishTime:0,cockpit:false}
}

function damp(spring,target,freq,decay,dt) {
  spring.v+=(freq*freq*(target-spring.x)-2*freq*decay*spring.v)*dt
  spring.x+=spring.v*dt
  return spring.x
}
const suspension=()=>({x:0,v:0})

export class Drive {
  constructor(s=0) {
    this.state=initial(s)
    this.seek(s)
  }
  seek(s) {
    const {color,open,wishes,wishTime,cockpit,assistance,speed,rpm,shift,shiftTo,shake,shiftId}=this.state
    // A cut can land during the neutral traverse. Complete the requested
    // change so the car won't be stranded between two slots.
    const gear=shift<1?shiftTo:this.state.gear
    Object.assign(this.state,initial(s),{color,open,wishes,wishTime,cockpit,shake,shiftId})
    if(!assistance){
      this.pilot(false)
      Object.assign(this.state,drivetrain(speed,gear),{speed,rpm,shake,shiftId})
    }
    this.heave=suspension()
    this.bank=suspension()
    this.dive=suspension()
    this.lat=0
    this.residual=0
    this.road=frame(s)
    this.state.visits?.reset(s)
    this.rate=0
    this.inputsHeld=false
  }
  get gear(){return this.state.gear}
  ignite(){ignition(this.state)}
  shift(step){return this.select(nextGear(this.state,step))}
  select(gear){
    if(!select(this.state,gear))return false
    this.pilot(false)
    return true
  }
  // Explicit manual mode stays manual. A nudge while cruising temporarily
  // takes the wheel and resumes the original pace after both hands lift.
  pilot(on=!this.state.assistance) {
    this.state.cruise=this.state.assistance=on
    this.state.handsFree=on?IDLE_RETURN:0
  }
  tick(dt,controls=handsOff){
    this.residual+=min(.25,max(0,dt))
    while(this.residual+1e-10>=STEP){
      this.step(controls)
      this.residual-=STEP
    }
    return this.state
  }
  step({steering=0,brake=0,throttle=0,clutch=0}){
    const dt=STEP,v=this.state,road=this.road
    const held=abs(steering)>.002||throttle>.002||brake>.002||clutch>.002
    if(held){
      v.cruise=false
      v.handsFree=0
    }else{
      v.handsFree+=dt
      if(v.assistance&&v.handsFree>=IDLE_RETURN)v.cruise=true
    }
    this.inputsHeld=held
    v.time+=dt
    if(v.wishes&&!v.boarding)v.wishTime+=dt
    // Read the actual pedals first. Yielding must not disengage cruise
    // or hide a throttle blip from a bird sitting on the rack.
    const limit=v.visits?.advance(v,road,throttle,dt)??Infinity
    if(limit<2.18){
      throttle=0
      if(!v.cruise)brake=max(brake,-limit/5.7)
    }
    const width=cos(road.yaw),wheels=clamp(v.speed/5)
    const cruiseSpeed=CRUISE/width
    const steeringLock=2.28
    v.steering=relax(v.steering,clamp(steering,-1,1),10,dt)
    v.throttle=relax(v.throttle,clamp(throttle),8,dt)
    const trust=clamp((v.handsFree-IDLE_RETURN)*1.2)
    const request=v.cruise?min(limit,clamp((cruiseSpeed-v.speed)*1.17,-2.25,2.18)):0
    const braking=max(clamp(brake),clamp(-request*.21-.11))
    v.brake=relax(v.brake,braking,17,dt)
    const drag=(.067+.00064*v.speed*v.speed+road.pitch*5.8)*wheels
    const force=transmission(v,dt,request,drag,road.pitch,clutch)
    v.accel=relax(v.accel,force,v.shift<1?22:v.brake>.1?12:7.5,dt)
    v.speed=clamp(v.speed+v.accel*dt,0,speedLimit)
    if(v.speed===0&&v.accel<0||v.speed===speedLimit&&v.accel>0)v.accel=0

    // Low-speed bicycle response. Blend to a bounded lateral velocity above
    // walking pace. The verge gently pushes back before a tyre leaves the road.
    const lane=LANE+.059*sin(v.s*.0137)+.046*cos(v.s*.0263)
    const rate=v.cruise?clamp((lane-v.offset)*1.14,-1.53,1.53)*mix(.55,1,trust):v.steering*steeringLock
    // At crawling speed it can take several metres of forward travel
    // to straighten up. Reserve the transverse distance of that arc,
    // including the time the steering wheel takes to cross centre.
    const toward=Math.sign(rate)
    const outward=max(0,-v.steer*toward)
    const recovery=((1-cos(outward))/curvature(gripLimit)+
      sin(outward)*(v.speed*.125-wheelbase*.44))/width
    const lead=max(0,recovery,.146*this.lat*toward)
    const left=v.visits?.left??-2.4
    const boundary=toward<0&&left>-2.4?-left-.058:2.342
    const margin=clamp((boundary-v.offset*toward-lead)/.47)
    const verge=clamp((abs(v.offset)-2.29)/.11)*Math.sign(v.offset)
    const need=(rate*margin-verge*.74)*wheels
    // The lane controller asks for a direction of travel. The rack
    // drives the front axle and yaw together, with a little lead for
    // the bend. At rest the driver can turn the wheel in place.
    const target=-Math.atan2(need*width,max(7.6,v.speed))
    const rateWanted=this.rate+(target-v.steer)*(v.cruise?4.6:8.4)
    const shaft=Math.atan2(rateWanted*wheelbase,max(.5,v.speed))*steeringRatio
    const parked=-v.steering*gripLimit*mix(1,margin,clamp(v.speed/.091))
    const angle=mix(parked,clamp(shaft,-gripLimit,gripLimit),clamp(v.speed/.38))
    v.wheel=relax(v.wheel,angle,19,dt)
    // Integrate a rear-axle arc. The body centre is half a wheelbase
    // ahead of it. Recover the road-relative heading from the actual
    // change in the road tangent, not the controller's smoothed estimate.
    const arc=v.speed*dt
    const turn=arc*curvature(v.wheel)
    const heading=road.yaw+v.steer+turn*.5
    const lateral=wheelbase*sin(turn*.5)
    const forward=arc*cos(road.pitch)
    v.travel+=arc
    v.s+=forward*cos(heading)-lateral*sin(heading)
    const then=frame(v.s)
    v.steer+=turn-(then.yaw-road.yaw)
    const previous=this.lat
    const shift=-forward*sin(heading)-lateral*cos(heading)-(then.x-road.x)
    this.lat=shift/dt
    v.offset=clamp(v.offset+shift,left,2.4)
    const yawRate=(then.yaw-road.yaw)/dt
    this.rate=relax(this.rate,yawRate,8,dt)
    this.road=then

    const shoulder=clamp((abs(v.offset)-1.95)*2.5)
    const pressure=(this.lat-previous)/dt
    const bank=clamp((pressure*.33-this.rate*v.speed)*.0067,-.032,.032)
    // Static crossfall is in the wheel plane. Only the spring response
    // acts between that plane and the sprung body.
    v.roll=damp(this.bank,bank,9.1,.79,dt)
    mounts(v,dt)
    const pitch=clamp(v.accel*.004,-.023,.014)
    const undulation=(then.pitch-road.pitch)/dt
    v.nod=damp(this.dive,pitch-undulation*.047,9.8,.64,dt)+v.kick*.005+v.tremor*.00043
    const ripple=noise(v.s*.264,10.14)-.5+.311*(noise(v.s*1.43,25.67)-.5)
    const bump=ripple*(.011+.036*shoulder)-.008*undulation*v.speed
    v.bob=damp(this.heave,bump,13.8,.63,dt)+v.tremor*.00067
  }
}
