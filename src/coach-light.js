import {cameraPosition,diffuseColor,metalness,normalWorld,positionWorld,roughness,wgslFn} from 'three/tsl'

// Each cabin finish, wheel and lamp otherwise embeds a complete general
// lighting stack in *both* the mirror and the motion-vector pipelines.
// The car has just one key light. Evaluate its GGX lobe directly and
// leave the authored colour, normals, glass and probe reflections alone.
const illuminate=wgslFn(`
fn coachLight(base:vec3f,metal:f32,rough:f32,n:vec3f,v:vec3f,l:vec3f,
              sun:vec3f,fill:vec3f,visibility:f32)->vec3f{
  let h=normalize(v+l);
  let nl=saturate(dot(n,l));
  let nv=max(.001,dot(n,v));
  let nh=saturate(dot(n,h));
  let a=max(.008,rough*rough);
  let a2=a*a;
  let d=1.-nh*nh*(1.-a2);
  let distribution=a2/max(.000001,d*d);
  let masking=.5/max(.0001,mix(2.*nl*nv,nl+nv,a));
  let f0=mix(vec3f(.04),base,metal);
  let f=mix(f0,vec3f(1.),pow(1.-saturate(dot(v,h)),5.));
  let diffuse=base*(1.-metal);
  return diffuse*fill*.31831+sun*(.748*nl*visibility)*(diffuse+distribution*masking*f);
}`)

export function coachLight(car,light,library){
  const view=cameraPosition.sub(positionWorld).normalize()
  const shade=()=>illuminate(diffuseColor.rgb,metalness,roughness,normalWorld,view,
    light.dir,light.sunColor,light.coachFill,light.coachSun)
  const converted=new Map()
  car.traverse(mesh=>{
    let m=mesh.material
    if(library&&m?.isMeshStandardMaterial&&!m.isNodeMaterial){
      if(!converted.has(m))converted.set(m,library.fromMaterial(m))
      m=mesh.material=converted.get(m)
    }
    if(!m?.isMeshStandardNodeMaterial||m.clearcoat)return
    m.lights=false
    m.setupOutgoingLight=shade
  })
}
