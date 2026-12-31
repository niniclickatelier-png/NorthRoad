import * as T from 'three/webgpu'
import {cameraPosition,cubeTexture,modelWorldMatrix,reflectVector,normalWorld,positionGeometry,positionWorld,uniform,uv,vec3,vec4} from 'three/tsl'
import {Shape,group,mesh,matte} from './shape.js'
import {frame,smooth,mix,TAU} from '../route.js'
import {normal as axis,lens} from '../headlamp.js'
import {flutes,socket} from '../finish.js'
import dimensions from '../coachwork.json' with {type:'json'}
import {stance,rollingRadius,hub} from '../stance.js'
import {panels} from '../intro/touring.js'

export function openTarga(packed){
  const result=[]
  let seal=false
  for(const {name,vertices,normals,indices} of panels(packed)){
    if(name==='top'){seal=true;continue}
    if(seal&&name==='rubber')continue
    const g=new T.BufferGeometry()
    const p=new T.BufferAttribute(vertices,3)
    g.setAttribute('position',p)
    g.setAttribute('normal',new T.BufferAttribute(normals,3))
    if(name==='windows'){
      const glass=[]
      for(let j=0;j<indices.length;j+=3){
        const tri=indices.subarray(j,j+3)
        if(tri.every(i=>p.getX(i)<-.53&&p.getZ(i)>-.10&&p.getZ(i)<.65)&&tri.some(i=>p.getZ(i)>.10))continue
        glass.push(...tri)
      }
      g.setIndex(glass)
    }else g.setIndex(new T.BufferAttribute(indices,1))
    result.push({name,geometry:g})
  }
  return result
}

const {sin,cos,PI}=Math
const polished=0xadb2aa
function tyres(car,mat){
  const pivots=[]
  // Rolled rim, a deep five-spoke centre and the round shoulder of a
  // tall-sidewall radial. The wheels spin on the visitor's own clock.
  const wheel=new Shape()
  wheel.loft('x',[
    [-.096,0,0,.206,.206],[-.085,0,0,.285,.285],[-.06,0,0,.319,.319],
    [.053,0,0,.319,.319],[.084,0,0,.297,.297],[.096,0,0,.256,.256],
    [.092,0,0,.212,.212],[.085,0,0,.204,.204]
  ],0x1e1f21,32,2,(p,u,t)=>p[4]=.36+.62*smooth(.24,.79,t))
  wheel.loft('x',[
    [-.068,0,0,.003,.003],[.014,0,0,.171,.171],[.078,0,0,.19,.19],
    [.092,0,0,.212,.212],[.098,0,0,.205,.205],[.092,0,0,.198,.198],[.058,0,0,.166,.166]
  ],polished,36,2)
  wheel.oval([.045,0,0],[.016,.18,.18],0x131418,null,12,26)
  wheel.oval([.088,0,0],[.015,.063,.063],polished)
  for(let i=0;i<5;i++){
    const a=i*TAU/5
    wheel.oval([.082,.107*cos(a),.107*sin(a)],[.019,.088,.033],polished,[a,0,-.23],10,6)
    wheel.oval([.101,.043*cos(a),.043*sin(a)],[.007,.009,.009],0x222327,null,7,5)
  }
  const g=wheel.geometry()
  for(const axle of [-1,1])for(const side of [-1,1]){
    const track=axle<0?dimensions.frontTrack:dimensions.rearTrack
    const pivot=group(car,side*track*.5,hub,axle*dimensions.wheelbase*.5)
    mesh(pivot,g,mat).rotation.y=side===1?0:PI
    pivots.push(pivot)
  }
  return pivots
}

function cabin(car,mat){
  const s=new Shape()
  // Squabs, dash top, inner door cards, rear bulkhead and the wheel.
  s.oval([0,.751,-.523],[.675,.092,.228],0x201c1a)
  s.oval([0,.73,.747],[.668,.122,.232],0x171613)
  for(const side of [-1,1]){
    s.oval([.322*side,.77,.422],[.224,.274,.083],0x312723,[-.186,0,0])
    s.oval([.654*side,.735,.039],[.061,.152,.74],0x191818)
    s.oval([.329*side,.464,.121],[.236,.14,.45],0x453c2c)
  }
  s.oval([0,.39,.11],[.784,.19,1.75],0x151413)
  const rim=[]
  for(let i=0;i<=32;i++){
    const a=i*TAU/32
    rim.push([.335+.195*cos(a),.793+.181*sin(a),-.171-.073*sin(a),.014])
  }
  s.tube(rim,0x231d1b)
  s.tube([[.16,.8,-.17,.018],[.35,.78,-.16,.037],[.52,.8,-.17,.018]],0x221d19)
  s.add(car,mat)
}

const up=new T.Vector3(0,1,0)
function driver(car,model,mat){
  // The cabin is mirrored as a unit at assembly. The head and glasses
  // share only immutable geometry with the other car's portrait.
  const head=group(car,.333,.968,.211)
  const face=model.clone()
  face.position.set(0,0,0)
  head.add(face)
  const fabric=0xf5d185,skin=0xe7a77c,cuff=0x624727
  const body=new Shape()
  body.oval([.333,.78,.22],[.197,.253,.123],fabric,[-.161,0,0])
  body.oval([.33,.966,.205],[.093,.074,.093],0xa36c49)
  body.oval([.33,.945,.197],[.125,.043,.107],cuff)
  body.tube([[.203,.884,.174,.069],[.109,.687,.062,.052],[.134,.758,-.063,.043],[.15,.812,-.145,.037]],fabric,13,4)
  body.oval([.154,.829,-.159],[.051,.055,.041],skin)
  body.add(car,mat)
  const shoulder=new T.Vector3(.49,.897,.17)
  const elbow=new T.Vector3(),wrist=new T.Vector3(),diff=new T.Vector3()
  const arm=new Shape().loft('y',[
    [-.046,0,0,.005,.005],[0,0,0,.075,.071],[.087,0,0,.064,.068],
    [.215,0,0,.057,.056],[.263,0,0,.061,.056],[.301,0,0,.016,.015]
  ],fabric).add(car,mat)
  const sleeve=new Shape().loft('y',[
    [-.028,0,0,.036,.041],[0,0,0,.059,.057],[.072,0,0,.057,.055],
    [.127,0,0,.046,.052],[.196,0,0,.044,.046],[.222,0,0,.041,.042],[.256,0,0,.029,.033]
  ],fabric,14,3,(p,u,v)=>{if(v>.78)p[3]=cuff})
  sleeve.oval([0,.245,0],[.035,.035,.028],skin)
  const fore=sleeve.add(car,mat)
  const palm=new Shape()
  palm.loft('y',[
    [-.018,0,0,.014,.028],[.025,0,0,.026,.042],[.064,0,0,.023,.049],
    [.091,0,0,.019,.046],[.104,0,0,.012,.036]
  ],skin)
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.022,height=[.171,.19,.20,.188][i]
    palm.tube([[x,.088,0,.012],[x*1.24,.126,.001,.0108],[x*1.72,height-.01,-.009,.0094],
      [x*1.77,height,-.012,.001]],skin)
  }
  palm.tube([[-.023,.049,0,.019],[-.049,.067,-.003,.014],[-.074,.109,-.019,.011],[-.08,.116,-.021,.002]],skin)
  const hand=palm.add(car,mat)
  const segment=(part,a,b,length)=>{
    diff.subVectors(b,a)
    part.position.copy(a)
    part.scale.y=diff.length()/length
    part.quaternion.setFromUnitVectors(up,diff.normalize())
  }
  return ({age,wave})=>{
    const swing=sin(age*8.7)*wave
    head.rotation.y=-.35*wave
    head.rotation.x=.069*wave*cos(age*6.6)
    elbow.set(.54+.236*smooth(.54,1,wave),.707+.242*smooth(0,.76,wave),.106)
    wrist.set(.51+.388*smooth(.15,.88,wave)+.082*swing,.851+.362*wave,.052-.195*(1-wave))
    segment(arm,shoulder,elbow,.264)
    segment(fore,elbow,wrist,.246)
    hand.position.copy(wrist)
    hand.rotation.set(-.72+.58*wave,-.32*wave,.28-.42*wave-.58*swing,'YXZ')
  }
}

function coach(cube){
  const metal=(color,roughness,metalness=.2)=>new T.MeshStandardNodeMaterial({color,roughness,metalness,side:T.DoubleSide})
  const sky=cubeTexture(cube,reflectVector,.68).rgb
  const edge=normalWorld.dot(reflectVector).abs().oneMinus().pow(4)
  const enamel=new T.MeshPhysicalNodeMaterial({color:0xc32210,roughness:.452,side:T.DoubleSide,
    specularIntensity:.37,clearcoat:.32,clearcoatRoughness:.224})
  enamel.emissiveNode=sky.mul(edge.mul(.22).add(.017))
  const rail=metal(0x9faaa9,.143,.85)
  rail.emissiveNode=sky.mul(.682)
  const glass=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true})
  glass.colorNode=sky.mul(.68).add(vec3(.017,.029,.033))
  glass.opacityNode=edge.mul(.52).add(.214)
  const rubber=metal(0x201e1e,.72,0),ruby=metal(0x9f0711,.21)
  return {ivory:enamel,windows:glass,chrome:rail,mirror:rail,steel:rail,rim:rail,prism:rail,reflector:ruby,
    black:rubber,grille:rubber,shut:rubber,rubber,disc:rubber,amber:metal(0xdf5407,.194),ruby}
}

function headlamps(car,cube){
  const beam=uniform(0)
  const face=new T.MeshBasicNodeMaterial()
  // Resolve both optical surfaces on one cap at passing distance.
  // The pressed glass and the shield follow the 912's own headlamps.
  const st=positionGeometry.xy.div(.107)
  const flute=flutes(st)
  const view=cameraPosition.sub(positionWorld).normalize()
  const axes=vec4(view,0).mul(modelWorldMatrix).xy
  const shield=socket(st,axes,flute.xy)
  const ray=reflectVector.add(modelWorldMatrix.mul(vec4(flute.xy,0,0)).xyz).normalize()
  const reflector=cubeTexture(cube,ray,.65).rgb
  const bulb=st.length().smoothstep(.04,.87).oneMinus().mul(1.72).add(.31)
  const silver=reflector.mul(.73).mul(flute.z).add(flute.w).mul(shield.x).add(shield.y.mul(.78))
  face.colorNode=silver.add(.028).add(vec3(1,.763,.426).mul(beam.mul(8.3)).mul(bulb))
  const flare=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending})
  const glow=uv().sub(.5).length().mul(-12.7).exp()
  flare.colorNode=vec3(1,.749,.466).mul(glow).mul(beam).mul(3.9)
  const discs=[]
  for(const side of [-1,1]){
    const mount=group(car,side*lens[0],lens[1],lens[2])
    mount.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),new T.Vector3(side*axis[0],axis[1],axis[2]))
    const bowl=mesh(mount,new T.SphereGeometry(.107,28,16),face,0,0,-.014)
    bowl.scale.set(.996,1.102,.253)
    const halo=mesh(mount,new T.PlaneGeometry(1,1),flare,0,0,.037)
    halo.renderOrder=8
    halo.castShadow=false
    discs.push(halo)
  }
  return other=>{
    beam.value=other.beam
    for(const light of discs){
      light.visible=other.beam>.004
      light.scale.setScalar(.78+Math.min(2.88,Math.abs(other.gap)*.037))
    }
  }
}

function registration(car){
  const canvas=document.createElement('canvas')
  canvas.width=384;canvas.height=128
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#191918';ctx.fillRect(0,0,384,128)
  ctx.strokeStyle=ctx.fillStyle='#f9eee0';ctx.lineWidth=6
  ctx.strokeRect(4,4,376,120)
  ctx.font='600 99px monospace';ctx.fillText('ER 911',13,98,360)
  const plate=new T.MeshStandardMaterial({map:new T.CanvasTexture(canvas),roughness:.41})
  plate.map.colorSpace=T.SRGBColorSpace
  mesh(car,new T.PlaneGeometry(.362,.12),plate,0,.28,-2.032).rotation.y=PI
  mesh(car,new T.PlaneGeometry(.362,.12),plate,0,.438,2.081)
}

export async function create({assets,cube,light}){
  const response=await fetch(new URL('../intro/touring.bin',import.meta.url))
  if(!response.ok)throw Error('Missing touring shell')
  const panels=openTarga(await response.arrayBuffer())
  const car=group(),mat=matte(.58)
  const finish=coach(cube.texture)
  for(const {name,geometry} of panels){
    if(name==='headlamp')continue
    const panel=mesh(car,geometry,finish[name])
    if(name==='windows'){
      panel.castShadow=false
      panel.renderOrder=6
    }
  }
  const wheels=tyres(car,mat)
  registration(car)
  // Left-hand drive puts the waving hand beside the open centre-line window.
  const interior=group(car)
  interior.scale.x=-1
  cabin(interior,mat)
  const wave=driver(interior,assets.portrait,mat)
  const flash=headlamps(car,cube.texture)
  const contact=light.visitor.value
  return {group:car,pose(other,state){
    const r=frame(other.s)
    const ground=stance(r,other.offset,PI)
    car.position.set(r.x+other.offset,ground.base,state.origin-other.s)
    car.rotation.set(ground.pitch,ground.yaw,ground.bank,'YXZ')
    contact.set(car.position.x,car.position.z,cos(ground.yaw),sin(ground.yaw))
    for(const pivot of wheels)pivot.rotation.x=-other.age*other.speed/rollingRadius
    wave(other)
    flash(other)
  },rest(){contact.set(0,0,0,0)}}
}
