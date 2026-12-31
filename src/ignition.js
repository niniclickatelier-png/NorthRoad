import * as T from 'three/webgpu'
import {cubeTexture,mix,reflectVector,texture,uniform,vec2,vec3,vec4,positionGeometry} from 'three/tsl'
import {piece,block,consolidate} from './automobile.js'
import {bright,turned,vinyl,artwork,crest,die,emboss} from './trim.js'
import {lock} from './intro/grasp.js'
import {ease,contacts} from './intro/timeline.js'

const {PI,sin,cos,exp}=Math
const {x,y,z}=lock.centre
const offset=new T.Vector3(0,.00422,.00582)
const octant=new T.Matrix4().makeBasis(new T.Vector3(0,1,0),new T.Vector3(0,0,1),new T.Vector3(1,0,0))

// A K 300 blank is 47 mm from shoulder tip to crown. The asymmetrical
// nickel bow, punched eye, milled flats and stamp turn with the barrel.
function key(rotor,nickel,brass,ink){
  const bow=new T.Shape()
  bow.moveTo(-.0054,-.0104)
  bow.bezierCurveTo(-.0054,-.0075,-.0107,-.0072,-.0118,-.0035)
  bow.bezierCurveTo(-.0128,.0038,-.0085,.0097,-.0026,.0097)
  bow.quadraticCurveTo(.004,.0099,.0113,.0056)
  bow.bezierCurveTo(.0134,.0039,.0123,-.0043,.0109,-.0054)
  bow.bezierCurveTo(.0094,-.0068,.0054,-.0066,.0044,-.0104)
  bow.closePath()
  const eye=new T.Path()
  eye.absarc(offset.y,offset.z,.00283,0,PI*2,true)
  bow.holes.push(eye)
  const head=die(bow,.00154,.00035).translate(0,0,-.00077).applyMatrix4(octant)
  piece(rotor,head,nickel,0,0,0)
  const blade=new T.Shape()
  blade.moveTo(-.004,-.0093);blade.lineTo(-.004,-.0331)
  blade.lineTo(-.001,-.0368);blade.lineTo(.0026,-.0359)
  blade.lineTo(.0035,-.012);blade.lineTo(.0054,-.012);blade.lineTo(.0054,-.0093)
  const profile=die(blade,.00139,.00014).translate(0,0,-.0007).applyMatrix4(octant)
  piece(rotor,profile,brass,0,0,0)
  for(const s of [-1,1]){
    piece(rotor,new T.TorusGeometry(.00264,.00021,7,36),nickel,s*.00101,offset.y,offset.z).rotation.y=PI*.5
    for(const k of [-.0028,.0012])block(rotor,nickel,s*.00084,k,-.0191,.0006,.00087,.022,.000174)
  }
  const stamp=artwork(512,120,c=>{
    c.translate(512,120)
    c.rotate(PI)
    c.textAlign='center';c.font='bold 94px Arial'
    c.letterSpacing='4px'
    for(const [tint,dy] of [['#fff6cf',6],['#3a2717',0]]){
      c.fillStyle=c.strokeStyle=tint
      c.lineWidth=3
      c.strokeText('PORSCHE',256,83+dy,493)
      c.fillText('PORSCHE',256,83+dy,493)
      c.fillRect(16,97+dy,480,5)
    }
  })
  const letters=new T.MeshStandardMaterial({map:stamp,alphaTest:.25,roughness:.44})
  for(const s of [-1,1]){
    const face=new T.PlaneGeometry(.0186,.00597).rotateY(s<0?PI:0).applyMatrix4(octant)
    const mark=piece(rotor,face,letters,s*.00121,.00021,-.00138)
    mark.castShadow=false
  }
  turned(rotor,nickel,0,0,-.0199,[[0,-4],[7.45,-4],[7.45,0],[7.24,.55],[6.86,.76],[0,.76]])
  turned(rotor,brass,0,0,-.0199,[[4.2,.8],[4.5,.98],[4.76,.87],[4.8,.78]])
  block(rotor,ink,0,0,-.01889,.00321,.0104,.0005,.00016)
  consolidate(rotor)
}

function leatherTag(tag,hide,nickel,brass,badge){
  const tab=new T.Shape()
  tab.moveTo(-.0054,-.0076)
  tab.lineTo(-.0054,-.014)
  tab.bezierCurveTo(-.0096,-.017,-.0176,-.0176,-.0186,-.0232)
  tab.lineTo(-.0186,-.0388)
  tab.quadraticCurveTo(-.018,-.058,-.0012,-.0661)
  tab.quadraticCurveTo(0,-.0667,.0012,-.0661)
  tab.quadraticCurveTo(.018,-.058,.0186,-.0388)
  tab.lineTo(.0186,-.0232)
  tab.bezierCurveTo(.0176,-.0176,.0096,-.017,.0054,-.014)
  tab.lineTo(.0054,-.0076)
  tab.closePath()
  piece(tag,die(tab,.0022,.0011),hide,0,0,-.0011)
  const thread=new T.MeshStandardMaterial({color:0xad7943,roughness:.86})
  const stitch=tab.getSpacedPoints(61)
  for(let i=1;i<stitch.length;i++){
    const a=stitch[i-1],b=stitch[i]
    if(a.y>-.018)continue
    const p=a.clone().lerp(b,.5)
    const o=piece(tag,new T.CylinderGeometry(.000197,.000197,.00208,5,1,true),thread,p.x*.93,p.y*.947-.0013,.00226)
    o.rotation.z=-Math.atan2(b.x-a.x,b.y-a.y)
  }
  block(tag,hide,0,-.0083,0,.0107,.019,.005,.0023)
  turned(tag,brass,0,-.0103,.00262,[[2.41,-1.1],[2.44,0],[1.77,.61],[0,.83]],28)
  turned(tag,nickel,0,-.0103,.00292,[[1.1,.21],[1.36,.36],[1.59,.27]],24)
  crest(tag,badge,0,-.0374,.00235,.0244)
  consolidate(tag)
}

// A damped impulse at each detent makes the loose pendant trail the
// bow. The ring passes through the eye even during the spring return.
function swing(t){
  let phase=0
  for(const [at,k] of [[contacts.touch,.14],[contacts.unlock,-.34],[contacts.ignition,-.29],
    [contacts.crank,-.51],[contacts.fire,.12],[contacts.release,.79],[9.08,.236]]){
    const dt=t-at
    if(dt>0)phase+=k*sin(dt*12.8)*exp(-dt*3.58)
  }
  return phase
}
export function ignition(dash,a,light,badge,bakelite,cube){
  const assembly=new T.Group(),rotor=new T.Group(),ring=new T.Group(),tag=new T.Group()
  const local=uniform(0)
  const ray=vec4(reflectVector,0).mul(uniform(dash.matrixWorld)).xyz
  const reflection=cubeTexture(cube,ray,1.49)
  // During warm-up both nodes start on the exterior cube. Keep separate
  // bindings so only the key sees the later close-up exposure.
  reflection.mergeable=false
  let interior
  // Cross-grain from the rolled blank, fine scuffing across the bow,
  // a clean skim of sky on the rolled edges and a darker recessed face.
  const nickel=bright(light,0x8b8a83,.216,.078)
  nickel.metalness=.984
  const p=positionGeometry
  const scratch=texture(a.hide,vec2(p.y.add(p.x.mul(.84)),p.z.sub(p.y.mul(.16))).mul(vec2(6.6,53))).r.sub(.5)
  const wear=texture(a.hide,p.xy.add(p.z.mul(.44)).mul(13)).g.sub(.5)
  const streak=scratch.add(wear.mul(.74))
  nickel.normalNode=emboss(streak.mul(.000032))
  nickel.roughnessNode=streak.mul(.35).add(.219).clamp(.128,.442)
  const skylight=light.polish(1.17,.11,.67)
  const polished=reflection.rgb.mul(vec3(.93,.903,.81)).add(light.bounce.mul(.022))
    .add(light.polish(2.1,.026,.18))
  nickel.emissiveNode=mix(skylight,polished,local).mul(streak.mul(1.57).add(1))
  const brass=bright(light,0xbda06a,.318,.101)
  const bezel=vinyl(a,light,0x222222,.387,11)
  const hide=vinyl(a,light,0x5e2c16,.47,13)
  turned(dash,bakelite,x,y,z,[[0,-54],[30.6,-54],[30.6,-48],[29.7,-47.2],[0,-47.2]],72)
  turned(dash,bezel,x,y,z,[[28.9,-49],[29.7,-46.5],[26.5,-27.4],[25.5,-23],[24,-20.7],[21,-20],[9.6,-22],[9.3,-24],[0,-24]],72)
  turned(assembly,nickel,0,0,0,[[8.4,-23],[8.92,-21],[8.89,-19.52],[8.3,-19],[7.8,-19.3],[7.7,-20],[7.74,-23]])
  assembly.position.copy(lock.centre)
  assembly.add(rotor,ring,tag)
  key(rotor,nickel,brass,bakelite)
  const wire=new T.CatmullRomCurve3(Array.from({length:107},(_,i)=>{
    const a=i*.119-.11
    return new T.Vector3(.0123*sin(a),.0123*(cos(a)-1),.00143*(i/53-.9))
  }))
  piece(ring,new T.TubeGeometry(wire,112,.000681,9),nickel,0,0,0)
  leatherTag(tag,hide,nickel,brass,badge)
  const axis=new T.Vector3(0,0,1)
  function update(state){
    const ignition=state.intro?.ignition
    local.value=ignition&&interior?1:0
    const {angle=-.576,time=15,tremor=0}=ignition||{}
    const lag=ignition?swing(time):.018*sin(6.21*(state.time||0))+.39*(state.roll||0)
    const pinch=ease(5.56,6.11,time)*ease(9.54,8.75,time)
    rotor.rotation.z=angle
    ring.position.copy(offset).applyAxisAngle(axis,angle)
    ring.rotation.set(-.516-pinch*.39+.19*lag,-.084+lag*.37,.41*angle+.75*lag)
    tag.position.set(0,-.0247,0).applyQuaternion(ring.quaternion).add(ring.position)
    tag.rotation.set(-.16-pinch*.22+.26*lag+.004*tremor,.224-.462*angle+.48*lag,lag-.027+.007*tremor)
  }
  // The exterior probe sits above the roof. Capture the steering column,
  // driver's glove and side window once, from the key's location. Store
  // the six faces in car space so turning the car won't turn the cabin.
  function capture(renderer,scene){
    if(interior)return
    const target=new T.CubeRenderTarget(128,{type:T.HalfFloatType,
      generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
    const probe=new T.CubeCamera(.006,41000,target)
    assembly.getWorldPosition(probe.position)
    assembly.getWorldQuaternion(probe.quaternion)
    assembly.visible=false
    try{
      probe.update(renderer,scene)
      reflection.value=target.texture
      interior=target
    }finally{
      assembly.visible=true
      if(!interior)target.dispose()
    }
  }
  return {assembly,update,capture}
}
