import * as T from 'three/webgpu'
import {vec3,texture,positionGeometry} from 'three/tsl'
import {piece,block,sweep,consolidate} from './automobile.js'
import {basketweave} from './switches.js'
import {turned,vinyl,emboss,die} from './trim.js'

const {PI,sin,cos}=Math
// The padded vertical pull widens where it turns into the armrest.
// Sweep a varying elliptical section along the handle, including the
// flat return that fixes to the top of the door.
function pull(face,s,hide){
  const curve=new T.CatmullRomCurve3([
    [.051,.185,.017],[.049,.16,.039],[.044,.088,.06],
    [.035,.023,.071],[.041,-.007,.073],[.079,-.016,.074],[.112,-.02,.074]
  ].map(([x,y,z])=>new T.Vector3(s*x,y,z)))
  const n=38,k=16,shape=new T.TubeGeometry(curve,n,1,k)
  const p=shape.attributes.position,centre=new T.Vector3(),normal=new T.Vector3()
  for(let i=0;i<=n;i++){
    const t=i/n
    curve.getPointAt(t,centre)
    const heel=T.MathUtils.smoothstep(t,.51,.96)
    const flare=.0056*Math.pow(1-t,6)+heel*.009
    for(let j=0;j<=k;j++){
      const v=i*(k+1)+j
      normal.fromBufferAttribute(p,v).sub(centre)
      normal.multiplyScalar(.013+flare)
      normal.z*=.86+heel*.43
      normal.add(centre)
      p.setXYZ(v,...normal)
    }
  }
  shape.computeVertexNormals()
  piece(face,shape,hide,0,0,0)
}

function crank(face,s,{black,chrome,edge}){
  const mount=new T.Group()
  mount.position.set(s*-.163,.085,.008)
  mount.rotation.z=s>0?PI+1.21:-1.88
  face.add(mount)
  turned(mount,black,0,0,0,[[0,0],[23,0],[22.5,2.5],[20,4.3],[16,5],[0,5]])
  turned(mount,chrome,0,0,0,[[0,4],[18,4],[18.8,5],[18.8,7],[18,8],[0,8]])
  turned(mount,black,0,0,0,[[0,8],[17.6,8],[17.5,15],[16.4,17],[0,17]])
  const arm=new T.Shape()
  arm.moveTo(-.001,.0154)
  arm.bezierCurveTo(.021,.0154,.05,.009,.085,.0063)
  arm.lineTo(.092,.0063)
  arm.absarc(.092,0,.0063,PI/2,-PI/2,true)
  arm.bezierCurveTo(.052,-.009,.022,-.0154,-.001,-.0154)
  arm.absarc(-.001,0,.0154,-PI/2,-1.5*PI,true)
  arm.closePath()
  // A black moulding covers the entire face of the chrome lever, leaving
  // a bright rolled edge that catches the light from the quarter window.
  piece(mount,die(arm,.007,.00135),s<0?chrome:black,0,0,.012)
  const cap=die(arm,.0027,.00154).scale(.974,.908,1)
  piece(mount,cap,black,0,0,.0201)
  turned(mount,chrome,.092,0,.018,[[0,0],[8,0],[8.5,4],[5,5],[5,8],[0,8]],28)
  turned(mount,black,.092,0,.025,[[0,0],[11,0],[12,2],[12,4],[11.2,5],[11.8,7],
    [13.3,16],[12.5,19],[10.6,20],[5,20],[4,19],[0,19]],40)
  turned(mount,edge,.092,0,.044,[[0,0],[4,0],[4,1],[3.4,1.6],[0,1.7]],18)
}

// The two sides of the silver 1969 Targa are different. The driver
// closes the door with a low pull. The passenger's grip reaches up to
// the window rail. Both arm pads taper into the rear of the door.
function armrest(face,s,{hide,edge,black}){
  if(s>0)pull(face,s,hide)
  const front=s>0?.028:.071,end=.416
  const pad=block(face,hide,s*(front+end)/2,-.036,.055,end-front,.075,.09,.011)
  const p=pad.geometry.attributes.position
  for(let i=0;i<p.count;i++){
    const u=s*(pad.position.x+p.getX(i))
    const taper=T.MathUtils.smoothstep(u,.224,.446)
    p.setY(i,p.getY(i)*(1-.55*taper)-.016*taper)
    p.setZ(i,p.getZ(i)*(1-.38*taper)-.016*taper)
  }
  pad.geometry.computeVertexNormals()
  // Raised lip below the push lever and a finger recess ahead of it.
  const centre=front+.085
  block(face,edge,s*centre,-.036,.098,.131,.046,.008,.004)
  block(face,black,s*centre,-.036,.102,.126,.041,.005,.0024)
  block(face,hide,s*(centre+.017),-.036,.105,.084,.035,.009,.0037)
  for(let j=0;j<9;j++)block(face,edge,s*(centre+.017),-.048+j*.003,.109,.078,.001,.0014,.00046)
}

export function door(parent,s,trim){
  const {pad,hide,chrome,black,cord,edge,woven}=trim
  // XY is the face of the door card. +Z faces into the cabin.
  const face=new T.Group()
  face.position.set(s*.654,.606,0)
  face.rotation.y=-s*PI/2
  parent.add(face)
  block(face,pad,s*.011,0,.001,1.069,.46,.007,.0034)
  block(face,woven,s*.046,.051,.005,.778,.267,.006,.0027)
  for(const x of [-.343,.435])block(face,edge,s*x,.049,.008,.0024,.255,.003,.0011)
  block(face,hide,s*.071,.199,.012,.936,.058,.034,.016)
  block(face,edge,s*.039,.171,.017,.826,.0043,.008,.00195)
  const pin=new T.Group()
  pin.position.set(s*.049,.232,.002)
  pin.rotation.x=-PI/2
  face.add(pin)
  turned(pin,black,0,0,0,[[0,-5],[7,-5],[7,4],[4,5],[3.8,16],[5,17],[5,22],[4,23],[0,23]],20)
  crank(face,s,trim)
  armrest(face,s,trim)

  // A narrow plated rim separates the two folding map pockets
  // from the basketweave above them.
  for(const [x,w,z] of [[-.144,.317,.048],[.216,.378,.083]]){
    block(face,hide,s*x,-.145,z/2,w,.128,z,.014)
    block(face,black,s*x,-.102,z-.022,w-.018,.044,.041,.014)
    block(face,chrome,s*x,-.082,z,w-.008,.005,.006,.002)
    block(face,edge,s*x,-.091,z,w-.016,.0019,.002,.0008)
    for(let j=0;j<60;j++)block(face,cord,s*(x+(j-29.5)*w/64),-.094,z,.0031,.00079,.0007,.00031)
  }
  block(face,chrome,s*.019,-.142,.065,.007,.127,.037,.003)
  block(face,chrome,s*.039,-.099,.086,.027,.032,.004,.002)
}

function visor(parent,s,{pad,black,chrome,edge,cord}){
  const flap=new T.Group()
  parent.add(flap)
  flap.position.set(s*.271,1.242,.014)
  flap.rotation.set(PI*.5-.093,0,0)
  flap.rotateY(.065*s)
  block(flap,pad,0,0,0,.389,.154,.016,.008)
  const pipe=[]
  for(const [x,y,start] of [[.17,.052,0],[-.17,.052,1],[-.17,-.052,2],[.17,-.052,3]]){
    for(let j=0;j<7;j++){
      const a=(start+j/6)*PI*.5
      pipe.push([x+.021*cos(a),y+.021*sin(a),.0076])
    }
  }
  sweep(flap,edge,pipe,.0011,85,true)
  for(let j=0;j<66;j++)block(flap,cord,j*.0051-.166,.068,.00804,.0038,.00081,.0006,.000268)
  // Chromed pivot pins are fixed to the header, so the shades stay
  // on the car when its roof panel is lifted off.
  for(const side of [-1,1]){
    const x=s*.177*side
    block(flap,black,x,-.079,-.001,.034,.025,.029,.005)
    piece(flap,new T.CylinderGeometry(.0049,.0049,.072,18),chrome,x,-.074,.003).rotation.z=PI/2
    block(flap,pad,x,-.077,.007,.022,.018,.014,.004)
    turned(flap,chrome,x,-.077,.014,[[3,0],[2.7,.7],[0,1]],18)
    block(flap,black,x,-.077,.015,.0026,.00081,.00031,.0001)
  }
  // Folded latch handle with its metal neck and lock socket.
  const latch=new T.Group()
  latch.position.set(s*.496,1.222,-.022)
  latch.rotation.z=-s*.131
  parent.add(latch)
  block(latch,black,0,0,0,.046,.026,.073,.008)
  piece(latch,new T.CylinderGeometry(.011,.012,.034,24),chrome,0,-.009,.008)
  piece(latch,new T.CylinderGeometry(.0098,.0104,.025,24),black,0,-.018,.008)
  block(latch,chrome,s*.017,-.022,.023,.031,.0068,.017,.003)
  block(latch,black,s*.024,-.022,.062,.017,.013,.083,.006)
}

// A narrow bead at the inner edge of the seal and a heavier radius on
// the shoulder side. The lower hinge and rubber around the vent pane
// are part of the coachwork, shared with exterior and mirror views.
function pillar(parent,s,{pad,edge,cord,chrome}){
  const points=[[.659,.887,-.373],[.634,.952,-.302],[.601,1.039,-.214],
    [.57,1.126,-.125],[.538,1.199,-.046],[.506,1.217,-.046]]
  sweep(parent,pad,points.map(([x,y,z])=>[s*x,y,z]),.024,49)
  sweep(parent,edge,points.map(([x,y,z])=>[s*(x-.021),y+.004,z+.009]),.0027,41)
  sweep(parent,cord,points.map(([x,y,z])=>[s*(x-.0238),y+.002,z+.0053]),.00062,41)
  sweep(parent,chrome,[[s*.679,.863,-.088],[s*.639,.974,-.053],[s*.598,1.086,-.018],[s*.557,1.207,.02]],.0028,19)
}

export function upholstery(dash,a,light,materials){
  const {pad,bakelite:black,metal:chrome}=materials
  const hide=vinyl(a,light,0x241f1b,.504,6)
  const edge=vinyl(a,light,0x0d0d0c,.427,6)
  const cord=new T.MeshStandardMaterial({color:0x746452,roughness:.846})
  const trim={hide,pad,black,chrome,edge,cord,woven:basketweave(light,true)}
  for(const s of [-1,1]){
    door(dash,s,trim)
    pillar(dash,s,trim)
    visor(dash,s,trim)
  }
  // A fine woven backing with individually bound transverse seams.
  const felt=new T.MeshStandardNodeMaterial({roughness:.919})
  const st=positionGeometry.xz.mul(3.51)
  const fabric=texture(a.hide,st)
  const wool=texture(a.grass,st.mul(1.44)).g
  const grain=fabric.r.add(wool).sub(1)
  felt.colorNode=vec3(.019,.018,.0162).mul(grain.mul(1.41).add(1))
  felt.normalNode=emboss(grain.mul(.00041))
  const roofLight=positionGeometry.y.smoothstep(.31,.92)
  const bounce=light.bounce
  const shadow=bounce.dot(vec3(.22,.7,.08)).mul(vec3(.94,.9,.827))
  felt.emissiveNode=roofLight.mix(shadow.mul(.002),bounce.mul(.029)).mul(grain.mul(1.37).add(1))
  block(dash,felt,0,.22,-.242,1.264,.041,1.12,.014)
  for(const side of [-1,1]){
    block(dash,felt,.336*side,.25,-.37,.483,.014,.66,.006)
    block(dash,edge,.336*side,.252,-.457,.354,.012,.254,.0059)
    for(let i=0;i<35;i++)block(dash,black,.336*side+(i-17)*.0096,.259,-.457,.003,.002,.237,.001)
    sweep(dash,edge,[[.578*side,.263,-.68],[.578*side,.258,-.375],[.578*side,.258,-.056]],.0033,16)
  }
  const lining=new T.Group()
  const roof=new T.PlaneGeometry(1.05,.642,44,22)
  const points=roof.attributes.position
  function contour(x,z){
    const u=x/.525,v=(z+.032)/.65
    return 1.274-.043*u*u-.016*u**8+.017*sin(v*PI)-.024*v
  }
  for(let j=0;j<points.count;j++){
    const x=points.getX(j),z=points.getY(j)+.289
    points.setXYZ(j,x,contour(x,z),z)
  }
  roof.computeVertexNormals()
  piece(lining,roof,felt,0,0,0)
  for(let z of [.061,.206,.349,.496,.607]){
    const curve=Array.from({length:31},(_,j)=>{
      const t=j/15-1
      const x=t*.525,d=z+.017*t*t
      return [x,contour(x,d)-.0012,d]
    })
    sweep(lining,edge,curve,.00182,42)
    sweep(lining,cord,curve.map(([x,y,z])=>[x,y-.002,z-.001]),.00041,42)
  }
  consolidate(lining)
  return lining
}

// The mirror pass in temporal.js inverts this face in its own plane.
// Keep the bounding rectangle in metres even on the rolled corners.
export function rearGlass(group,material,{black,chrome,rubber}){
  const width=.194,height=.053
  function pattern(gap){
    const y=height*.5+gap,l=width*.5+gap,r=l-.0047
    const path=new T.Shape()
    path.moveTo(-l+.009,-y)
    path.lineTo(l-.009,-y)
    path.quadraticCurveTo(l+.0008,-y,l,-y+.009)
    path.lineTo(r,y-.009)
    path.quadraticCurveTo(r-.0007,y,r-.011,y)
    path.lineTo(-r+.011,y)
    path.quadraticCurveTo(-r+.0007,y,-r,y-.009)
    path.lineTo(-l,-y+.009)
    path.quadraticCurveTo(-l-.0008,-y,-l+.009,-y)
    path.closePath()
    return path
  }
  const frame=new T.Group()
  frame.position.set(-.014,1.179,-.171)
  frame.rotation.set(.054,-.227,0,'YXZ')
  group.add(frame)
  piece(frame,die(pattern(.0042),.014,.0037),rubber,0,0,-.0201)
  piece(frame,die(pattern(.0033),.003,.0009),black,0,0,-.005)
  piece(frame,die(pattern(.00074),.0013,.00039),chrome,0,0,-.0021)
  block(frame,black,.002,-.034,-.01,.031,.009,.017,.004)
  block(frame,rubber,.002,-.037,-.009,.025,.006,.017,.002)
  for(let i=-4;i<=4;i++)block(frame,black,.002+i*.0024,-.039,-.008,.0011,.0026,.013,.00049)
  consolidate(frame)
  const geometry=new T.ShapeGeometry(pattern(0),13)
  Object.assign(geometry.parameters,{width,height})
  const {position,uv}=geometry.attributes
  for(let k=0;k<uv.count;k++){
    uv.setXY(k,.5+position.getX(k)/width,.5+position.getY(k)/height)
  }
  const surface=piece(frame,geometry,material,0,0,0)
  surface.castShadow=surface.receiveShadow=false
  return surface
}
