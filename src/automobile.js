import {wheelAngle} from './steering.js'
import {stance,axleGeometry,wheelHubHeight} from './stance.js'
import dimensions from './coachwork.json' with {type:'json'}
import {claret,honey,ties,strap,edging} from './luggage.js'
import {beltHoles,buckleHeight,belting} from './belt.js'
import {deckCarrier} from './deck.js'
import {cameraPosition,cubeTexture,materialColor,mix,normalWorld,positionWorld,reflectVector,texture,vec3} from 'three/tsl'
import {driver} from './driver.js'
import {cabin} from './cabin.js'
import * as T from 'three/webgpu'
import {finishes} from './finish.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
const PI=Math.PI
function metal(color,metalness=.8,roughness=.26){
  return new T.MeshStandardMaterial({color,metalness,roughness})
}
export function piece(parent,geo,mat,x,y,z){
  const o=new T.Mesh(geo,mat)
  o.position.set(x,y,z)
  o.castShadow=o.receiveShadow=true
  parent.add(o)
  return o
}
// RoundedBoxGeometry expands a 5 x 5 grid on each of six faces into
// independent triangles. Restore that grid, keeping UV seams and split
// normals at face boundaries. The packing map is shared by every block.
const boxGrid=new T.BoxGeometry(1,1,1,5,5,5)
const boxCorner=new Uint16Array(boxGrid.attributes.position.count)
for(let i=0;i<boxGrid.index.count;i++)boxCorner[boxGrid.index.array[i]]=i
export function block(g,m,x,y,z,w,h,d,r=.003){
  const box=new RoundedBoxGeometry(w,h,d,2,r)
  for(const [name,attr] of Object.entries(box.attributes)){
    const dst=new T.BufferAttribute(new Float32Array(attr.itemSize*boxCorner.length),attr.itemSize)
    for(let i=0;i<boxCorner.length;i++)dst.copyAt(i,attr,boxCorner[i])
    box.setAttribute(name,dst)
  }
  box.setIndex(boxGrid.index.clone())
  return piece(g,box,m,x,y,z)
}
// Rear registration plate. Keep the legacy plate for the source car, but use a clean prototype mark on NorthRoad's hatchback.
export function numberPlate(flat=false,peugeot=false){
  const canvas=document.createElement('canvas')
  const scale=flat?1:4
  canvas.width=356*scale;canvas.height=122*scale
  const g=canvas.getContext('2d')
  g.scale(scale,scale)
  const dies=[
    'M19 27 V96 H50',
    'M65 27 L72 96 H74 L88 54 L101 96 H104 L112 27',
    'M139 42 L152 27 H155 V96 M142 96 H168',
    'M221 56 Q219 66 205 66 Q188 66 188 52 L188 39 Q188 26 201 26 L208 26 Q221 26 221 39 V83 Q221 97 208 97 H201 Q188 97 188 85',
    'M244 67 Q246 56 259 56 Q277 56 277 70 V83 Q277 97 263 97 L257 97 Q244 97 244 83 V39 Q244 26 257 26 H263 Q277 26 277 37',
    'M334 56 Q332 66 318 66 Q301 66 301 52 L301 39 Q301 26 314 26 H321 Q334 26 334 39 V83 Q334 97 321 97 H314 Q301 97 301 85'
  ].map(d=>new Path2D(d))
  g.fillStyle='#151513';g.fillRect(0,0,356,122)
  if(peugeot){
    g.fillStyle='#e7e5dc';g.fillRect(3,3,350,116)
    g.fillStyle='#15365e';g.fillRect(3,3,38,116)
    g.fillStyle='#f6f2dd';g.font='bold 15px Arial';g.textAlign='center'
    g.fillText('EU',22,69)
    g.fillStyle='#15191d';g.font='bold 58px Arial';g.fillText('NR 207',201,78)
    g.fillStyle='#777b7a';g.fillRect(52,91,277,2)
  }else{
    g.lineCap='square';g.lineJoin='round'
    for(const [ink,dx,dy,r] of [['#080706',.3,2,11.6],['#767269',.1,.3,10.2],['#e5e1cf',0,-.46,9.7]]){
    g.save();g.translate(dx,dy)
    g.lineWidth=r;g.strokeStyle=ink
    for(const p of dies)g.stroke(p)
    g.lineWidth=r*.296
    g.beginPath()
    if(g.roundRect)g.roundRect(3,3,350,116,5)
    else g.rect(3,3,350,116)
    g.stroke()
    g.restore()
    }
    for(const x of [83,273])for(const y of [13,109]){
    g.beginPath();g.arc(x,y,3.56,0,PI*2);g.fillStyle='#958a77';g.fill()
    g.lineWidth=1.24;g.strokeStyle='#272523';g.stroke()
    g.fillStyle='#272523';g.fillRect(x-2,y-.52,4,1.04)
    }
  }
  const map=new T.CanvasTexture(canvas)
  if(flat)return map
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const press=document.createElement('canvas')
  press.width=canvas.width;press.height=canvas.height
  const relief=press.getContext('2d')
  relief.filter='blur(3px)'
  relief.drawImage(canvas,0,0)
  return new T.MeshStandardMaterial({map,roughness:.462,metalness:.175,bumpMap:new T.CanvasTexture(press),bumpScale:.00167})
}
export function consolidate(g){
  const groups=new Map()
  g.traverse(o=>{
    if(!o.isMesh)return
    if(!groups.has(o.material))groups.set(o.material,[])
    groups.get(o.material).push(o)
  })
  g.updateMatrixWorld()
  const inverse=g.matrixWorld.clone().invert()
  const transform=new T.Matrix4()
  for(const [m,batch] of groups) {
    if(batch.length<2)continue
    const geo=batch.map(o=>{
      const geom=new T.BufferGeometry().copy(o.geometry)
      if(!geom.index)geom.setIndex(Array.from({length:geom.attributes.position.count},(_,i)=>i))
      geom.applyMatrix4(transform.multiplyMatrices(inverse,o.matrixWorld))
      o.removeFromParent()
      return geom
    })
    piece(g,mergeGeometries(geo),m,0,0,0)
  }
}
export function sweep(group,material,points,r=.008,n=12,loop=false){
  const rail=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),loop)
  piece(group,new T.TubeGeometry(rail,n,r,9,loop),material,0,0,0)
}
export function luggage(body,a,{rail:trim,brass,oak},cube){
  const rack=new T.Group(), bags=new T.Group()
  body.add(rack,bags)
  // Four gutter clamps on the windscreen surround and steel hoop.
  const leather=metal(0x703318,.01,.538), thread=metal(0xb1885e,.06,.68),welt=metal(0x422014,.01,.612)
  const rubber=metal(0x151516,.01,.84)
  leather.normalMap=a.hide
  for(const side of [-1,1]){
    // The front foot is shorter and lower than the rear. Rake the
    // rubber along the curved lands, with a few mm of compression.
    for(const {x:land,y,z,depth} of dimensions.rackFeet){
      const x=side*land
      const boot=block(rack,rubber,x,y,z,.060,.025,depth,.006)
      boot.rotation.z=-side*.57
      sweep(rack,trim,[[x,y-.006,z],[x,1.289,z],[side*.514,1.349,z],[side*.495,1.351,z]],.012)
      block(rack,trim,x+side*.026,y-.018,z,.013,.041,depth*.83,.005)
      piece(rack,new T.SphereGeometry(.008,8,6),brass,x+side*.033,y-.013,z)
    }
    for(const z of [-.015,.619])block(rack,trim,side*.487,1.384,z,.014,.081,.021,.005)
    sweep(rack,trim,[[side*.491,1.355,-.082],[side*.491,1.35,.325],[side*.491,1.355,.684]],.009)
  }
  for(const z of [-.067,.664]){
    sweep(rack,trim,[[-.525,1.349,z],[0,1.352,z],[.525,1.349,z]],.012)
  }
  for(let i=-5;i<=5;i++){
    const x=i*.084
    block(rack,oak,x,1.367,.299,.064,.014,.739,.004)
    for(const z of [-.05,.648]){
      const head=piece(rack,new T.SphereGeometry(.0046,9,5),brass,x,1.374,z)
      head.scale.y=.3
    }
  }
  // Thin rubber runners take the weight off the metal feet.
  for(const z of [.086,.514])block(rack,rubber,-.006,1.3754,z,.81,.0038,.052,.0015)
  // One continuous round tube with gently rolled returns, rather than
  // exposed rectangular ends.
  sweep(rack,trim,[[-.45,1.417,-.055],[-.48,1.415,-.046],[-.489,1.415,-.016],
    [-.489,1.415,.614],[-.48,1.415,.642],[-.45,1.414,.65],[.45,1.414,.65],
    [.48,1.415,.642],[.489,1.415,.614],[.489,1.415,-.016],[.48,1.415,-.046],[.45,1.417,-.055]],.008,96,true)

  const details=new T.Group()
  bags.add(details)
  function bag(model,load){
    const {width:w,height:h,depth:d,x,y,z,yaw}=load
    const upper=load===honey
    model.rotation.y=PI*.5
    const b=new T.Box3().setFromObject(model),v=b.getSize(new T.Vector3()),c=b.getCenter(new T.Vector3())
    const mount=new T.Group(),resize=new T.Group()
    model.position.set(-c.x,-b.min.y,-c.z)
    resize.add(model)
    resize.scale.set(w/v.x,h/v.y,d/v.z)
    mount.position.set(x,y,z)
    mount.rotation.y=yaw
    mount.add(resize)
    bags.add(mount)
    const toned=new Map()
    model.traverse(m=>{
      if(!m.isMesh)return
      m.castShadow=m.receiveShadow=true
      const finish=m.material
      if(toned.has(finish)){
        m.material=toned.get(finish)
        return
      }
      finish.metalness=.115
      finish.roughness=.686
      finish.normalScale.set(1.29,1.29)
      if(cube&&finish.metalnessMap){
        // The claret scan distinguishes the plated corner guards from
        // leather in the blue channel of the metal/roughness atlas.
        const mask=texture(finish.metalnessMap).b.smoothstep(.31,.84)
        const plated=new T.MeshStandardNodeMaterial()
        plated.setValues({map:finish.map,normalMap:finish.normalMap,normalScale:finish.normalScale,
          roughnessMap:finish.roughnessMap,roughness:finish.roughness,side:finish.side})
        const kit=finish.name!=='Main'
        plated.color.copy(finish.color).multiplyScalar(upper?kit?1.76:1.42:1.95)
        plated.colorNode=upper?materialColor.rgb:materialColor.rgb.mul(mask.mul(-.694).add(1))
        plated.metalnessMap=finish.metalnessMap
        plated.metalness=upper?.115:.832
        const glint=cubeTexture(cube,reflectVector,upper?6.15:mix(6.39,3.41,mask)).rgb
        const neutral=glint.dot(vec3(.213,.715,.072))
        // Burnished hide has a broad dyed reflection even with the
        // sun behind the case. Keep the wrinkles through this sheen.
        const broad=glint.mul(.24).add(neutral.mul(.76)).div(neutral.mul(1.48).add(.71))
        if(upper){
          // Beeswax along the rolled edges catches the sky. The
          // darker belt and handle have a tighter grazing return.
          const facing=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().saturate()
          const grazing=facing.oneMinus().pow(kit?3:2)
          const stain=materialColor.rgb.mul(.317).add(vec3(.019,.009,.004))
          const polish=grazing.mul(kit?1.34:.871).add(kit?.419:1)
          const sheen=neutral.smoothstep(.092,.54).mul(-.181).add(.436)
          plated.emissiveNode=broad.mul(stain).mul(polish).mul(sheen)
        }else{
          const guards=mix(glint,vec3(neutral),.526).mul(vec3(.256,.214,.166))
          const stain=materialColor.rgb.mul(.478).add(vec3(.021,.012,.008))
          plated.emissiveNode=mix(broad.mul(stain),guards,mask)
        }
        m.material=plated
      }else finish.color.multiplyScalar(upper?finish.name==='Main'?1.42:1.76:1.95)
      toned.set(finish,m.material)
    })
    // Keep the trim in the same local frame as the scan. A cord along
    // each join, rolled edges, waxed-thread stitches and domed rivets.
    const cord=new T.Group()
    mount.add(cord)
    for(const section of [load.base,load.lip,load.lid]){
      sweep(cord,welt,edging(load,section),.00316,125,true)
    }
    for(const side of [-1,1])for(const sign of [-1,1]){
      const px=sign*(load.base[0]-.044)
      const pz=load.centre+side*(load.base[1]-.002)
      const length=load.lip[2]-.007
      block(cord,leather,px,length*.5+.004,pz,.034,length,.011,.004)
      for(const edge of [-1,1])for(let i=0;i<8;i++){
        const y=.018+i*(length-.025)/7
        piece(cord,new T.BoxGeometry(.00141,.0067,.0012),thread,px+edge*.012,y,pz+side*.00552)
      }
      for(const y of [.022,length-.01]){
        piece(cord,new T.SphereGeometry(.0043,9,6),brass,px,y,pz+side*.005)
      }
    }
  }
  bag(a.claret,claret)
  bag(a.honey,honey)
  // The leather strip follows the case profile. Tangents on the
  // curved ends turn the grain and the two burnished edges with it.
  for(const x of ties)for(const side of [-1,1]){
    const {points,line}=strap(x,side)
    const rail=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    const {strip,rolled,eyes}=belting(rail,side)
    leather.side=T.DoubleSide
    piece(details,strip,leather,0,0,0)
    for(const path of rolled)sweep(details,welt,path,.00216,86)
    const rim=[[.00361,-.00003],[.00314,.00019],[.00251,-.00046],[.00251,-.00146]]
    for(const {p,out} of eyes){
      const lip=new T.LatheGeometry(rim.map(([r,y])=>new T.Vector2(r,y)),16)
      const ring=piece(details,lip,welt,...p)
      ring.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),out)
      const backing=new T.CircleGeometry(.00261,16)
      const pore=piece(details,backing,rubber,...p.clone().addScaledVector(out,-.00132))
      pore.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),out)
    }
    // Buckle, cylindrical roller and prong. Mount the whole assembly
    // tangent to the strap, including the small rolled return below.
    const buckle=new T.Group()
    details.add(buckle)
    const y=buckleHeight
    buckle.position.set(x,y,line(y))
    buckle.rotation.x=Math.atan((line(y+.01)-line(y-.01))/.02)
    const sz=side*.0043
    sweep(buckle,brass,[[-.021,-.018,sz],[-.021,.016,sz],[-.019,.022,sz],[-.014,.024,sz],
      [.014,.024,sz],[.019,.022,sz],[.021,.016,sz],[.021,-.018,sz],[.015,-.021,sz],[-.015,-.021,sz]],.0031,48,true)
    sweep(buckle,brass,[[-.017,-.02,sz],[.017,-.02,sz]],.0046,2)
    sweep(buckle,brass,[[0,-.02,sz],[0,-.011,-sz],[0,-.003,-sz],[0,0,.26*sz],
      [0,.005,sz],[0,.012,sz],[0,.022,2*sz],[0,.029,sz*1.7]],.00191,24)
    block(buckle,leather,0,-.038,side*.002,.038,.011,.009,.0038)
    for(const y of beltHoles.slice(1)){
      const pz=line(y)+side*.0017
      for(const dir of [-1,1]){
        const end=x+dir*.013
        const tip=y+.009
        sweep(details,thread,[[end,y,pz],[end,tip,line(tip)+side*.0015]],.00064,2)
      }
    }
  }
  consolidate(rack)
  consolidate(bags)
  return {rack,bags}
}
// The two renderers share the real wheel pivots, contact geometry and suspension.
export function chassis(scene,original){
  const car=new T.Group(),body=new T.Group(),wheels=[],anchors={},radii=[]
  const preserveAuthoredHubs=!!original.userData.northroadPeugeot
  scene.add(car)
  car.add(body)
  body.add(original)
  for(const side of [-1,1])for(const d of [-1,1]){
    const steering=new T.Group(),pivot=new T.Group(),front=d<0
    const corner=(side<0?'L':'R')+(front?'F':'B')
    const wheel=original.getObjectByName('wheel'+corner)
    const upright=original.getObjectByName('upright'+corner)
    // Keep the pivot in the wheel node's original parent coordinate frame.
    // Reparenting to the outer chassis loses any nested GLB root transform.
    const wheelParent=wheel.parent
    const sourceAnchor=wheel.position.clone()
    const anchor=sourceAnchor.clone()
    // The supplied model is wider at the axles than the 207 factory track.
    // Calibrate the hubs to Peugeot's measured front/rear track dimensions.
    if(preserveAuthoredHubs){
      const targetTrack=front?1.474:1.469
      anchor.x=Math.sign(anchor.x)*targetTrack*.5
      // The GLB wheel markers are not centred in the body arches.
      // Fit the outer chassis side mesh: front arch centre z≈-1.165 m,
      // rear arch centre z≈1.415 m. Preserve each axle's own measured
      // centre instead of applying one guessed offset to both axles.
      anchor.z=front?-1.165:1.415
    }
    anchors[corner]=anchor
    // Measure the loaded tyre itself; the generic chassis radius is not
    // guaranteed to match a supplied vehicle's GLB dimensions.
    const bounds=new T.Box3().setFromObject(wheel)
    const size=bounds.getSize(new T.Vector3())
    radii.push(Math.max(size.y,size.z)*.5)
    steering.position.copy(anchor)
    wheel.position.set(0,0,0)
    upright.position.sub(sourceAnchor)
    pivot.add(wheel)
    steering.add(pivot,upright)
    wheelParent.add(steering)
    wheel.traverse(o=>{if(o.isMesh)o.userData.wheel=wheels.length})
    upright.traverse(o=>{if(o.isMesh)o.userData.upright=wheels.length})
    wheels.push({pivot,steering,front})
  }
  const radius=radii.reduce((sum,value)=>sum+value,0)/radii.length
  if(radii.some(value=>Math.abs(value-radius)>.015))throw new Error('Inconsistent imported tyre radii')
  const geometry=axleGeometry(anchors,radius)
  const contact=new T.Vector3()
  function position(state,r){
    const {s,offset=0,steer=0,roll=0,bob=0,nod=0}=state
    const plane=stance(r,offset,steer,geometry)
    car.position.set(r.x+offset,plane.base,(state.origin||0)-s)
    car.rotation.set(plane.pitch,plane.yaw,plane.bank,'YXZ')
    body.position.y=bob
    body.rotation.set(nod,0,roll)
    for(const {pivot,steering,front} of wheels){
      const {x,z}=steering.position
      contact.set(x,geometry.hub-geometry.tread,z).applyEuler(car.rotation)
      steering.position.y=wheelHubHeight(anchors[front?(steering.position.x<0?'LF':'RF'):(steering.position.x<0?'LB':'RB')].y,plane,contact,geometry,preserveAuthoredHubs)
      steering.rotation.y=front?wheelAngle(state.wheel||0,steering.position.x,geometry.wheelbase):0
      pivot.rotation.x=-(state.travel??s)/geometry.rollingRadius
    }
  }
  return {car,body,wheels,position}
}
export function automobile(scene,a,cube,light,views) {
  const {car,body,wheels,position}=chassis(scene,a.targa)
  const finish=finishes(a,cube,light,body.matrixWorld)
  const {mat,ivory,braking,beam}=finish
  const original=a.targa
  car.traverse(o=>{
    if(o.isMesh){
      const m=mat[o.material.name]
      if(!m)throw new Error('Unknown finish '+o.material.name)
      o.material=m
      o.receiveShadow=true;o.castShadow=!m.transparent
      if(m.transparent)o.renderOrder=14
    }
  })
  // Black enamel plate with a fine pressed surround.
  const isPeugeot=!!original.userData.northroadPeugeot
  const plate=numberPlate(false,isPeugeot)
  for(const [z,y] of [[2.024,.456],[-1.988,.256]]){
    block(body,mat.rail,0,y,z,.361,.127,.012,.005)
    const mesh=piece(body,new T.PlaneGeometry(.356,.122),plate,0,y,z+.0068*Math.sign(z))
    if(z<0)mesh.rotation.y=PI
  }
  const panel=original.getObjectByName('panel')
  const {rack,bags}=luggage(body,a,mat,cube)
  const deck=deckCarrier(mat,a.hide)
  deck.visible=false
  body.add(deck)
  const dash=cabin(a,body,original,cube,finish,bags,light.sampleBias,views)
  const occupant=driver(a,body,original,cube)
  // One membership list for both motion vectors and the car's shadow.
  // The optional passengers can join after the driving view is compiled.
  const coachwork=new WeakSet()
  car.traverse(o=>coachwork.add(o))
  return {car,body,dash,occupant,coachwork,paintColor:ivory,wheels,bags,rack,deck,panel,update(state,r){
    const {s,nod=0}=state
    position(state,r)
    light.axle.value.copy(car.position)
    light.axes.value.set(Math.cos(car.rotation.y),Math.sin(car.rotation.y))
    light.grade.value.set(Math.cos(car.rotation.x+nod),Math.sin(car.rotation.x+nod))
    finish.livery(state)
    if(isPeugeot){
      // A fixed-roof hatchback has no removable Targa panel or roof rack.
      panel.visible=true
      rack.visible=false
      bags.visible=false
      deck.visible=false
    }else{
      panel.visible=rack.visible=bags.visible=!state.open
      deck.visible=!!state.open
    }
    dash.update(state)
    occupant.update(state)
    this.companions?.update(state)
    braking.value=state.brake||0
    const flash=state.visits?.beam||0
    beam.value=Math.max(state.lamps??r.lamps,flash)
    light.lamps.value=Math.max(beam.value,flash*2.8)
    bags.rotation.x=Math.sin(s*1.47)*.001
    bags.position.y=Math.sin(s*1.61)*.0012
  }}
}
