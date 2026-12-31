import {mesh,group} from './shape.js'
import {TAU,frame,landY,clamp,smooth,mix,mod} from '../route.js'
import {sealHeight} from '../road-profile.js'
import {MeshBasicNodeMaterial,MeshStandardNodeMaterial,BufferAttribute,BufferGeometry,PlaneGeometry,Sphere,Vector3} from 'three/webgpu'
import {attribute,uv,wgslFn,positionGeometry,vec3} from 'three/tsl'
import {emboss} from '../trim.js'

const {sin,cos,abs,max,hypot,PI,atan2,sqrt}=Math

// Matted locks break into fine crimps. Sample in body space to keep
// the pattern attached during the walk, and filter as each lock falls
// below a pixel. No additional image download.
const lock=wgslFn(`
fn wool(p:vec3f)->vec2f{
  let d=max(length(dpdx(p)),length(dpdy(p)));
  var cell=p*vec3f(31.,23.,33.);
  var h=0.;
  var light=0.;
  var strength=1.;
  for(var k=0;k<3;k++){
    let a=cell+.34*sin(cell.zxy*3.4)+.16*sin(cell.yzx*6.7);
    let q=floor(a);
    let phase=fract(sin(dot(q,vec3f(132.7,51.7,76.54)))*139.71);
    let valley=length(fract(a)-.5);
    let ridge=sin(valley*18.+phase*1.8);
    let crown=smoothstep(.02,.76,valley);
    let weight=strength*(1.-smoothstep(.008,.052,d/strength));
    h+=weight*(.0015*ridge-.004*crown);
    light+=(.137*ridge+.186*(phase-.5)+.21*(.58-crown))*weight;
    cell=cell.yzx*2.42;
    strength*=.48;
  }
  return vec2f(h,1.+light);
}`)
function crimp(scale=1,strength=1){
  const m=new MeshStandardNodeMaterial({vertexColors:true,roughness:.98})
  const curls=lock(positionGeometry.mul(scale)).toVar()
  m.colorNode=vec3(curls.y.sub(1).mul(strength).add(1))
  m.normalNode=emboss(curls.x.mul(strength/scale))
  return m
}

function unpack({arrays:[position,color,normal,index],center,radius}){
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(position,3))
  g.setAttribute('color',new BufferAttribute(color,3))
  g.setAttribute('normal',new BufferAttribute(normal,3))
  g.setIndex(new BufferAttribute(index,1))
  g.boundingSphere=new Sphere(new Vector3().fromArray(center),radius)
  return g
}

function head(parts,mat,fleece){
  const root=group(),eyes=[],ears=[]
  mesh(root,unpack(parts.poll),fleece)
  for(let i=0;i<2;i++){
    const side=i*2-1
    const eye=group(root,-.106,.039,side*.075)
    eye.rotation.y=-side*.45
    mesh(eye,unpack(parts.eyes[i]),mat)
    eyes.push(eye)
    const ear=group(root,-.012,.068,side*.063)
    mesh(ear,unpack(parts.ears[i]),mat)
    ears.push(ear)
  }
  mesh(root,unpack(parts.face),mat)
  return {root,ears,eyes}
}

function articulate(parent,parts,mat,coat,leg){
  const [top,shin,foot]=parts.map((g,i)=>mesh(parent,g,i?mat:coat))
  const front=leg<2
  const side=leg%2?-1:1
  const x=front?-.315:.311,z=side*(front?.105:.116)
  const phase=[.0,.5,.71,.21][leg]
  return (cycle,stride,walking,torso,ground)=>{
    // A four-beat lateral walk. The hoof travels rearward at road
    // speed throughout stance, clearing the seal only during swing.
    const p=mod(cycle+phase,1),swing=clamp((p-.61)/.39)
    const dx=(p-.305-smooth(0,1,swing))*stride*walking+side*.021
    const lift=.091*sin(PI*swing)**2*walking
    const y=ground(x+dx,z)+lift
    const hip=torso+.476
    const dy=hip-y-.079
    const folded=sqrt(max(.00068,.226**2-(dx*dx+dy*dy)*.25))
    const bend=front?-.01-folded*.15-lift*.85:.016+folded*.39+lift*.47
    const midX=dx*.5+bend,midY=hip-dy*.5+bend*dx/dy
    top.position.set(x,hip,z)
    top.rotation.z=atan2(midX,hip-midY)
    top.scale.y=hypot(midX,hip-midY)/.228
    shin.position.set(x+midX,midY,z)
    shin.rotation.z=atan2(dx-midX,midY-y-.079)
    shin.scale.y=hypot(dx-midX,midY-y-.079)/.214
    foot.position.set(x+dx,y,z)
    foot.rotation.z=lift*4.1*cos(PI*swing)
    return foot.position
  }
}

// A hoof is about as wide as one texel on the 49 m shadow map. Fill
// the contact underneath it separately, tapering to zero as it lifts.
// Five small patches in a single mesh follow the crown of the road.
function contact(parent){
  const g=new PlaneGeometry(1,1,2,2)
  const {position,uv:st}=g.attributes
  const index=g.index.array
  const n=position.count,total=n*5
  const p=new BufferAttribute(new Float32Array(total*3),3)
  const weight=new BufferAttribute(new Float32Array(total),1)
  const xy=new BufferAttribute(new Float32Array(total*2),2)
  const indices=[]
  for(let i=0;i<5;i++){
    xy.array.set(st.array,i*st.array.length)
    for(const id of index)indices.push(i*n+id)
  }
  g.setAttribute('position',p)
  g.setAttribute('uv',xy)
  g.deleteAttribute('normal')
  g.setAttribute('contact',weight)
  g.setIndex(indices)
  const shade=new MeshBasicNodeMaterial({color:0x0c1016,transparent:true,depthWrite:false})
  const d=uv().sub(.5).length().mul(2)
  shade.opacityNode=d.smoothstep(0,1).oneMinus().pow(2).mul(attribute('contact','float'))
  const shadow=mesh(parent,g,shade)
  shadow.frustumCulled=shadow.castShadow=false
  return (ground,legs,offset)=>{
    shadow.visible=abs(offset)<4.21
    if(!shadow.visible)return
    for(let i=0;i<5;i++){
      const x=i?legs[i-1].x-.013:0,z=i?legs[i-1].z:0
      const lift=i?max(0,legs[i-1].y-ground(x,z)):0
      const a=i?.78*smooth(.083,0,lift):.295
      for(let j=0;j<n;j++){
        const u=x+position.getX(j)*(i?.304+lift:2.23)
        const v=z-position.getY(j)*(i?.217+lift:1.5)
        const k=n*i+j
        p.setXYZ(k,u,ground(u,v)+.004,v)
        weight.setX(k,a)
      }
    }
    p.needsUpdate=weight.needsUpdate=true
  }
}

function ewe(parent,mat,index,parts,coat,shapes){
  const root=group(parent),torso=group(root)
  mesh(torso,unpack(shapes.body),coat)
  const face=head(shapes,mat,coat)
  face.root.name='Ewe head'
  torso.add(face.root)
  const feet=contact(root)
  const legs=Array.from({length:4},(_,i)=>articulate(root,parts[+(i<2)],mat,coat,i))
  return (sheep,state)=>{
    const {x,s,size,phase,travel,look,rest}=sheep
    const r=frame(s),t=state.time+index*8
    const dx=Math.tan(r.yaw),dh=Math.tan(r.pitch)/cos(r.yaw)
    const ground=(along,across)=>{
      const q=x+(along-dx*across)*size
      if(abs(q)<3.62)return r.h+sealHeight(q)-across*size*dh
      return landY(s-across*size,q)
    }
    const base=ground(0,0)
    root.position.set(r.x+x,base,state.origin-s)
    root.scale.setScalar(size)
    const gait=1-rest,stride=.815,cycle=travel/(size*stride)+phase
    const step=sin(TAU*cycle)
    torso.position.y=.009*sin(t*3.1)*rest+gait*(.009+.014*sin(TAU*cycle*2))
    torso.rotation.x=.046*step*gait
    torso.rotation.z=.025*step*gait+clamp((ground(.32,0)-ground(-.32,0))/(.64*size),-.19,.19)
    const graze=rest*(1-look)*(.71+.21*sin(t*.75))
    const shoulder=-.447+.069*look
    face.root.position.set(shoulder,.768+.016*step*gait-.077*graze,.013+look*.114)
    // Sight the windscreen, which can be either side of the striper.
    const gaze=atan2(s-state.s,r.x+x+size*shoulder-frame(state.s).x-state.offset)
    face.root.rotation.set(.03*sin(t*2.8)+look*.104,
      mix(.09*sin(t*.85)+.052,gaze,look),
      .144+.058*sin(t*2.4)+graze*.74-look*.046,'YXZ')
    const blink=1-(1-look)*smooth(.092,.016,abs(mod(t,4.03)-2.91))
    for(let i=0;i<2;i++){
      const side=2*i-1,k=t+3*i
      const flick=max(0,cos(k*3))**21
      face.eyes[i].scale.y=max(.069,blink)
      face.ears[i].rotation.x=side*(.078-.376*look+.275*flick)
      face.ears[i].rotation.y=side*(.18+.126*sin(t*2.93)-.29*flick-.41*look)
    }
    const y=(dx,z)=>(ground(dx,z)-base)/size
    feet(y,legs.map(leg=>leg(cycle,stride,gait,torso.position.y,y)),x)
  }
}
export function assemble({legs,sheep}){
  const root=group(),mat=crimp(3.55,.39),coat=crimp()
  const parts=legs.map(list=>list.map(unpack))
  const animals=sheep.map((shapes,i)=>ewe(root,mat,i,parts,coat,shapes))
  return {group:root,pose(event,state){
    animals.forEach((pose,i)=>pose(event.sheep[i],state))
  }}
}

// Only a drive approaching a crossing starts this short-lived worker.
// The animation rig and GPU materials stay on the rendering thread.
export async function create(){
  const worker=new Worker(new URL('./flock.worker.js',import.meta.url),{type:'module'})
  try{
    const parts=await new Promise((resolve,reject)=>{
      worker.onmessage=event=>resolve(event.data)
      worker.onerror=worker.onmessageerror=reject
    })
    return assemble(parts)
  }finally{worker.terminate()}
}
