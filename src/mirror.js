// Reflection in a horizontal plane. An oblique reverse-Z near plane removes
// the bed between the virtual eye and the air/water boundary.
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'

export function horizontalMirror(renderer,rich,views){
  const F=rich?1120:views.compact?448:624
  const image=views.target(F,Math.round(F*9/16))
  // Small waves subtend less than a pixel at the opposite shore.
  // Integrate their slope distribution over a footprint in the mirror.
  image.texture.generateMipmaps=true
  image.texture.minFilter=T.LinearMipmapLinearFilter
  if(!views.compact)image.texture.name='Still water'
  image.isPlanar=true
  const view=new T.PerspectiveCamera()
  view.coordinateSystem=T.WebGPUCoordinateSystem
  view._reversedDepth=true
  const plane=new T.Plane(),normal=new T.Vector3(0,1,0)
  const projection=uniform(new T.Matrix4())
  const far=new T.Vector4(),clip=new T.Vector4(),look=new T.Vector3()
  function draw(scene,camera,height) {
    view.position.copy(camera.position)
    view.position.y=height*2-camera.position.y
    camera.getWorldDirection(look)
    view.lookAt(look.reflect(normal).add(view.position))
    view.fov=Math.min(121,camera.fov*1.17)
    view.aspect=camera.aspect
    view.near=.12;view.far=43000
    view.updateProjectionMatrix()
    view.updateMatrixWorld(true)
    plane.set(normal,-height+.022).applyMatrix4(view.matrixWorldInverse)
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant)
    far.set(Math.sign(clip.x),Math.sign(clip.y),0,1).applyMatrix4(view.projectionMatrixInverse)
    clip.multiplyScalar(1/clip.dot(far))
    const p=view.projectionMatrix.elements
    p[2]=-clip.x;p[6]=-clip.y;p[10]=-1-clip.z;p[14]=-clip.w
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert()
    projection.value.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse)
    views.draw(()=>{
      renderer.setRenderTarget(image)
      renderer.render(scene,view)
    })
  }
  return {draw,projection,image,view}
}
