import * as T from 'three/webgpu'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import dimensions from './coachwork.json' with {type:'json'}

// A self-contained, drivable Peugeot 207-inspired blockout. The mesh is
// deliberately built at the same wheelbase/track/ride-height conventions
// as the current suspension rig, so steering, mirrors and the chase camera
// continue to use the game's existing vehicle systems.
const materials={
  ivory:new T.MeshStandardMaterial({name:'ivory',color:0xe9e5db,metalness:.12,roughness:.29}),
  black:new T.MeshStandardMaterial({name:'black',color:0x151719,metalness:.08,roughness:.72}),
  top:new T.MeshStandardMaterial({name:'top',color:0x17191b,metalness:.06,roughness:.62}),
  windows:new T.MeshStandardMaterial({name:'windows',color:0x243647,metalness:.08,roughness:.18,transparent:true,opacity:.46,side:T.DoubleSide,depthWrite:false}),
  chrome:new T.MeshStandardMaterial({name:'chrome',color:0xc2c3c0,metalness:.88,roughness:.22}),
  mirror:new T.MeshStandardMaterial({name:'mirror',color:0xd9e1e2,metalness:.82,roughness:.12}),
  grille:new T.MeshStandardMaterial({name:'grille',color:0x090d10,metalness:.12,roughness:.54}),
  grilleSilver:new T.MeshStandardMaterial({name:'grilleSilver',color:0xaeb6b8,metalness:.72,roughness:.3}),
  rubber:new T.MeshStandardMaterial({name:'rubber',color:0x17191c,roughness:.92}),
  tyre:new T.MeshStandardMaterial({name:'tyre',color:0x111315,roughness:.87}),
  sidewall:new T.MeshStandardMaterial({name:'sidewall',color:0x1c1e20,roughness:.84}),
  rim:new T.MeshStandardMaterial({name:'rim',color:0xc4c7c7,metalness:.78,roughness:.28}),
  tread:new T.MeshStandardMaterial({name:'tread',color:0x242729,roughness:.94}),
  disc:new T.MeshStandardMaterial({name:'disc',color:0x777d80,metalness:.7,roughness:.52}),
  steel:new T.MeshStandardMaterial({name:'steel',color:0x989d9e,metalness:.82,roughness:.37}),
  enamel:new T.MeshStandardMaterial({name:'enamel',color:0x303236,metalness:.25,roughness:.32}),
  ruby:new T.MeshStandardMaterial({name:'ruby',color:0xc71925,metalness:.13,roughness:.24}),
  amber:new T.MeshStandardMaterial({name:'amber',color:0xe99a36,metalness:.08,roughness:.26}),
  prism:new T.MeshStandardMaterial({name:'prism',color:0xd5dfe0,metalness:.38,roughness:.2}),
  reflector:new T.MeshStandardMaterial({name:'reflector',color:0xb3131d,metalness:.15,roughness:.3}),
  headlamp:new T.MeshStandardMaterial({name:'headlamp',color:0xf5f0d7,metalness:.1,roughness:.15}),
  bowl:new T.MeshStandardMaterial({name:'bowl',color:0x9ea5a8,metalness:.8,roughness:.21}),
  rail:new T.MeshStandardMaterial({name:'rail',color:0x8e9699,metalness:.88,roughness:.2}),
  brass:new T.MeshStandardMaterial({name:'brass',color:0xb18a50,metalness:.78,roughness:.32}),
  oak:new T.MeshStandardMaterial({name:'oak',color:0x74452b,roughness:.58}),
  leather:new T.MeshStandardMaterial({name:'leather',color:0x30231c,roughness:.7}),
  hide:new T.MeshStandardMaterial({name:'hide',color:0x373433,roughness:.72}),
  wood:new T.MeshStandardMaterial({name:'wood',color:0x99603a,roughness:.42}),
  shut:new T.MeshStandardMaterial({name:'shut',color:0x090b0d,roughness:.8})
}

function mesh(parent,name,geometry,material,position=[0,0,0],rotation=[0,0,0]){
  const object=new T.Mesh(geometry,material)
  object.name=name
  object.position.set(...position)
  object.rotation.set(...rotation)
  object.castShadow=true
  object.receiveShadow=true
  parent.add(object)
  return object
}
function shellBox(parent,name,size,position,material='ivory',radius=.055,segments=4,rotation=[0,0,0]){
  return mesh(parent,'shell_'+name,new RoundedBoxGeometry(...size,segments,radius),materials[material],position,rotation)
}
function tube(parent,name,radius,length,position,material='chrome',segments=24){
  const g=new T.CylinderGeometry(radius,radius,length,segments,1,false)
  g.rotateZ(Math.PI/2)
  return mesh(parent,name,g,materials[material],position)
}

export function peugeot207(){
  const car=new T.Group()
  car.name='NorthRoad Peugeot 207 prototype'
  car.userData.northroadPeugeot=true

  // Lower sill and compact five-door hatchback body.
  shellBox(car,'underfloor',[1.58,.2,3.55],[0,.49,.055],'black',.07)
  shellBox(car,'body',[1.65,.55,3.64],[0,.78,.045],'ivory',.15,6)
  shellBox(car,'front_bonnet',[1.58,.19,1.12],[0,1.075,-1.175],'ivory',.075,5,[-.025,0,0])
  shellBox(car,'rear_hatch',[1.55,.28,.69],[0,1.085,1.405],'ivory',.085,5,[.12,0,0])
  shellBox(car,'front_bumper',[1.63,.19,.19],[0,.55,-1.91],'black',.06)
  shellBox(car,'rear_bumper',[1.63,.18,.18],[0,.56,1.91],'black',.06)
  shellBox(car,'front_valance',[1.23,.12,.085],[0,.49,-1.988],'grille',.025)
  shellBox(car,'rear_valance',[1.22,.085,.075],[0,.48,1.99],'black',.025)

  // Cab, roof and sloped glazing. This reads as a small five-door rather
  // than the source car's open-backed classic roadster.
  shellBox(car,'roof',[1.43,.115,1.35],[0,1.665,.075],'ivory',.095,5)
  shellBox(car,'front_windscreen',[1.365,.018,.71],[0,1.365,-.68],'windows',.008,2,[-.63,0,0])
  shellBox(car,'rear_windscreen',[1.335,.018,.64],[0,1.36,.91],'windows',.008,2,[.58,0,0])
  for(const side of [-1,1]){
    shellBox(car,'side_front_glass_'+side,[.018,.37,.73],[side*.744,1.385,-.285],'windows',.008,2)
    shellBox(car,'side_rear_glass_'+side,[.018,.35,.47],[side*.744,1.37,.432],'windows',.008,2)
    shellBox(car,'a_pillar_'+side,[.064,.47,.085],[side*.695,1.43,-.65],'black',.026,3,[-.62,0,side*-.07])
    shellBox(car,'b_pillar_'+side,[.057,.43,.075],[side*.752,1.40,.15],'black',.023)
    shellBox(car,'c_pillar_'+side,[.07,.42,.09],[side*.686,1.41,.84],'black',.025,3,[.48,0,0])
    shellBox(car,'door_sill_'+side,[.035,.13,1.2],[side*.822,.68,.05],'black',.012)
    shellBox(car,'front_door_handle_'+side,[.028,.035,.16],[side*.837,.98,.12],'chrome',.012)
    shellBox(car,'rear_door_handle_'+side,[.028,.035,.14],[side*.837,.97,.79],'chrome',.011)
    shellBox(car,'side_skirt_'+side,[.05,.075,2.38],[side*.79,.42,.04],'black',.018)
    shellBox(car,'wing_mirror_'+side,[.15,.105,.18],[side*.83,1.12,-.66],'black',.045)
    shellBox(car,'wing_mirror_cap_'+side,[.135,.078,.165],[side*.855,1.14,-.67],'ivory',.038)
  }

  // Front fascia, swept lamp shapes, lower grille and a small rear badge.
  shellBox(car,'front_grille',[.78,.19,.035],[0,.79,-1.94],'grille',.045)
  shellBox(car,'grille_bar',[.67,.022,.018],[0,.795,-1.966],'grilleSilver',.008)
  shellBox(car,'lower_grille',[.93,.105,.035],[0,.59,-1.955],'grille',.025)
  shellBox(car,'rear_hatch_trim',[.54,.035,.028],[0,1.0,1.775],'black',.012)
  shellBox(car,'rear_badge',[.17,.052,.018],[0,1.05,1.801],'enamel',.012)
  for(const side of [-1,1]){
    shellBox(car,'headlamp_bezel_'+side,[.39,.16,.045],[side*.56,.88,-1.925],'chrome',.065)
    shellBox(car,'headlamp_lens_'+side,[.35,.122,.022],[side*.56,.89,-1.956],'headlamp',.052)
    shellBox(car,'front_indicator_'+side,[.105,.054,.018],[side*.69,.82,-1.972],'amber',.022)
    shellBox(car,'tail_lamp_bezel_'+side,[.25,.36,.055],[side*.60,.91,1.866],'black',.045)
    shellBox(car,'tail_lamp_red_'+side,[.20,.245,.023],[side*.60,.94,1.902],'ruby',.035)
    shellBox(car,'tail_lamp_clear_'+side,[.20,.075,.025],[side*.60,.77,1.902],'prism',.018)
    shellBox(car,'rear_reflector_'+side,[.19,.035,.021],[side*.49,.56,1.984],'reflector',.01)
    shellBox(car,'door_moulding_'+side,[.028,.052,1.18],[side*.839,.73,.11],'black',.012)
    shellBox(car,'door_trim_'+side,[.025,.018,.62],[side*.842,.91,.50],'chrome',.008)
  }

  // Fixed-roof insert and exterior mirror glass keep the legacy controls
  // safe while the roof-opening toggle is hidden for this body style.
  const panel=new T.Group()
  panel.name='panel'
  car.add(panel)
  shellBox(panel,'roof_panel',[1.12,.025,.78],[0,1.728,.04],'ivory',.035)
  const mirrorGlass=new T.Group()
  mirrorGlass.name='mirrorGlass'
  car.add(mirrorGlass)
  for(const side of [-1,1]){
    shellBox(mirrorGlass,'mirror_face_'+side,[.11,.065,.012],[side*.91,1.13,-.68],'mirror',.025)
  }

  // A modest three-spoke steering wheel and the four suspension pivots.
  const steering=new T.Group()
  steering.name='steering'
  steering.position.set(0,.99,-.48)
  car.add(steering)
  mesh(steering,'steering_rim',new T.TorusGeometry(.166,.014,8,32),materials.black,[0,0,0])
  for(let i=0;i<3;i++){
    const angle=i*Math.PI*2/3
    shellBox(steering,'steering_spoke_'+i,[.025,.155,.025],[Math.sin(angle)*.055,Math.cos(angle)*.055,0],'chrome',.009,3,[0,0,-angle])
  }
  mesh(steering,'steering_hub',new T.CylinderGeometry(.052,.052,.026,20),materials.black,[0,0,0],[Math.PI/2,0,0])

  const {frontTrack,rearTrack,hub,wheelbase}=dimensions
  for(const side of [-1,1])for(const front of [-1,1]){
    const corner=(side<0?'L':'R')+(front<0?'F':'B')
    const z=front*wheelbase*.5,x=side*(front<0?frontTrack:rearTrack)*.5
    const wheel=new T.Group()
    wheel.name='wheel'+corner
    wheel.position.set(x,hub,z)
    tube(wheel,'tyre_'+corner,.314,.232,[0,0,0],'tyre',32)
    tube(wheel,'sidewall_'+corner,.278,.241,[side*.004,0,0],'sidewall',32)
    tube(wheel,'alloy_'+corner,.224,.017,[side*.123,0,0],'rim',32)
    tube(wheel,'disc_'+corner,.168,.012,[side*.105,0,0],'disc',28)
    tube(wheel,'hubcap_'+corner,.061,.02,[side*.136,0,0],'chrome',24)
    tube(wheel,'tread_'+corner,.300,.235,[0,0,0],'tread',32)
    for(let i=0;i<5;i++){
      const a=i*Math.PI*2/5
      shellBox(wheel,'spoke_'+corner+'_'+i,[.015,.035,.168],[side*.135,Math.sin(a)*.116,Math.cos(a)*.116],'steel',.006,2,[a,0,0])
    }
    car.add(wheel)
    const upright=new T.Group()
    upright.name='upright'+corner
    upright.position.set(x,hub,z)
    mesh(upright,'upright_strut_'+corner,new T.CylinderGeometry(.032,.045,.30,12),materials.steel,[0,.24,0])
    car.add(upright)
    mesh(car,'wheel_arch_'+corner,new T.TorusGeometry(.327,.024,8,32),materials.black,[x,hub,z],[0,Math.PI/2,0])
  }

  // A generic model has no scanned wooden selector or Porsche glass shell;
  // the existing cockpit and suspension code still mount to these anchors.
  car.userData.northroadPeugeot=true
  return car
}
