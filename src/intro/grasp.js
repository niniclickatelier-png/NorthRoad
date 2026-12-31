import {Vector3,Matrix4,Quaternion} from 'three/webgpu'
import {arm} from '../grip.js'

// All targets and the rendered props use the same reference frames. The
// origin of a grip is the wrist joint. X runs up the middle metacarpal,
// Y across the knuckles towards the index, Z out through the palm.
export function axes(forward,across){
  const x=new Vector3(...forward).normalize()
  const z=x.clone().cross(new Vector3(...across)).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,z.clone().cross(x),z))
}
export const handset={
  wrist:new Vector3(-.093,-.081,-.019),
  axes:axes([.42,.905,0],[-.905,.42,0]),
  width:.144,height:.068,crop:.906
}
export const lock={
  centre:new Vector3(-.548,.667,-.242),
  wrist:new Vector3(-.015,-.011,.089),
  axes:axes([-.22,.05,-.974],[0,1,0])
}

// Apply after steering has solved the driving pose. Only the driver's
// left upper arm, forearm and palm change. The wheel shaft, right grip
// and any other joints stay exactly where the driving rig put them.
export function propGrip(mesh){
  const joints=mesh.userData.arms[0].map(p=>new Vector3(...p).sub(mesh.position).divideScalar(mesh.scale.x))
  const solve=arm(joints,-1)
  const wrist=joints[2],origin=new Matrix4().makeTranslation(wrist.clone().negate())
  const inverse=new Quaternion(...mesh.userData.leftPalm).invert()
  const target=new Vector3(),wheel=new Vector3(),scale=new Vector3()
  const orientation=new Quaternion(),rotation=new Quaternion()
  return (pose,grasp,angle)=>{
    const hand=pose[4],w=grasp.strength
    hand.decompose(wheel,rotation,scale)
    // Blend the wrist pivot in local space. Interpolating the matrix
    // translation pulls the fingers off their target during rotation.
    target.copy(grasp.wrist).sub(mesh.position).divideScalar(mesh.scale.x)
    target.lerp(wheel.copy(wrist).applyMatrix4(hand),1-w)
    orientation.multiplyQuaternions(grasp.axes,inverse).slerp(rotation,1-w)
    scale.lerp(wheel.setScalar(1),w)
    hand.compose(target,orientation,scale).multiply(origin)
    solve(pose[0],pose[1],hand,orientation,angle)
  }
}
