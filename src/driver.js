import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three/webgpu'
import {wgslFn,Fn,attribute,uniform,varying,cubeTexture,reflectVector,vec3,vec4,texture,uv,
  positionGeometry,normalGeometry,normalLocal,normalMap,positionView,vec2} from 'three/tsl'
import {gripPose,armShader,armSlots,hub,fingerWeights} from './grip.js'
import {propGrip} from './intro/grasp.js'
import {cabinLight} from './cabin-light.js'

const arm=wgslFn(armShader)

// Keep the perforations, sleeve ribs and folded seams in the rest pose
// so that small features follow the moving fabric, including its normals.
const textile=wgslFn(`
fn hideAndCotton(p:vec3f,base:vec3f,seam:vec3f,knit:vec3f,arm:vec3f,hand:vec3f,leather:f32)->vec4f{
  // Project the perforation dies from the three palm axes. A single
  // projection makes a row of long slits on the outside of the thumb.
  let local=hand*223.;
  let dx=dpdx(hand);let dy=dpdy(hand);
  let normal=abs(normalize(cross(dx,dy)+vec3f(1.e-16)));
  let weight=pow(normal,vec3f(7.));
  let u=fract(local.yzx+.5*floor(local.zxy))-.5;
  let v=fract(local.zxy)-.5;
  let radial=sqrt(u*u+v*v);
  let film=1.-smoothstep(.194,.667,max(length(dx),length(dy))*223.);
  let clip=1.-smoothstep(vec3f(.095),vec3f(.179),radial);
  let inset=dot(clip,weight)/max(.001,dot(weight,vec3f(1.)));
  let cuffLine=hand.x+.085*hand.y+.0022*sin(109.*hand.y);
  let welt=(1.-smoothstep(.0005,.0022,abs(cuffLine)))*smoothstep(-.028,-.018,arm.z);
  let back=(1.-smoothstep(-.012,.001,hand.z))*smoothstep(.012,.023,hand.x)*(1.-smoothstep(.069,.082,hand.x));
  let stripes=abs(fract((hand.y+.006)/(max(.012,hand.x*.092+.019)))-.5);
  let dart=back*(1.-smoothstep(.027,.084,stripes))*(1.-smoothstep(.032,.048,abs(hand.y)));
  let rope=1.-smoothstep(.11,.42,abs(fract(331.*hand.x)-.5));
  let seamLine=max(dart,welt);
  let threadInHide=dart*rope+welt*smoothstep(-.3,.41,sin(2051.*hand.y));
  let hole=inset*film*(1.-seamLine)*smoothstep(.007,.013,cuffLine);
  let grain=clamp(.956+.766*(seam.g-.49)+.67*(seam.r-.51),.563,1.58);
  let glove=vec3f(.131,.044,.013)*grain*(.91+.57*(knit.r-.56))*(1.-.674*hole)*(1.-.48*seamLine+.875*threadInHide);
  let peel=.000124*(seam.g+seam.r-1.)-.000211*hole-.00025*seamLine+.000223*threadInHide;

  let angle=atan2(arm.y,arm.x+.00001);
  let armWeight=(1.-smoothstep(.07,.105,length(arm.xy)))*smoothstep(-.235,-.145,arm.z);
  let d=arm.z+.002*sin(angle*3.)+.001*sin(angle*5.);
  let cuff=armWeight*smoothstep(-.052,-.05,d);
  let rib=.5+.5*cos(76.*angle);
  let hem=1.-smoothstep(.0009,.0021,abs(d+.051));
  let thread=(1.-smoothstep(.00025,.00061,abs(d+.0543)))*smoothstep(-.94,-.4,cos(65.*angle));
  let crease=.62*sin(173.*d+3.1*sin(angle*2.)+.92*knit.g)+.38*sin(259.*d+1.41*sin(angle*3.));
  let relief=.00069*crease*(1.-cuff)+.00016*rib*cuff-.00045*hem+.00018*thread;
  let warp=sin(p.y*3105.-1312.*p.x)*sin(1183.*p.y+3098.*p.z);
  let cloth=.89+.145*crease*armWeight+.173*warp+.73*(knit.g-.53)+.55*(seam.r-.5);
  let coat=vec3f(.035,.033,.027)*cloth*(.16+9.18*base.g)*(1.-cuff*(.37-.28*rib))*(1.+armWeight*(thread*.92-.43*hem));
  return vec4f(mix(coat,glove,leather),mix(relief*armWeight+.000023*warp,peel,leather));
}`)
const folds=wgslFn(`
fn sleeveNormal(n:vec3f,p:vec3f,height:f32)->vec3f{
  let u=dpdx(p); let v=dpdy(p);
  let a=cross(v,n); let b=cross(n,u);
  let det=dot(u,a);
  let slope=(a*dpdx(height)+b*dpdy(height))*sign(det)/max(abs(det),1.e-8);
  return normalize(n-slope*min(.77,.37/max(length(slope),.001)));
}`)

function sleeveFrame([,e,h]){
  const wrist=new T.Vector3(...h),z=wrist.clone().sub(new T.Vector3(...e)).normalize()
  const x=new T.Vector3(1,0,0).cross(z).normalize(),y=z.clone().cross(x)
  return uniform(new T.Matrix4().makeBasis(x,y,z).setPosition(wrist).invert())
}

// Laminated amber sun lenses and a narrow tortoiseshell frame, attached to
// the same pivot as the driver's head. Distances are in metres.
function shades(look,cube){
  const rims=[],glass=[]
  function tube(points,width,closed=false){
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),closed)
    rims.push(new T.TubeGeometry(path,closed?48:19,width,7,closed))
  }
  for(let s of [-1,1]){
    const P=[],ix=[],N=48
    const curve=(t,k)=>{
      const u=Math.cos(t),v=Math.sin(t)
      const x=(.036+.0271*u*k*(1.+.127*v))*s
      const y=.144+(.0209-.0028*v)*k*v*(1.-.117*u)
      return [x,y,.0981-.0143*u*k-.0052*(u*u+v*v)*k*k+.129*(y-.144)]
    }
    const edge=[]
    for(let i=0;i<5;i++){
      for(let j=0;j<N;j++){
        const p=curve(j*2*Math.PI/N,(i+.001)/4)
        P.push(...p)
        if(i===4)edge.push(p)
        if(i>0){
          const a=i*N+j,b=i*N+(j+1)%N
          ix.push(a,b,a-N,a-N,b,b-N)
        }
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(P,3))
    g.setIndex(ix)
    g.computeVertexNormals()
    glass.push(g)
    tube(edge,.00251,true)
    tube([[s*.058,.156,.086],[s*.065,.155,.078],[s*.073,.152,.035],[s*.075,.144,-.012],[s*.077,.127,-.029]],.00247)
  }
  tube([[-.01,.152,.108],[-.004,.155,.106],[.004,.155,.106],[.01,.152,.108]],.00236)
  tube([[-.016,.162,.102],[0,.164,.105],[.016,.162,.102]],.00162)
  const acetate=new T.MeshStandardMaterial({color:0x26160b,roughness:.29})
  const lens=new T.MeshBasicNodeMaterial({side:T.DoubleSide})
  lens.colorNode=cubeTexture(cube,reflectVector,1.24).rgb.mul(.034).add(vec3(.007,.005,.003))
  const frame=new T.Mesh(mergeGeometries(rims),acetate)
  frame.castShadow=frame.receiveShadow=true
  look.add(frame,new T.Mesh(mergeGeometries(glass),lens))
}

// Three position and normal deltas share two vertex buffers, including
// the per-pose occlusion changes in the fourth normal component.
function fingerAttributes(geometry,normal){
  const names=['_hold','_reach','_pinch'].map(n=>normal?n+'n':n)
  const total=geometry.attributes.position.count
  const ArrayType=normal?Int8Array:Int16Array
  const interleaved=new T.InterleavedBuffer(new ArrayType(total*12),12)
  return names.map((name,j)=>{
    const old=geometry.getAttribute(name)
    const packed=new T.InterleavedBufferAttribute(interleaved,4,j*4,true)
    for(let i=0;i<total;i++)packed.setXYZW(i,old.getX(i),old.getY(i),old.getZ(i),old.getW(i))
    geometry.setAttribute(name,packed)
    return attribute(name,'vec4')
  })
}

export function driver(a,body,original,cube){
  const passenger=new T.Group()
  body.add(passenger)
  const jacket=a.coat.getObjectByName('Coat')
  const top=a.portrait
  const inside=uniform(0)
  const pose=Array.from({length:armSlots},()=>new T.Matrix4())
  fingerWeights(jacket)
  jacket.geometry.userData.armPose=pose
  const current=pose.map(m=>uniform(m)),previous=pose.map(m=>uniform(m.clone()))
  const look=new T.Group()
  look.position.set(-.333,.982,.211)
  top.position.set(0,-.014,0)
  top.rotation.y=Math.PI
  look.add(top)
  passenger.add(jacket,look)
  const turn=gripPose(jacket),hold=propGrip(jacket)
  const local=uniform(new T.Vector4(...jacket.position,jacket.scale.x))
  const old=jacket.material
  const coat=new T.MeshStandardNodeMaterial({side:T.DoubleSide})
  const weight=attribute('_arm','vec4')
  const positionDeltas=fingerAttributes(jacket.geometry,false)
  const normalDeltas=fingerAttributes(jacket.geometry,true)
  const extent=jacket.userData.fingerRange/jacket.scale.x
  const flex=uniform(new T.Vector3()),lastFlex=uniform(new T.Vector3())
  jacket.geometry.userData.flex=flex.value
  jacket.geometry.userData.extent=extent
  const blend=([a,b,c],w)=>a.mul(w.x).add(b.mul(w.y)).add(c.mul(w.z))
  const fingers=amount=>positionGeometry.add(blend(positionDeltas,amount).xyz.mul(extent))
  const detail=blend(normalDeltas,flex)
  coat.positionNode=Fn(()=>{
    normalLocal.assign(arm(vec4(normalGeometry.add(detail.xyz.mul(2)),0),weight,...current).normalize())
    return arm(vec4(fingers(flex),1),weight,...current)
  })()
  coat.lastPoseNode=arm(vec4(fingers(lastFlex),1),weight,...previous)
  const rest=positionGeometry.mul(local.w).add(local.xyz)
  coat.maskNode=inside.lessThan(.5).or(varying(weight.xyz.dot(vec3(1))).greaterThan(.19)).or(varying(rest.y).lessThan(.916))
  const [left,right]=jacket.userData.arms.map(sleeveFrame)
  const sleeve=varying(weight.w.lessThan(.5).select(left.mul(vec4(rest,1)),right.mul(vec4(rest,1))).xyz)
  const point=varying(rest)
  // Each palm has a slightly different grip angle. Reverse the normal
  // axis on the right so the stitching appears on the back of both.
  const palms=[jacket.userData.leftPalm,jacket.userData.rightPalm].map((basis,i)=>{
    const wrist=new T.Vector3(...jacket.userData.arms[i][2])
    const frame=new T.Matrix4().compose(wrist,new T.Quaternion(...basis),new T.Vector3(1,1,i?-1:1))
    return uniform(frame.invert()).mul(vec4(rest,1))
  })
  const hand=varying(weight.w.lessThan(.5).select(...palms).xyz)
  const projection=point.xy.add(point.z.mul(.84))
  const dyed=texture(old.map,uv()).rgb
  // The source atlas repeats brown dye on the seat of the trousers.
  // Only hand-weighted vertices receive perforations, seams and polish.
  const gloves=dyed.r.sub(dyed.g.mul(.61)).smoothstep(.07,.291).mul(varying(weight.z).smoothstep(.03,.62))
  const fabric=textile(point,dyed,texture(a.hide,projection.mul(5.1)).rgb,
    texture(a.grass,projection.mul(1.26)).rgb,sleeve,hand,gloves).toVar()
  // WebGPU accepts normalised eight-bit data in pairs or fours.
  const packed=jacket.geometry.getAttribute('_cavity')
  const sky=Float32Array.from({length:packed.count},(_,i)=>packed.getX(i))
  jacket.geometry.setAttribute('_cavity',new T.BufferAttribute(sky,1))
  const light=varying(attribute('_cavity','float').add(detail.w).clamp())
  coat.aoNode=light
  coat.colorNode=fabric.rgb.mul(light.mul(.44).add(.56))
  coat.roughnessNode=dyed.r.smoothstep(.07,.48).mul(-.237).add(.861).add(light.oneMinus().mul(.15))
  const skylight=cabinLight(body,cube)
  coat.emissiveNode=skylight.polish(5.4,.0031,.019).mul(gloves).mul(inside).mul(light)
  coat.normalNode=folds(normalMap(texture(old.normalMap),vec2(.52)),positionView,fabric.a)
  jacket.material=coat
  jacket.castShadow=jacket.receiveShadow=true
  top.traverse(m=>{
    if(!m.isMesh)return
    m.material.color.setRGB(.719,.653,.605)
    m.material.side=T.FrontSide
    m.castShadow=m.receiveShadow=true
  })
  shades(top,cube)
  const shaft=new T.Group(),wheel=original.getObjectByName('steering')
  shaft.position.copy(hub)
  original.add(shaft)
  wheel.position.sub(hub)
  shaft.add(wheel)
  function savePose(){
    lastFlex.value.copy(flex.value)
    for(let i=0;i<pose.length;i++)previous[i].value.copy(pose[i])
  }
  return {look,jacket,passenger,savePose,reaching:false,update(v){
    const wheel=v.wheel||0
    this.reaching=v.cockpit&&v.shift<1
    turn(pose,shaft.quaternion,wheel,v.cockpit,v)
    const left=v.intro?.leftHand
    if(left){
      hold(pose,left,wheel)
      flex.value.copy(left.flex)
    }else flex.value.setScalar(0)
    look.visible=!v.cockpit
    inside.value=v.cockpit?1:0
    skylight.open.value=v.open?1:0
    look.rotation.set(-.039-(v.nod||0)*.49,.029+.159*wheel+.018*Math.sin(v.s*.047),.009-.34*(v.roll||0),'YXZ')
  }}
}
