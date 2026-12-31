import {MeshStandardNodeMaterial,DoubleSide} from 'three/webgpu'
import {diffuseColor,faceDirection,normalWorld,positionGeometry,vec3,wgslFn} from 'three/tsl'
import {emboss} from '../trim.js'

const weave=wgslFn(`
fn pullover(p:vec3f)->f32{
  let st=vec2f(p.x+p.z*.79,p.y-p.z*.43);
  let rib=st.x*1650.+1.24*cos(st.y*2146.);
  let thread=.091*cos(rib)+.042*sin(3.*rib+st.y*2700.);
  return thread*(1.-smoothstep(.00086,.0028,max(length(dpdx(p)),length(dpdy(p)))));
}`)

export function fabrics(light){
  const sky=light.indirect(normalWorld).dot(vec3(.25,.65,.1))
  function soft(roughness,wrap,grain){
    const m=new MeshStandardNodeMaterial({vertexColors:true,roughness,side:DoubleSide})
    if(grain){
      const detail=grain.toVar()
      m.colorNode=vec3(detail.add(1))
      m.normalNode=emboss(detail.mul(.00062)).mul(faceDirection)
    }
    m.emissiveNode=diffuseColor.rgb.mul(sky).mul(wrap).mul(vec3(1.08,.99,.91))
    return m
  }
  return {skin:soft(.69,.046),cloth:soft(.86,.023,weave(positionGeometry))}
}
