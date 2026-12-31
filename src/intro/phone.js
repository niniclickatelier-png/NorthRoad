import * as T from 'three/webgpu'
import {texture,uv,uniform,vec3,normalWorld,positionWorld,cameraPosition} from 'three/tsl'
import {block,consolidate,piece} from '../automobile.js'
import {frameCar} from '../lens.js'
import {handset} from './grasp.js'
import {shadowTravel,sealFilter} from '../optics.js'
import {fps} from './timeline.js'
import {phoneStrip} from './phone-strip.js'

// As the camera pulls back the screen covers a diminishing part of
// the negative. Keep a small supersampling margin around its footprint.
export function activeArea(view,height,units=Infinity){
  if(!view)return units
  const angle=view.fov*Math.PI/360
  const projected=height*handset.height/(2*(view.displayDistance??.325)*Math.tan(angle))
  return Math.max(5,Math.min(units,Math.ceil(1.17*projected/34)))
}

function outline(width,height,r){
  const w=width/2-r,h=height/2-r
  const shape=new T.Shape()
  shape.moveTo(-w,-h-r)
  shape.absarc(w,-h,r,-Math.PI/2,0)
  shape.absarc(w,h,r,0,Math.PI/2)
  shape.absarc(-w,h,r,Math.PI/2,Math.PI)
  shape.absarc(-w,-h,r,Math.PI,1.5*Math.PI)
  shape.closePath()
  return shape
}

// Landscape handset held above the rim. The panel is a window into the
// HDR chase pass. It goes through the cabin lens and the film stock once.
export function phone(light,views){
  const {width,height}=handset
  const ratio=width/height
  const group=new T.Group()
  group.visible=false
  const graphite=new T.MeshStandardNodeMaterial({color:0x333033,roughness:.231,metalness:.82})
  graphite.emissiveNode=light.polish(2.14,.086,.51)
  const polished=new T.MeshStandardNodeMaterial({color:0x87817f,roughness:.152,metalness:.924})
  polished.emissiveNode=light.polish(1.07,.225,.78)
  const black=new T.MeshStandardNodeMaterial({color:0x080709,roughness:.227,metalness:.067})
  black.emissiveNode=light.polish(.81,.035,.45)
  function body(w,h,r,z,d,bevel,material){
    const geometry=new T.ExtrudeGeometry(outline(w,h,r),{
      depth:d,bevelSize:bevel,bevelThickness:bevel,bevelSegments:5,curveSegments:14
    })
    piece(group,geometry,material,0,0,z)
  }
  body(.1509,.0728,.0096,-.00752,.00583,.00088,graphite)
  body(.15224,.0741,.01026,-.00163,.00023,.000162,polished)
  body(.151,.07292,.00978,-.00123,.000547,.000607,black)
  for(const x of [-.058,.058])for(const y of [-.03722,.03722]){
    block(group,black,x,y,-.0047,.0013,.00017,.0056,.00006)
  }
  for(const [x,y,w] of [[-.035,-.0374,.016],[-.022,-.0374,.009],[.026,.0374,.0165]]){
    block(group,graphite,x,y,-.0044,w,.0012,.0029,.00058)
  }
  block(group,black,-.0742,0,-.00017,.00124,.014,.00037,.00018)
  for(let i=0;i<19;i++){
    piece(group,new T.CircleGeometry(.000235,9),graphite,-.07417,(i-9)*.00071,.00009)
  }
  const lens=new T.MeshStandardNodeMaterial({color:0x07132a,roughness:.094,metalness:.74})
  lens.emissiveNode=light.polish(.61,.048,.52).mul(vec3(.44,.72,1.17))
  for(const [r,z,mat] of [[.00127,.000018,graphite],[.0011,.00004,black],[.00063,.000066,lens]]){
    piece(group,new T.CircleGeometry(r,24),mat,-.074,.0136,z)
  }
  consolidate(group)
  // Avoid allocating a GPU attachment on a visit that skips the film.
  const unit=views.compact?11:26
  const image=views.target(72*unit,34*unit)
  if(!views.compact){
    image.depthTexture=new T.DepthTexture(image.width,image.height,T.FloatType)
    image.texture.name='Endless Road / handset'
  }
  image.texture.isStorageTexture=true
  const camera=new T.PerspectiveCamera(36,ratio,.059,41000)
  const panel=new T.MeshBasicNodeMaterial({fog:false})
  const surface=new T.ShapeGeometry(outline(width,height,.00763),16)
  const coord=surface.attributes.position,st=surface.attributes.uv
  for(let i=0;i<st.count;i++)st.setXY(i,.5+coord.getX(i)/width,.5-coord.getY(i)/height)
  const reveal=uniform(0),power=uniform(1)
  const view=cameraPosition.sub(positionWorld).normalize()
  const grazing=normalWorld.dot(view).abs().oneMinus().pow(3)
  const fill=uniform(1)
  const lamp=texture(image.texture,uv().sub(.5).mul(fill).add(.5)).rgb
  const glaze=light.polish(.92,.035,.381).add(vec3(.0014,.0021,.0032))
  const transmittance=reveal.mul(-.41).add(1).mul(power).mul(grazing.mul(-.59).add(1))
  panel.colorNode=lamp.mul(transmittance).add(glaze.mul(reveal))
  const display=piece(group,surface,panel,0,0,0)
  display.castShadow=display.receiveShadow=false

  function update({intro}){
    const device=intro?.device
    group.visible=!!device
    if(!device)return
    group.position.copy(device.centre)
    group.quaternion.copy(device.axes)
    reveal.value=device.reveal
    power.value=device.power
  }
  function draw(rt,state,shot,aspect,delta,view,height,n=activeArea(view,height,unit)){
    const {world}=rt
    // Centre the subviewport in one persistent target. Replacing its
    // texture during the pullback would invalidate the panel binding.
    fill.value=n/unit
    image.viewport.set(36*(unit-n),17*(unit-n),72*n,34*n)
    const {renderer,scene}=world
    // While the outside car moves on the phone, the real one stays
    // parked. No feedback is possible because update hides the cabin.
    renderer.updateFrame(delta)
    camera.coordinateSystem=renderer.coordinateSystem
    camera._reversedDepth=true
    const crop=Math.max(1,aspect/ratio)/handset.crop
    const fov=360/Math.PI*Math.atan(Math.tan(shot.fov*Math.PI/360)*crop)
    world.update(state,state.time)
    frameCar(camera,state,{...shot,fov})
    const car=world.auto.car,visible=car.visible
    try{
      if(views.compact)car.visible=false
      world.reflection.draw(camera,false)
    }finally{car.visible=visible}
    const {light}=world
    shadowTravel(world.sun.travel,world.auto.car.quaternion,state.speed)
    light.sealBlur.value=sealFilter(state.speed)
    light.sampleBias.value=-.153
    try{
      views.draw(()=>{
        renderer.setRenderTarget(image)
        renderer.render(scene,camera)
      })
    }finally{
      light.sampleBias.value=light.sealBlur.value=0
    }
    // Both lenses need the contact pass at optical fill. Once the phone
    // is small the same details occupy less than a pixel on its display.
    if(n>=unit*.55)rt.temporal.shadeInsert(image,camera,Math.round(state.time*fps))
  }
  function reserve(renderer,shots,height){
    const sizes=shots.map(v=>activeArea(v,height))
    return phoneStrip(renderer,image,sizes,(views.compact?5:96)*1024**2)
  }
  function project(strip,t){
    const n=strip.play(t)
    if(n)fill.value=n/unit
    return !!n
  }
  return {group,update,draw,reserve,project,dispose:()=>image.dispose()}
}
