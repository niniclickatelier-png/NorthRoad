import * as T from 'three/webgpu'
import {piece} from './automobile.js'
import {knobPosition,pivot,radius,length} from './selector.js'

function knobTex(label,gloss){
  const c=document.createElement('canvas')
  c.width=320;c.height=320
  const g=c.getContext('2d')
  g.fillStyle='#12110f';g.fillRect(0,0,320,320)
  g.font='bold 46px Arial'
  g.textAlign='center'
  g.fillStyle=g.strokeStyle='#f2ebd7';g.lineWidth=5
  for(let i=0;i<3;i++){
    const x=75+85*i
    g.fillText(label[i],x,93)
    g.fillText(label[i+3],x,264)
    g.beginPath();g.moveTo(x,107);g.lineTo(x,212);g.stroke()
  }
  g.beginPath();g.moveTo(75,160);g.lineTo(245,160);g.stroke()
  const tex=new T.CanvasTexture(c)
  tex.colorSpace=T.SRGBColorSpace
  const face=new T.MeshStandardNodeMaterial({map:tex,roughness:.202})
  face.emissiveNode=gloss
  return face
}
// The old exterior model baked its fixed stick into two material batches
// (tools/coachwork/rolling.py). Excise only the little tube, before mirror
// ranges and shadows are built. No second knob or re-export of the shell.
export function removeFixedStick(original){
  const wood=original.getObjectByName('shell_wood')
  const metal=original.getObjectByName('shell_chrome')
  if(!wood||!metal?.geometry.index)return
  // Guard this compatibility step for a future car re-export. Only
  // hide the baked knob if it's still the entire shell_wood batch.
  wood.updateWorldMatrix(true,false)
  const inverse=original.matrixWorld.clone().invert()
  if(!wood.geometry.boundingBox)wood.geometry.computeBoundingBox()
  const bounds=wood.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(wood.matrixWorld))
  const knob=new T.Box3(new T.Vector3(-.035,.58,-.078),new T.Vector3(.035,.666,-.005))
  if(!knob.containsBox(bounds))return
  const geometry=metal.geometry
  const {index,attributes:{position}}=geometry
  const stalk=new Uint8Array(position.count)
  const point=new T.Vector3()
  metal.updateWorldMatrix(true,false)
  const matrix=inverse.multiply(metal.matrixWorld)
  for(let i=0;i<position.count;i++){
    const {x,y,z}=point.fromBufferAttribute(position,i).applyMatrix4(matrix)
    stalk[i]=Math.abs(x)<.009&&y>.374&&y<.606&&z>-.122&&z<-.036
  }
  const keep=[]
  for(let i=0;i<index.count;i+=3){
    const a=index.array[i],b=index.array[i+1],c=index.array[i+2]
    if(!(stalk[a]&&stalk[b]&&stalk[c]))keep.push(a,b,c)
  }
  if(index.count-keep.length===18*3){
    wood.visible=false
    geometry.setIndex(keep)
  }
}

export function shifter(body,original,bakelite,light){
  removeFixedStick(original)
  const joint=new T.Group()
  joint.name='Gear lever'
  joint.position.copy(pivot)
  body.add(joint)
  const lathe=(base,profile,material)=>{
    const mesh=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),36)
    return piece(base,mesh,material,0,0,0)
  }
  // Shear the rubber bellows with the shaft, leaving the base fixed
  // to the tunnel and the top lip sealed in every slot.
  const boot=lathe(body,[[.067,0],[.066,.012],[.056,.015],[.061,.022],[.059,.027],
    [.042,.034],[.051,.039],[.049,.046],[.034,.051],[.039,.055],[.034,.062],
    [.023,.068],[.012,.069],[.011,.074],[.0078,.074]],bakelite)
  boot.matrixAutoUpdate=false
  boot.matrix.setPosition(pivot)
  const metal=new T.MeshStandardNodeMaterial({color:0x706a61,metalness:.91,roughness:.206})
  metal.emissiveNode=light.polish(1.82,.23,.31)
  lathe(joint,[[.009,.035],[.008,.084],[.0072,length-.048],[.010,length-.045],
    [.010,length-.033],[.014,length-.031],[.014,length-.021]],metal)

  const gloss=light.polish(2.31,.039,.169)
  const resin=new T.MeshStandardNodeMaterial({color:0x12110f,roughness:.202})
  resin.emissiveNode=gloss
  const ball=piece(joint,new T.SphereGeometry(radius,36,24),resin,0,length,0)
  const cap=new T.RingGeometry(0,.020,48,12)
  const points=cap.attributes.position
  for(let i=0;i<points.count;i++){
    const r=Math.hypot(points.getX(i),points.getY(i))
    points.setZ(i,Math.sqrt((radius+.00017)**2-r*r))
  }
  cap.computeVertexNormals()
  piece(ball,cap,knobTex('R24135',gloss),0,0,0).rotation.set(-.98,-.36,0,'YXZ')
  const up=new T.Vector3(0,1,0),tip=new T.Vector3()
  return {ball,joint,update(v){
    joint.quaternion.setFromUnitVectors(up,knobPosition(v,tip).sub(pivot).normalize())
    boot.matrix.makeShear(0,0,tip.x/tip.y,tip.z/tip.y,0,0).setPosition(pivot)
    boot.matrixWorldNeedsUpdate=true
  }}
}
