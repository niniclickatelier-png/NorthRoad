import {Group,Vector3} from 'three/webgpu'

// Stream optional geometry on the approach. Never hold up first light,
// assign a second car to the hero's rig, or let an optional download
// failure stop the drive.
const load={
  kea:()=>import('./kea.js'),
  flock:()=>import('./flock.js'),
  other:()=>import('./traveller.js')
}

export function cast(world,prepareVisitor){
  const {auto,scene}=world
  const roadside=new Group()
  roadside.visible=false
  scene.add(roadside)
  const actors=new Map()
  const sight=new Vector3()
  function ready(kind){
    if(actors.has(kind))return !!actors.get(kind)
    actors.set(kind,null)
    load[kind]().then(module=>module.create(world)).then(async actor=>{
      await prepareVisitor(actor.group)
      actor.group.visible=false
      const parent=kind==='kea'?auto.body:roadside
      parent.add(actor.group)
      actors.set(kind,actor)
    }).catch(error=>console.warn('Skipping optional roadside visitor',kind,error))
    return false
  }
  auto.visitors={
    roadside,
    // A free look can point a forward-facing rig away from the road.
    // Count a missed greeting only while the visitor was in the shot.
    inView(camera){
      const car=actors.get('other')?.group
      if(!car?.visible)return false
      sight.set(0,.84,0).applyMatrix4(car.matrixWorld).project(camera)
      return Math.abs(sight.x)<=1&&Math.abs(sight.y)<=1&&Math.abs(sight.z)<=1
    },
    update(state){
      const events=state.visits
      // A driver might stay parked after the crossing. The bird can
      // then land without making the grazing flock disappear.
      for(const [kind,actor] of actors){
        if(!actor)continue
        const event=events?.[kind]
        if(event)actor.pose(event,state)
        else if(actor.group.visible)actor.rest?.()
        actor.group.visible=!!event
      }
      roadside.visible=!!(events?.other||events?.flock)
      this.shadow=roadside.visible&&Math.abs((events.other?.s??events.flock?.station)-state.s)<64
    }
  }
  return ready
}
