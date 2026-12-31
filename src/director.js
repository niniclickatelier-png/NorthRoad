import {lastMatch} from './platform.js'
// Static lenses and travelling shots use the same rig as the film.
import {mod,frame,clamp,mix,smooth,relax,LENGTH,hash} from './route.js'
import {flight,Look,windowSeat} from './camera-rig.js'
export const lenses=['Cinema','Chase','Driver','Bonnet','Touring','Portrait','Drone']
export const opening={back:9.13,height:1.59,side:2.34,aim:.874,tilt:-.024,fov:31}
const chase={back:8.65,height:1.97,side:.7,aim:.371,tilt:.036,fov:36.5}
const driver={cockpit:true}
export const vehicleView=shot=>shot.cockpit?'driver':shot.forward?'bonnet':'exterior'
// The last head movement and the Driver camera use the same eye. In
// portrait, centre the tachometer unless the car has a moving selector.
// Fit the whole gate once, without following individual hand movements.
export function driverView(aspect,{shift}={}){
  const q=smooth(1.43,.42,aspect)
  const gate=shift==null?0:q
  // On a tall phone the lever is close to the eye and the tach is
  // farther left. Back up above the sleeve to fit both in a fixed view.
  const tall=gate*smooth(.65,.42,aspect)
  const edge=gate*smooth(.494,.42,aspect)
  return {cockpit:true,side:-.322+.237*gate-.027*tall,turn:-.017*gate+.041*tall,
    tilt:-.195-.012*gate-.023*tall-.028*edge,back:.253-.026*q+.022*gate+.018*tall+.054*edge,
    height:1.087-.002*q-.029*gate+.034*tall+.027*edge,fov:73.5+5*q+7.5*gate}
}
// The horizon sits just below centre, with both wings at the lower corners.
// Keep this rig shared with the Mount Cook photographic comparison.
export const bonnet={back:-.674,side:-.22,aim:-.22,height:1.153,tilt:.066,fov:54,forward:true}
const touring={back:12.86,height:4.26,side:2.45,aim:.94,tilt:.146,fov:40}
const portrait={back:-7.8,height:1.37,side:2.49,aim:.21,tilt:-.057,fov:27}
const over={back:11.76,height:2.27,side:3.6,aim:.37,tilt:.052,fov:30.5}
const low={back:8.4,height:1.06,side:-1.02,aim:-.27,tilt:-.036,fov:31}
const trail={back:10.94,height:1.76,side:.027,aim:.5,tilt:.001,fov:29.7}
const reverse={back:-9.94,height:1.92,side:3.81,aim:.39,tilt:-.078,fov:27.7}
const fixed=[opening,chase,driver,bonnet,touring,portrait]
// Each cut is at a station along the road. This keeps an entire crossing
// in a single shot even when cruising resumes after a manual interruption.
const cockpit=[driver], hood=[bonnet]
const depart=[opening,{side:1.48,back:10.08,height:1.88,aim:.56,tilt:.012}]
// Leave sky above the central peak all the way to the first cut.
const approach=[opening,{...depart[1],tilt:-.022}]
const follow=[trail,{side:-.96,aim:-.14,height:1.44,back:9.06,tilt:-.019}]
const face=[reverse,{back:-7.19,side:2.81,height:1.21,tilt:-.031}]
// Parallel tracking on the driver's side of the car. Keep the focal
// length fixed and use the width of the vacant lane to move from the
// wing to a view down the length of the bonnet.
const wing=[{back:-4.18,height:1.15,side:4.74,aim:-.312,tilt:-.081,fov:26.2,tracking:true},
  {back:-6.63,height:1.446,side:1.77,aim:-.147,tilt:-.094}]
const sweep=[{back:6.17,height:1.38,side:1.72,aim:-.057,tilt:.096,fov:26.4,tracking:true},
  {back:3.77,height:1.26,side:4.892,aim:-.425,tilt:.11}]
const quarter=[over,{back:9.41,side:2.02,height:1.67,tilt:-.015}]
const descend=[touring,{side:.68,aim:.33,height:2.5,back:10.27,tilt:.078}]
const glide=[low,{side:1.34,aim:.52,back:8.89,height:1.34,tilt:-.017}]
const track=[opening,{side:3.36,back:10.28,aim:.68,height:2.2,tilt:.042}]
const rise=[chase,{back:11.12,height:3.03,side:2.54,aim:.71,tilt:.108}]
const behind=[{...portrait,side:-1.54,aim:-.31,height:1.21,tilt:-.035},
  {side:-.42,aim:-.08,height:1.54,back:-9.43,tilt:-.069}]
const couloir=[{back:11,height:2.37,side:1.28,aim:.47,tilt:-.021,fov:38},
  {back:10.2,height:1.79,side:2.28,aim:.81,tilt:-.049}]
const outlet=[{back:11.7,height:4.48,side:3.75,aim:-.92,tilt:.192,fov:42,boom:true},
  {back:12.6,height:7.2,side:7.9,aim:.52,tilt:.413}]
const lakeside=[{back:10.8,height:3.31,side:.69,aim:1.32,tilt:.11,fov:40},
  {back:11.4,height:4.18,side:-1.41,aim:1.07,tilt:.145}]
// Look across the car towards the terminal moraine. Keep its crest
// inside the frame through the bend, above the reflected waterline.
const headland=[{back:11.1,height:3.03,side:-1.37,aim:1.39,tilt:.114,fov:42},
  {back:10.6,height:3.9,side:-1.66,aim:1.89,tilt:.149}]
const ledge=[{back:8.3,height:1.73,side:-1.41,aim:.96,tilt:-.021,fov:35},
  {back:9.41,height:2.1,side:.08,aim:.26,tilt:.029}]
const delta=[{back:10,height:6,side:-3.1,aim:1.19,tilt:.319,fov:39,boom:true},
  {back:12,height:5.35,side:-6.04,aim:1.04,tilt:.239}]
// Let the upper delta take the frame as the highway climbs away.
// Rise above the scrub before turning across the nearest side arm.
const bars=[{back:13.63,height:4.84,side:-2.97,aim:1.89,tilt:.195,fov:40.4,boom:true},
  {back:8.63,height:8.2,side:-6.68,aim:2.32,tilt:.709,fov:47.7}]
const rapids=[{back:11,height:4.46,side:1.29,aim:-2.11,tilt:.14,fov:41,boom:true},
  {back:11.91,height:6.26,side:3.8,aim:-2.72,tilt:.294}]
const spray=[{back:12.3,height:2.11,side:2.17,aim:-.28,tilt:-.087,fov:46},
  {back:11.8,height:1.66,side:3.6,aim:-1.33,tilt:-.153}]
const surf=[{back:10.3,height:2.08,side:1.18,aim:-1.22,tilt:.047,fov:38},
  {back:9.91,height:3.8,side:2.98,aim:-2.06,tilt:.136}]
// Let the outer bays unfold in profile before the tunnel. The camera
// rises from the lee of a bluff to include the breaking surf below it.
const strand=[{back:16.22,height:7.8,side:4.91,aim:-3.24,tilt:.304,fov:49,boom:true},
  {back:12.34,height:3.36,side:1.87,aim:-1.132,tilt:.106,fov:42}]
const stacks=[{back:11.53,height:3.18,side:2.41,aim:-2.01,tilt:.091,fov:41,boom:true},
  {back:16.16,height:8.19,side:4.38,aim:-3.563,tilt:.309,fov:48}]
const west=[{back:9.1,height:1.41,side:-1.11,aim:-.65,tilt:-.031,fov:32},
  {back:10.83,height:1.78,side:1.2,aim:-.38,tilt:.017}]
const arch=[{back:9.04,height:1.62,side:.43,aim:.26,tilt:-.023,fov:41},
  {back:8.86,height:1.84,side:1.32,aim:.47,tilt:.017}]

// Alternate coverage on return visits. The sweeps over the river and
// through the rock galleries stay anchored to their safe clearances.
const reel=[
  [0,approach],[432,cockpit],[720,follow,rise],[1026,wing,face],[1170,quarter,glide],
  [1458,hood],[1656,couloir,track],[2020,cockpit],[2320,glide,follow],
  [2630,outlet],[2950,track,descend],[3300,sweep,behind],[3470,hood,cockpit],
  [3700,depart,follow],[4050,descend,quarter],[4420,cockpit],[4800,follow,rise],[5190,face],
  // Lake Pūkaki. Let the road crest in frame, drop to the shoreline,
  // then look upstream on the far side of the delta.
  [5400,couloir],[5800,cockpit],[6110,headland],[6480,sweep,behind],
  [6730,spray],[7030,hood],[7290,ledge],[7660,quarter,follow],[8050,delta],
  [8430,follow,glide],[8790,cockpit],[9150,lakeside],[9450,behind,face],
  [9620,bars],[9970,track,rise],[10360,hood,cockpit],
  // The three tunnels have different coverage on the way in and out.
  [10800,couloir],[11160,cockpit],[11500,quarter],[11770,face,behind],
  [11960,arch],[12345,glide,depart],[12710,hood],[12900,spray],
  [13150,cockpit],[13510,track,follow],[13840,couloir],[14260,behind],
  [14440,descend,quarter],[14810,hood,cockpit],[15120,follow,glide],
  [15530,quarter],[15830,cockpit,hood],
  // Pine canopy. Hold the driver's seat through the second bore.
  [16200,depart],[16590,face,behind],[16790,cockpit],[17150,arch,track],
  [17570,rapids],[17910,glide,follow],[18230,spray],[18510,quarter],
  [18770,cockpit],[19120,follow,rise],[19430,wing,face],[19620,hood,cockpit],
  [19920,descend],[20320,track,follow],[20690,cockpit],[21120,surf],
  // At the ocean the water is on the left. Give the longer coastline
  // its own cadence and keep the golden light in the rear-view shots.
  [21600,west],[22020,face],[22220,cockpit],[22610,surf],
  [22990,follow,depart],[23370,hood],[23690,west],[24030,behind,face],
  [24220,strand],[24590,cockpit],[24910,glide],[25090,outlet],
  [25470,west],[25800,stacks],[26120,hood,cockpit],[26400,wing,face],
  [26610,depart],[26990,descend,follow],[27360,west],[27750,cockpit],
  [28060,arch],[28410,surf],[28770,behind],[28950,glide,rise],
  [29320,hood,cockpit],[29620,west],[30070,quarter,follow],[30420,face],
  [30600,couloir],[30960,cockpit],[31320,follow,rise],[31710,descend],[32080,hood]
]

function cinema(v,r){
  const i=lastMatch(reel,([s])=>s<=r.d)
  const [start,take,alternate]=reel[i]
  const end=reel[i+1]?.[0]??LENGTH
  const lap=Math.floor(v.s/LENGTH)
  const [from,to]=alternate&&lap!==0&&hash(lap*451+i)>.37?alternate:take
  const shot={...from}
  const u=smooth(-.21,1.19,(r.d-start)/(end-start))
  for(const key in to)shot[key]=mix(from[key],to[key],u)
  return [i,shot]
}

export class Director {
  constructor(mode=0){
    this.mode=mode
    this.look=new Look()
    this.reset()
  }
  reset(){
    this.look.reset()
    this.take=null
    this.previous=null
    this.lag=0
    this.rise=0
    this.nose=0
  }
  set(index=(this.mode+1)%lenses.length){this.mode=mod(index,lenses.length);this.reset()}
  // Keep the requested framing while the driver takes the wheel. A
  // forward-facing view is needed until assisted driving resumes.
  active(v,index=this.mode){
    if(index===0&&v.visits?.look)return 0
    return !v.cruise&&(index===0||index===5)?1:index
  }
  next(v){
    let i=this.active(v)
    do i=(i+1)%lenses.length
    while(this.active(v,i)!==i)
    return i
  }
  // A link can open a few metres before a scheduled Cinema cut. In
  // that case background preparation has no runway. Only a change
  // between the bonnet, exterior and cabin needs another set of draws.
  imminent(v,aspect){
    if(this.active(v)||!this.take)return
    const [index,current]=this.take
    const boundary=reel[index+1]?.[0]??LENGTH
    const distance=boundary-mod(v.s,LENGTH)
    if(distance>180)return
    const s=Math.floor(v.s/LENGTH)*LENGTH+boundary
    const {shot}=new Director().frame({...v,s},0,aspect)
    if(vehicleView(shot)!==vehicleView(current))return shot
  }
  frame(v,dt,aspect=16/9,waitForCamera){
    const r=frame(v.s)
    // A stopped Cinema camera normally rests in Chase. Keep that rig
    // until the departing bird has cleared the luggage, including when
    // the driver turns cruise back on before touching the pedals.
    const rack=this.mode===0&&v.visits?.look
    const active=rack?1:this.active(v)
    // Keep a hand-held look in the same rig through an editorial cut.
    // Resume the reel at the current station when the camera settles.
    if(active)this.take=null
    else if(!this.take||!(this.look.held||this.look.yaw||this.look.pitch))this.take=cinema(v,r)
    const [id,shot]=active===6?[lenses[active],flight(v,r,aspect)]:
      active?[active===this.mode?lenses[active]:'Hands',{...fixed[active]}]:[this.take[0],{...this.take[1]}]
    // Preserve the last relative camera pose during a cold cockpit
    // switch. The car continues moving, and the latest selection wins.
    // Consume the cut only when both mirrors and the main view are ready.
    if(this.lastShot&&vehicleView(shot)!==vehicleView(this.lastShot)&&waitForCamera?.(shot)){
      v.cockpit=!!this.lastShot.cockpit
      return {shot:this.lastShot,cut:false,id:this.previous,pending:true}
    }
    this.lastShot=shot
    const cut=this.previous!==id
    this.previous=id
    if(cut){
      this.lag=v.offset;this.rise=v.speed;this.nose=r.pitch
    }
    this.lag=relax(this.lag,v.offset,4.4,dt)
    this.rise=relax(this.rise,v.speed,1.96,dt)
    this.nose=relax(this.nose,r.pitch,4,dt)
    if(shot.drone){
      v.cockpit=false
      this.look.apply(shot,v,r,dt,aspect)
      return {shot,cut,id}
    }
    if(!shot.cockpit&&!shot.forward){
      if(shot.tracking){shot.side*=-1;shot.aim*=-1}
      const forward=shot.back>0
      const lag=clamp(this.lag-v.offset,-.69,.69)
      // Only elevated views over the river and coast cross a barrier.
      const span=shot.boom?8.4:3.34,pan=shot.boom?3.1:2.55
      const side=shot.side
      shot.side=clamp(shot.side+lag,-span-v.offset,span-v.offset)
      shot.aim=clamp(shot.aim+lag*.23,-pan,pan)
      if(shot.tracking){
        // When the car re-enters cruise near the opposite white line,
        // the lane may not accommodate the full camera arm. Swing
        // lengthwise around the car to preserve distance and headroom.
        const back=shot.back
        const loss=Math.max(0,side*side-shot.side*shot.side)
        shot.back=Math.sign(back)*Math.sqrt(back*back+loss)
        shot.tilt*=back/shot.back
        shot.aim*=Math.min(1,shot.side/side)
      }
      shot.height=Math.min(shot.height,shot.boom?8.3:4.26-r.lamps*1.17)-this.nose*shot.back*.79
      shot.back+=(forward?1:-1)*clamp((this.rise-18)*.066,-.48,.61)+(v.surge||0)*1.4
      shot.tilt-=this.nose*.79
      // At the foot of a climb the lens can dip below the rear valance.
      // Ease into a minimum height, holding the aim point on the car.
      if(shot.height<.96){
        const raise=.637+.323*Math.exp((shot.height-.96)/.323)-shot.height
        shot.height+=raise
        shot.tilt+=raise/shot.back
      }
    }else{
      if(shot.cockpit){
        Object.assign(shot,driverView(aspect,v))
        shot.back+=v.surge||0
        shot.tilt-=v.nod*.26
      }
      shot.turn=(shot.turn||0)-v.steer*.24
    }
    // Retain the full car on narrow windows. A modest lens shift keeps
    // small screens usable without dramatic wide-angle distortion.
    if(shot.tracking&&aspect<1.61){
      // Preserve the horizontal field of view around the bumper ends
      // as the window narrows. Unwind the arm gradually towards the
      // road axis before opening the lens on phone-shaped displays.
      const q=smooth(1.61,.51,aspect)
      const back=shot.back
      const length=Math.hypot(back,shot.side)
      shot.side*=1-.823*q
      shot.aim*=1-.891*q
      shot.back=Math.sign(back)*Math.sqrt(length*length-shot.side*shot.side)*(1+.257*q)
      shot.tilt*=back/shot.back
      const factor=1.61*(1-.323*q)/aspect
      shot.fov=Math.min(86,360/Math.PI*Math.atan(Math.tan(shot.fov*Math.PI/360)*factor))
    }else if(!shot.cockpit&&aspect<1.52){
      const q=clamp((1.52-aspect)/.94)
      if(!shot.forward){
        shot.side*=1-.53*q;shot.aim*=1-.72*q
        shot.back*=1+.245*q
      }
      shot.fov=Math.min(86,(shot.fov||58.5)*(1+.48*q))
    }
    if(rack){
      const bird=v.visits.kea
      shot.rack=rack
      if(bird.offset){
        shot.bird=bird.offset
        shot.follow=smooth(0,.27,rack)*smooth(1.1,.09,bird.age-bird.leaving)
      }
    }
    if(v.visits?.flock&&!rack){
      const d=v.visits.flock.station-v.s
      const watch=smooth(64,16,d)*smooth(1,9,d)
      if(active===1||active===4){
        // See over the cases without cutting away from a crossing.
        const lift=Math.max(0,3.94-shot.height)*watch
        shot.height+=lift
        shot.tilt+=lift/(shot.back+1.18)
        if(active===1)shot.back+=watch*1.15
      }else if(!active&&shot.cockpit){
        shot.fov-=16*watch
        shot.tilt+=.074*watch
      }
    }
    if(!active&&shot.cockpit&&v.visits?.other){
      const gap=v.visits.other.gap
      // Let the lens arrive before the acknowledgement. Stay on the
      // horizon as the driver passes, then ease back to the instruments.
      const watch=smooth(109,30,gap)*smooth(-61,5,gap)
      shot.fov-=watch*40
      shot.tilt+=watch*.159
      shot.turn+=watch*(.065+.249*smooth(29,2,gap))
    }
    v.cockpit=!!shot.cockpit
    this.look.apply(shot,v,r,dt,aspect)
    if(active===5&&v.wishes)windowSeat(shot,this.look,v,r,aspect)
    return {shot,cut,id}
  }
}
