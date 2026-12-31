// Both mirrors are fixed to the passenger cell. In body coordinates
// their frusta are constant except for a slight roll with suspension.
// Make a conservative index range for each. The paint, trim, seals,
// backlight and upholstery retain the full exterior tessellation.
import * as T from 'three/webgpu'
import dimensions from './coachwork.json' with {type:'json'}

export const rear={eye:[-.014,1.179,-.153],aim:[-.015,1.161,.832],fov:12.7,w:619,h:170,near:.067}
// Aim the shared glass normal along the bisector between the driver's
// eye and the road behind the door. Move the live reflection out of the cup.
const {cup,axis}=dimensions.wingMirror
const normal=new T.Vector3(...axis).normalize()
const face=new T.Vector3(...cup).addScaledVector(normal,.009)
const eye=face.clone().add(new T.Vector3(-.014,.005,.051))
const aim=eye.clone().add(new T.Vector3(-.233,-.088,1.396))
export const wing={face,normal,eye:eye.toArray(),aim:aim.toArray(),fov:29,w:220,h:220,near:.037}

// Invert just the plane z=0, mapping clip XY back to centred local
// texture coordinates. This also works for the angled circular glass.
// WGSL uniform mat3 columns occupy four floats apiece.
const lens=new T.Matrix3()
export function mirrorPlane(target,index,matrix,geometry){
  const {width,height,radius}=geometry.parameters
  const w=width??radius*2,h=height??radius*2
  const m=matrix.elements
  lens.set(w*m[0],h*m[4],m[12], w*m[1],h*m[5],m[13], w*m[3],h*m[7],m[15]).invert()
  for(let i=0;i<9;i++)target[index+i+Math.floor(i/3)]=lens.elements[i]
}

function frustum({eye,aim,fov,w,h,near}){
  // The eye rotates with the body, the horizon of the mirror camera
  // stays level. Allow more than twice the maximum recorded body roll.
  const cam=new T.PerspectiveCamera(fov+3.6,w/h,near*.84,8)
  cam.position.fromArray(eye)
  cam.lookAt(...aim)
  cam.updateMatrixWorld()
  return new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
}

export function clipTriangles(indices,position,planes,rest){
  const masks=new Uint8Array(position.count)
  const p=new T.Vector3()
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i)
    let mask=0
    for(let j=0;j<6;j++)if(planes[j].distanceToPoint(p)<0)mask|=1<<j
    masks[i]=mask
  }
  const list=[]
  // A large triangle can span the whole mirror without a single
  // vertex inside it. Reject only on a common separating plane.
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2]
    if(!(masks[a]&masks[b]&masks[c]))list.push(a,b,c)
    else if(rest)rest.push(a,b,c)
  }
  return list
}

function forward(eye,tilt,fov){
  // The extra width, pitch and setback cover normal steering, motion of
  // the suspension and display jitter. A geometric check below handles
  // wider or displaced cameras without assumptions about aspect ratio.
  const camera=new T.PerspectiveCamera(fov,2.15,.01,6)
  camera.rotation.set(tilt,0,0,'YXZ')
  camera.position.fromArray(eye)
  camera.translateZ(.065)
  camera.updateMatrixWorld()
  return new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
}

export function sightlines(original,bags){
  const body=original.parent
  const lenses=[frustum(rear),frustum(wing),
    forward([-.322,1.126,.257],-.26,81),forward([-.22,1.153,-.674],.066,64)]
  const rig=new T.Matrix4(),clip=new T.Frustum()
  const batches=[]
  const limits=new T.Box3(),box=new T.Box3(),corner=new T.Vector3()
  body.updateWorldMatrix(true,true)
  const inverse=body.matrixWorld.clone().invert()
  const baggage=bags&&new T.Box3().setFromObject(bags).applyMatrix4(inverse).expandByScalar(.01)
  if(baggage)limits.union(baggage)
  original.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.name.startsWith('shell_'))return
    const geo=mesh.geometry
    if(!geo.index)return
    const local=new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)
    if(!geo.boundingBox)geo.computeBoundingBox()
    limits.union(box.copy(geo.boundingBox).applyMatrix4(local))
    const input=geo.index.array
    function subset(lens,triangles,rest){
      clip.setFromProjectionMatrix(rig.multiplyMatrices(lens,local))
      return clipTriangles(triangles,geo.attributes.position,clip.planes,rest)
    }
    const mirrors=lenses.slice(0,2).map(lens=>subset(lens,input))
    const extended=new input.constructor(mirrors.reduce((total,list)=>total+list.length,input.length))
    // Pack both forward views as prefixes. This preserves the GPU's
    // interpolation order and avoids a second copy of the visible faces.
    // Glass needs its original blend order, so keep its full range.
    let bonnetCount=input.length,cockpitCount=input.length
    if(mesh.material.transparent){
      extended.set(input)
    }else{
      const rest=[],back=[]
      const hood=subset(lenses[3],input,rest),cockpit=subset(lenses[2],rest,back)
      bonnetCount=hood.length
      cockpitCount=bonnetCount+cockpit.length
      extended.set(hood)
      extended.set(cockpit,bonnetCount)
      extended.set(back,cockpitCount)
    }
    let offset=input.length
    const ranges=mirrors.map(list=>{
      const index=offset
      extended.set(list,index)
      offset+=list.length
      return [index,list.length]
    })
    ranges.push([0,cockpitCount],[0,bonnetCount])
    geo.setIndex(new T.BufferAttribute(extended,1))
    geo.userData.fullCount=input.length
    geo.setDrawRange(0,input.length)
    batches.push({mesh,ranges,full:input.length,visible:true})
  })
  let active=false,carry=false
  function select(slot){
    for(const batch of batches){
      const {mesh}=batch
      if(!active)batch.visible=mesh.visible
      const [start,count]=batch.ranges[slot]
      mesh.visible=batch.visible&&count>0
      if(count)mesh.geometry.setDrawRange(start,count)
    }
    active=true
  }
  function restore(){
    if(!active)return
    for(const {mesh,full,visible} of batches){
      mesh.geometry.setDrawRange(0,full)
      mesh.visible=visible
    }
    if(carry)bags.visible=true
    active=carry=false
  }
  function primary(camera,shot){
    if(!shot.cockpit&&!shot.forward)return false
    const slot=shot.cockpit?2:3
    clip.setFromProjectionMatrix(lenses[slot])
    rig.multiplyMatrices(camera.matrixWorldInverse,body.matrixWorld)
    const far=-box.copy(limits).applyMatrix4(rig).min.z+.01
    if(far<camera.near)return false
    rig.invert()
    // Convexity suffices. If all eight corners of the actual frustum to
    // the furthest surface fit inside the baked one, so do all rays.
    for(const x of [-1.015,1.015])for(const y of [-1.015,1.015]){
      corner.set(x,y,.5).applyMatrix4(camera.projectionMatrixInverse)
      corner.divideScalar(-corner.z)
      const u=corner.x,v=corner.y
      for(const z of [camera.near,far]){
        corner.set(z*u,z*v,-z).applyMatrix4(rig)
        if(!clip.containsPoint(corner))return false
      }
    }
    select(slot)
    if(bags?.visible){
      // Test the moving cases against the actual view. Pad the luggage
      // box for sway and slightly widen the frustum for temporal jitter.
      rig.invert().premultiply(camera.projectionMatrix)
      const p=rig.elements
      for(let j=0;j<16;j+=4){p[j]/=1.015;p[j+1]/=1.015}
      clip.setFromProjectionMatrix(rig,camera.coordinateSystem,camera.reversedDepth)
      if(!clip.intersectsBox(baggage)){
        bags.visible=false
        carry=true
      }
    }
    return true
  }
  return {mirror:select,primary,restore}
}
