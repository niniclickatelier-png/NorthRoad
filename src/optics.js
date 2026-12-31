import {lens} from './headlamp.js'

// Rectilinear 35 mm still camera cropped to the display aspect ratio.
// Distances and the diameter of the entrance pupil are in metres.
const gate=.036
// A 180 degree shutter at 24 frames/s. Use the same exposure for
// the film, screen motion, wheel rotation and shadows on the paint.
export const exposure=1/48
export const sealFilter=(speed,strength=1)=>Math.min(1.68,Math.log2(1+4.87*Math.abs(speed)*strength*exposure))
export function shadowTravel(target,orientation,speed=0,strength=1){
  return target.set(0,0,-speed*strength*exposure).applyQuaternion(orientation)
}
const clamp=t=>Math.min(1,Math.max(0,t))
function smooth(t){return t*t*(3-2*t)}
const closed=Object.freeze({distance:0,pupil:0,spread:0})

export function optics(shot={},aspect=16/9){
  const {forward,cockpit,back=9.58,height=1.78,side=1.88,aim=.63,tilt=-.012,fov=36}=shot
  if(shot.depth)return shot.depth
  if(forward||cockpit||shot.aperture===0)return closed
  // Deep focus for road coverage. Open the iris smoothly as the
  // portrait lens closes in on the driver and near wing.
  const weight=shot.aperture?1:smooth(clamp((30.2-fov)/2.4))
  if(!weight)return closed
  // Follow the same viewing axis as frameCar. When centring a detail
  // insert, its target also sets focus unless the operator pulls it.
  const dx=(shot.target?.[0]??aim)-side
  const dy=shot.target?shot.target[1]-height:-tilt*back
  const dz=(shot.target?.[2]??0)-back
  const length=Math.hypot(dx,dy,dz)
  if(length<.001)return closed
  const along=(x,y,z)=>((x-side)*dx+(y-height)*dy+(z-back)*dz)/length
  const close=smooth(clamp((5.1-length)/1.45))
  // Use the windscreen or near shoulder for moving coverage. Inserts
  // use the lamp, the upper luggage or an explicit point on the car.
  const shoulder=along(Math.sign(side)*.467,.94,Math.sign(back)*.634)
  const subject=height>1.44?along(0,1.597,.302):back<0?
    along(Math.sign(side)*lens[0],lens[1],lens[2]):along(Math.sign(side)*.612,.55,1.99)
  const distance=shot.focus??(shot.subject?along(...shot.subject):
    shot.target?length:shoulder+(subject-shoulder)*close)
  if(distance<.25)return closed
  const width=gate/Math.max(1,1/aspect)
  const focal=width/(2*aspect*Math.tan(Math.PI*fov/360))
  const stop=shot.aperture??(4+4*close)
  // At infinity the blur diameter on the negative is D*f/(S-f).
  // At any other depth z it scales by abs(1 - S/z).
  const pupil=.5*weight*focal/stop
  const spread=pupil*focal/((distance-focal)*width)
  return {distance,pupil,spread}
}

function gcd(a,b){
  while(b){const r=a%b;a=b;b=r}
  return a
}

// A permuted sunflower disc avoids a correlation between shutter time,
// radius and the Halton samples used for the sun and sensor.
export function focusDisc(i,n){
  let step=Math.max(1,Math.round(n*.414213562))
  while(gcd(n,step)>1)step++
  const j=(i*step+Math.floor(.21*n))%n
  const r=Math.sqrt((j+.5)/n),theta=j*2.39996323
  return [r*Math.cos(theta),r*Math.sin(theta)]
}

export function pupilSample(camera,lens,width,height,i,n,jx,jy){
  if(lens.pupil>0){
    const [u,v]=focusDisc(i,n)
    // Three projects at infinity focus. Scale the shift by the
    // conjugate ratio so that the calculated sensor blur is exact.
    const radius=lens.spread*width
    const shift=lens.distance*2*Math.tan(camera.fov*Math.PI/360)*radius/height
    camera.translateX(u*shift)
    camera.translateY(v*shift)
    camera.updateMatrixWorld()
    jx-=u*radius
    jy+=v*radius
  }
  camera.setViewOffset(width,height,jx,jy,width,height)
}
