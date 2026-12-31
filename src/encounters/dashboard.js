import {Vector3} from 'three/webgpu'

// A touch is measured against the actual camera and wheel boss, including
// the taller phone framing. No fixed hit rectangles floating over the road.
export function dashboardTap({camera,auto},{currentTarget,clientX,clientY,shiftKey}){
  const {left,top,width,height}=currentTarget.getBoundingClientRect()
  let choice,best=1
  const point=new Vector3()
  function hit(parent,key,x,y,z,r){
    point.set(x,y,z).applyMatrix4(parent.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
    if(point.z>=0)return
    const radius=Math.max(22,.5*r*height*camera.projectionMatrix.elements[5]/-point.z)
    point.applyMatrix4(camera.projectionMatrix)
    if(Math.abs(point.x)>1||Math.abs(point.y)>1)return
    const d=Math.hypot(clientX-left-(point.x+1)*width/2,clientY-top-(1-point.y)*height/2)/radius
    if(d<best){choice=key;best=d}
  }
  hit(auto.dash.mount,'KeyB',0,0,.049,.065)
  hit(auto.body,'KeyL',-.631,.667,-.266,.033)
  hit(auto.body,'KeyJ',-.028,.656,-.271,.029)
  hit(auto.body,'tuneBack',.024,.662,-.277,.032)
  hit(auto.body,shiftKey?'tuneBack':'KeyN',.081,.662,-.277,.035)
  hit(auto.body,'KeyN',.120,.656,-.271,.031)
  return choice
}
