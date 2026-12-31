import {rear,wing as side,sightlines} from './rearview.js'
import * as T from 'three/webgpu'
import {texture,uv,vec3,cubeTexture,reflectVector,float,positionGeometry,vec2} from 'three/tsl'
import {piece,block,sweep,consolidate} from './automobile.js'
import {instrumentPod,instruments} from './instruments.js'
import {cockpitHub,columnTilt} from './grip.js'
import {wheelAssembly} from './rim.js'
import {dashTop,instrumentHood} from './dash-top.js'
import {fascia} from './fascia.js'
import {phone} from './intro/phone.js'
import {ignition} from './ignition.js'
import {switches} from './switches.js'
import {bright,vinyl} from './trim.js'
import {upholstery,rearGlass} from './upholstery.js'
import {cabinLight} from './cabin-light.js'
import {shifter} from './shifter.js'

export function cabin(a,body,original,cube,finishes,bags,sampleBias,views){
  const {mat}=finishes
  const oldWheel=original.getObjectByName('steering')
  const mirrorGlass=original.getObjectByName('mirrorGlass')
  const group=new T.Group()
  body.add(group)
  const dashboard=new T.Group()
  const light=cabinLight(body,cube)
  const handset=phone(light,views)
  group.add(handset.group)
  const pad=vinyl(a,light,0x1b1c1d,.582)
  const thread=new T.MeshStandardMaterial({color:0x928775,roughness:.942})
  const bakelite=new T.MeshStandardMaterial({color:0x191816,roughness:.39})
  const metal=bright(light)
  const satin=new T.MeshStandardNodeMaterial({metalness:.669,roughness:.462})
  const brush=texture(a.hide,positionGeometry.xy.mul(vec2(.44,9.8))).r
  const sheen=brush.sub(.5).mul(2.1).add(1)
  satin.colorNode=vec3(new T.Color(0x8c867b)).mul(sheen)
  const skylight=cubeTexture(cube,vec3(0,1,0),6.6).rgb.dot(vec3(.37,.48,.15))
  satin.emissiveNode=cubeTexture(cube,reflectVector,4.92).rgb.mul(.154)
    .add(skylight.mul(vec3(.095,.091,.08))).mul(sheen)
  const diamond=new T.MeshStandardMaterial({color:0x761d0e,roughness:.41,emissive:0x270502})
  const lining=upholstery(dashboard,a,light,{pad,metal,bakelite})
  group.add(lining)
  const wheel=wheelAssembly(a,{bakelite},mat.badge,light)
  const mount=new T.Group()
  mount.position.copy(cockpitHub)
  mount.rotation.x=-columnTilt
  mount.add(wheel);group.add(mount)
  const pod=instrumentPod()
  instrumentHood(pod,a,light,bakelite)
  const dials=instruments(pod,metal,bakelite,cube,sampleBias,light)
  consolidate(pod)
  pod.add(...dials.pivots);group.add(pod)

  dashTop(dashboard,a,bakelite,light)
  const tuner=fascia(dashboard,{satin,pad,metal,bakelite,diamond},light)
  group.add(tuner)
  // The passenger-side seam follows the leather around the dash lip.
  for(let i=0;i<62;i++)block(dashboard,thread,.014+i*.0096,.812,-.316,.0058,.00066,.00093,.00032)
  switches(dashboard,a,light,metal,bakelite)
  const starter=ignition(dashboard,a,light,mat.badge,bakelite,cube)
  group.add(starter.assembly)
  // The inner windscreen reveal and both A-pillars are built on the
  // glass in greenhouse.py. Stop the door cap at the actual pillar.
  for(const side of [-1,1]){
    sweep(dashboard,pad,[[.676*side,.84,-.405],[.655*side,.839,-.29],[.651*side,.841,.09],[.654*side,.838,.31]],.027,25)
  }
  consolidate(dashboard)
  group.add(dashboard)

  const lever=shifter(body,original,bakelite,light)
  const shell=sightlines(original,bags)
  const image=views.target(rear.w,rear.h)
  image.isPlanar=true
  const face=new T.MeshBasicNodeMaterial({fog:false})
  face.receiverNode=float(-1)
  face.colorNode=texture(image.texture,uv().mul(-1).add(1)).rgb.mul(.86)
  const mirror=rearGlass(group,face,{black:bakelite,chrome:metal,rubber:pad})
  const view=new T.PerspectiveCamera(rear.fov,rear.w/rear.h,rear.near,41000)
  const roundImage=views.target(side.w,side.h)
  roundImage.isPlanar=true
  const glass=new T.MeshBasicNodeMaterial({fog:false})
  glass.receiverNode=float(-2)
  const circle=uv().sub(.5)
  const edge=circle.length()
  const angle=circle.mul(edge.mul(edge).mul(-.342).add(.948)).add(.5)
  glass.colorNode=texture(roundImage.texture,angle.mul(-1).add(1)).rgb
    .mul(vec3(.751,.813,.825)).add(edge.smoothstep(.39,.5).mul(.068))
  const left=piece(group,new T.CircleGeometry(.0491,48),glass,...side.face.toArray())
  left.rotation.set(-Math.asin(side.normal.y),Math.atan2(side.normal.x,side.normal.z),0,'YXZ')
  left.castShadow=false
  const wing=new T.PerspectiveCamera(side.fov,side.w/side.h,side.near,41000)
  const dir=new T.Vector3()
  function aimMirror(renderer,index){
    shell.mirror(index)
    const lens=index?wing:view,settings=index?side:rear
    lens.position.fromArray(settings.eye).applyMatrix4(body.matrixWorld)
    lens.lookAt(dir.fromArray(settings.aim).applyMatrix4(body.matrixWorld))
    lens.updateMatrixWorld(true)
    renderer.setRenderTarget(index?roundImage:image)
    return lens
  }
  return {group,mount,wheel,lever,mirror,image,left,roundImage,view,shell,update(state){
    const on=!!state.cockpit
    group.visible=on;oldWheel.visible=!on;mirrorGlass.visible=!on
    finishes.inside.value=on?1:0
    lever.update(state)
    light.open.value=state.open?1:0
    if(!on)return
    dials.update(state)
    wheel.rotation.z=state.wheel||0
    // A sixth click carries the pointer past the printed frequency scale.
    tuner.position.x=state.station==null?.057:.009+state.station*.0165
    lining.visible=!state.open
    handset.update(state)
    starter.update(state)
  },reflect(renderer,scene,drawWing=true,drawRear=true){
    if(!group.visible)return
    group.visible=false
    body.updateWorldMatrix(true,false)
    try{
      views.draw(()=>{
        if(drawRear)renderer.render(scene,aimMirror(renderer,0))
        if(drawWing)renderer.render(scene,aimMirror(renderer,1))
      })
    }finally{
      shell.restore()
      group.visible=true
    }
  },handset,captureLock:starter.capture}
}
