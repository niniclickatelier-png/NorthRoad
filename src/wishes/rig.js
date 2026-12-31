import {CatmullRomCurve3,Matrix4,Object3D,Vector3} from 'three/webgpu'
import {band,mix,smooth} from '../math.js'
import {group} from '../encounters/shape.js'
import {play} from './play.js'

const {PI,sin,cos,sqrt,abs}=Math
const centre=.324
const up=new Vector3(0,1,0),axis=new Vector3()

// Rigid pieces in joint space. Keep the same transforms for shadows,
// the exterior camera, free look and the previous exposure's motion.
function span(mesh,from,to,length){
  axis.subVectors(to,from)
  mesh.position.copy(from)
  mesh.scale.y=axis.length()/length
  mesh.quaternion.setFromUnitVectors(up,axis.normalize())
}

function arm(parent,fit,side){
  const shoulder=new Vector3(centre+side*.105,.844,.154)
  const upper=fit(parent,'upper','cloth')
  const lower=fit(parent,'lower','cloth')
  const palm=fit(parent,side<0?'leftHand':'rightHand','skin')
  const elbow=new Vector3(),wrist=new Vector3(),axis=new Vector3(),pole=new Vector3()
  return k=>{
    if(side<0){
      // Slip from under the puppy's chest round to the haunch as it
      // pivots. Keep the fingers tangent to the back of the fleece.
      const turn=band(.25,.404,.449,.641,k),lift=smooth(.46,.85,k)
      palm.position.set(.282+.08*k+.036*lift,.752+.054*k-.06*lift,-.092+.109*k+.03*turn)
      palm.rotation.set(.12+.19*k,-.87+.24*smooth(.11,.29,k)-.18*turn-.32*lift,
        1.08+1.81*lift,'YXZ')
    }else{
      palm.position.set(.447+.09*k+.013*sin(k*PI),.758+.113*k,-.06+.19*k)
      palm.rotation.set(.34+.27*k,.6-.84*k,-.88,'YXZ')
    }
    wrist.set(0,0,.022).applyQuaternion(palm.quaternion).add(palm.position)
    axis.subVectors(wrist,shoulder)
    const length=axis.length()
    axis.normalize()
    pole.set(side*.58,-1,.18)
    pole.addScaledVector(axis,-axis.dot(pole)).normalize()
    const along=(length*length+.172**2-.16**2)/(2*length)
    const reach=sqrt(Math.max(0,.172**2-along**2))
    elbow.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,reach)
    span(upper,shoulder,elbow,.172)
    span(lower,elbow,wrist,.16)
  }
}

function child(parent,fit,skin){
  const girl=group(parent)
  girl.name='Passenger'
  fit(girl,'outfit','cloth',centre)
  const child=fit(girl,'sofia')
  child.name='Sofia'
  const arms=[-1,1].map(side=>arm(girl,fit,side))
  const head=new Object3D()
  skin.pose[0].makeTranslation(centre,1.013,.154)
  function pose({time,t,lean,glance},{nod=0,roll=0}){
    const look=smooth(1.92,3.42,t)*smooth(17.85,15.7,t)
    // After a woof she turns to share the moment with the driver.
    const angle=mix(mix(1.19,.39,look)-1.13*lean,1.24,glance)+.069*sin(time*2.16)
    head.position.set(centre+.013*lean,1.013+.0025*sin(time*3.3),.154+.004*lean)
    head.rotation.set(.049-.159*look+.151*lean-.41*nod,angle,.052*cos(time*1.62)-.076*lean+.16*glance-roll*.62,'YXZ')
    head.updateMatrix()
    skin.pose[1].copy(head.matrix)
    const blink=time%9.31
    skin.blink.value=band(2.07,2.15,2.186,2.29,blink)+band(6.84,6.91,6.94,7.048,blink)
    for(const arm of arms)arm(lean)
  }
  return {girl,head,pose}
}

// Key the turn, rise and reach in body space. In particular, the nose
// must travel aft of the fixed vent before the head can clear the car.
const path=rows=>new CatmullRomCurve3(rows.map(p=>new Vector3(...p)),false,'catmullrom')
const nosePath=path([
  [.334,.878,-.092],[.376,.916,-.087],[.478,.988,-.016],
  [.596,1.048,.148],[.73,1.064,.163],[.765,1.061,.115]
])
const chestPath=path([
  [.365,.777,-.059],[.383,.801,-.048],[.435,.853,.002],
  [.502,.928,.079],[.539,.978,.13],[.583,.986,.126]
])

function foreleg(joints,s){
  const limb=joints[s<0?7:8],foot=joints[s<0?9:10]
  const shoulder=new Vector3(),wrist=new Vector3(),paw=new Object3D()
  const pad=new Vector3(.044*s,-.286,.05)
  const front=link(new Vector3(.044*s,-.158,.065),pad,.84)
  const sole=new Matrix4().makeTranslation(-pad.x,-pad.y,-pad.z)
  const step=path([
    [.35+s*.045,.703,-.135],[.365+s*.045,.714,-.134],[.432+s*.034,.794,-.102],
    [.527+s*.021,.918,.033+s*.055],[.63,.957,.144+s*.059],[.679,.895,.148+s*.061]
  ])
  return (chest,k)=>{
    const reach=smooth(.16,.75,k)
    shoulder.copy(chest)
    shoulder.x+=s*.046*(1-reach)
    shoulder.z+=s*.048*reach
    // One paw goes up first. They come to rest on the rubber seal,
    // just beyond the rounded inner shoulder of the door pressing.
    step.getPoint(k+.045*s*sin(k*PI),paw.position)
    paw.rotation.y=mix(.53,-1.57,reach)
    wrist.copy(paw.position)
    wrist.y+=.07*reach
    front(limb,shoulder,wrist,paw.rotation.y)
    paw.scale.set(.84,.9,.78)
    paw.updateMatrix()
    foot.multiplyMatrices(paw.matrix,sole)
  }
}

// A limb keeps its thickness as the two end points move apart. Set
// the roll from the across axis to prevent a flip as it passes vertical.
function link(a,b,radius){
  const x=new Vector3(),y=new Vector3(),z=new Vector3()
  function frame(out,from,to,angle,r){
    y.subVectors(to,from)
    x.set(cos(angle),0,-sin(angle))
    z.crossVectors(x,y).setLength(r)
    x.crossVectors(y,z).setLength(r)
    return out.makeBasis(x,y,z).setPosition(from)
  }
  const rest=frame(new Matrix4(),a,b,0,1).invert()
  return (out,from,to,angle)=>frame(out,from,to,angle,radius).multiply(rest)
}

function hinge(out,head,x,y,z){
  const joint=new Object3D()
  const origin=new Matrix4().makeTranslation(-x,-y,-z)
  joint.position.set(x,y,z)
  joint.applyPose=()=>{
    joint.updateMatrix()
    out.multiplyMatrices(head,joint.matrix).multiply(origin)
  }
  return joint
}

function doodle(parent,fit,skin){
  const dog=fit(parent,'labradoodle'),bones=skin.pose
  dog.name='Labradoodle'
  const head=new Object3D()
  const jaw=hinge(bones[4],bones[3],0,-.05,-.027)
  const ears=[-1,1].map((s,i)=>hinge(bones[5+i],bones[3],s*.057,.033,-.009))
  const tips=[-1,1].map((s,i)=>hinge(bones[11+i],bones[5+i],s*.077,-.016,-.009))
  const feet=[-1,1].map(side=>foreleg(bones,side))
  const rump=new Vector3(0,-.232,.19),chest=new Vector3(0,-.15,.068)
  const torso=link(rump,chest,.78)
  const neck=link(chest,new Vector3(),.77)
  const pelvis=new Matrix4().makeTranslation(0,.232,-.19)
  const haunch=new Object3D()
  haunch.scale.set(.75,.79,.67)
  const shoulder=new Vector3()
  function pose({lean:k,wind,time:t,age,call}){
    const reach=smooth(.18,1,k)
    const callOut=call?band(0,.042,.117,.26,age):0
    const bounce=.003*sin(t*4.17)+.007*callOut
    const wag=.11*sin(t*2.6)+.046*sin(t*5.9)
    // Look over, stand on the lap, then cross above the winding pane.
    // Come back along the same arc, clear of the fixed quarterlight.
    haunch.position.set(.389+.052*reach,.741+.096*reach,.009+.023*reach)
    haunch.rotation.set(.37*reach,.45-2.03*reach,0,'YXZ')
    chestPath.getPoint(k,shoulder)
    shoulder.y+=bounce
    nosePath.getPoint(k,head.position)
    head.position.y+=bounce+.006*sin(3*t)
    const turn=smooth(0,.49,k),forward=smooth(.68,1,k)
    const look=mix(1.46-.64*band(1.44,2.31,2.89,3.41,t%11),-1.34,turn)+.876*forward
    head.rotation.set(.147+.054*sin(2.4*t)+.123*callOut,look+wag,.061+.083*sin(t*1.58),'YXZ')
    head.updateMatrix()
    bones[3].copy(head.matrix)
    jaw.rotation.x=.047*sin(14*t)-.21*callOut
    jaw.applyPose()
    for(let i=0;i<ears.length;i++){
      const s=i*2-1
      // Air catches the pinna at the root. Independent ripples put the
      // tips out of phase, even during a steady section of Scenic Cruise.
      const gust=sin(19.1*t+1.7*s+.61*sin(4*t))+.37*sin(t*31+s)
      ears[i].rotation.set(-wind*(1.23+.417*gust),s*wind*.17,s*wind*(.49+.24*sin(21*t+s)))
      ears[i].applyPose()
      tips[i].rotation.x=wind*(.4*sin(19.1*t+1.7*s-1.12)+.195*cos(32*t+s)-.17)
      tips[i].applyPose()
    }
    haunch.updateMatrix()
    bones[0].multiplyMatrices(haunch.matrix,pelvis)
    torso(bones[1],haunch.position,shoulder,haunch.rotation.y)
    neck(bones[2],shoulder,head.position,mix(.77,-1.17,reach))
    for(const foot of feet)foot(shoulder,k)
    skin.updateNormals()
  }
  return {dog,head,jaw,ears,pose}
}

export function rig(root,fit,{sofia,labradoodle}){
  const girl=child(root,fit,sofia),puppy=doodle(root,fit,labradoodle)
  return {girl,puppy,savePose(){
    if(root.visible){sofia.save();labradoodle.save()}
  },pose(v){
    const pose=play(v)
    girl.pose(pose,v)
    puppy.pose(pose)
  }}
}
