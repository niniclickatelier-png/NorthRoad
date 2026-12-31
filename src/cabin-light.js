import {wgslFn,positionWorld,reflectVector,cubeTexture,normalWorld,cameraPosition,uniform,vec3} from 'three/tsl'

// The probe is above the car. Clip reflected scenery to the side windows,
// the raked windscreen, rear glass and (when open) the roof panel. Trace
// in car coordinates so a highlight follows the road around a bend.
const aperture=wgslFn(`
fn throughGlass(point:vec3f,ray:vec3f,body:mat4x4f,open:f32)->f32{
  let p=(vec4f(point-body[3].xyz,0.)*body).xyz;
  let d=(vec4f(ray,0.)*body).xyz;
  let front=(p.z+.661-1.45*(p.y-.911))/max(.001,1.45*d.y-d.z);
  let rear=(1.412-p.z-2.24*(p.y-.982))/max(.001,d.z+2.24*d.y);
  let side=(.691-.312*(p.y-.862)-p.x*sign(d.x))/max(.001,abs(d.x)+.312*d.y);
  let cap=(1.268-p.y)/max(.001,d.y);
  let s=p+side*d;
  let a=p+front*d;
  let b=p+rear*d;
  let t=p+cap*d;
  let flank=min(min(s.y-.883,1.19-s.y),min(.534+.292*(s.y-.862)-s.z,s.z+.387-.97*(s.y-.862)));
  let winds=min(min(a.y-.921,1.248-a.y),.629-.28*(a.y-.91)-abs(a.x));
  let back=min(min(b.y-.97,1.24-b.y),.513-abs(b.x));
  let sky=min(.538-abs(t.x),min(t.z+.076,.594-t.z));
  let pane=max(max(flank,winds),back);
  return max(smoothstep(-.048,.078,pane),open*smoothstep(-.051,.066,sky));
}`)

export function cabinLight(body,cube){
  const open=uniform(0)
  const window=aperture(positionWorld,reflectVector,uniform(body.matrixWorld),open)
  const angle=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().clamp()
  const grazing=angle.oneMinus().pow(4)
  function polish(mip,base,edge){
    // Keep each finish as material data. Embedding these three values as
    // shader literals compiled a separate copy for every knob and bezel.
    const image=cubeTexture(cube,reflectVector,uniform(mip)).rgb
    const neutral=image.dot(vec3(.263,.661,.076))
    const glare=image.mul(.62).add(neutral.mul(.38))
    const strength=window.mul(.923).add(.077).mul(grazing.mul(uniform(edge)).add(uniform(base)))
    return glare.mul(strength)
  }
  // A broad reflection of sky and asphalt lifts the grain in the
  // lining. Both readings follow the sun and fade out in the tunnels.
  const sky=cubeTexture(cube,vec3(.073,.977,-.196),5.81).rgb
  const asphalt=cubeTexture(cube,vec3(.065,-.988,-.126),5.81).rgb
  const bounce=sky.mul(vec3(.56,.47,.391)).add(asphalt.mul(vec3(.65,.571,.48)))
  return {open,polish,bounce}
}
