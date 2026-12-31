import {Drive,initial} from '../drive.js'
import {driverView} from '../director.js'
import {smooth} from '../math.js'
import {layer,modern,pullback,poseTime,length} from '../intro/timeline.js'
import {shot,station} from '../intro/bend.js'
import {atRest,parked} from '../intro/take.js'
import {starter} from '../intro/reveal.js'

// Keep the original title reel, score and cut points. A single camera
// travels to the instruments on the key turn. There is no second scene,
// offscreen handset exposure, velocity buffer or history to retain.
export function opening(rt,{size,restore,arrive,start,origin}){
  const {profile,world}=rt
  let moved=false,local=false,ignition
  const parkedPose=atRest(new Drive(parked),pullback)
  function resize(){
    const {width,height}=size()
    if(width===profile.width&&height===profile.height)return false
    rt.resize(width,height)
    return true
  }
  function paint(t){
    resize()
    const ratio=profile.width/profile.height
    const pace=(parked-station)/(pullback-modern)
    const s=local?origin:station+Math.max(0,t-modern)*pace
    world.light.layers.value=Math.max(1,layer(t))
    if(t<pullback){
      const v={...initial(s),time:t,speed:pace,rpm:1970}
      return rt.render(v,shot(ratio))
    }
    const age=t-pullback
    ignition=starter(poseTime(age))
    const v={...parkedPose,s:local?origin:parked,time:t,rpm:ignition.rpm,bob:ignition.tremor*.0017}
    const view=driverView(ratio,v)
    const lean=1-smooth(4.55,7.94,age)
    view.fov-=lean*27
    view.back-=lean*.074
    view.tilt-=lean*(.20+.138*smooth(0,3.93,age))
    view.side-=lean*.016
    view.turn+=lean*.147*(1-smooth(0,3.9,age))
    return rt.render(v,view)
  }
  function release(){world.light.layers.value=5}
  return {profile,paint,release,get ignition(){return ignition},
    // The full, low-resolution survey is already resident.
    async prefetch(){return rt.streaming},
    async prepare(keep,cancelled,interval,leaving,progress){
      await rt.suspend()
      if(cancelled())return
      moved=true
      await rt.stream(station,(n,count)=>progress(n/count))
      if(!cancelled())await paint(modern)
    },
    async roll(cancelled){if(!cancelled())await paint(modern)},
    async ignite(t){
      await rt.suspend()
      local=moved=true
      await paint(t)
    },
    async finish(played){
      release()
      if(played&&start)return start(local?origin:parked,length)
      if(resize()||moved||restore)await arrive()
    }
  }
}
