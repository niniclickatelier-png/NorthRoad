import * as T from 'three/webgpu'
import {vec2,vec3,wgslFn,normalViewGeometry,positionGeometry,positionView,texture,uniform} from 'three/tsl'
import {piece} from './automobile.js'

const relief=wgslFn(`
fn impress(n:vec3f,p:vec3f,h:f32)->vec3f{
  let u=dpdx(p);let v=dpdy(p);
  let a=cross(v,n);let b=cross(n,u);
  let det=dot(u,a);
  let slope=(a*dpdx(h)+b*dpdy(h))*sign(det)/max(abs(det),1.e-11);
  return normalize(n-slope*min(.88,.48/max(length(slope),.001)));
}`)
export const emboss=height=>relief(normalViewGeometry,positionView,height)
export function vinyl(a,light,color,roughness=.54,pitch=5){
  const skin=new T.MeshStandardNodeMaterial({color,roughness})
  const p=positionGeometry
  const grain=texture(a.hide,vec2(p.x.add(p.z.mul(.67)),p.y.sub(p.z.mul(.71))).mul(uniform(pitch)))
  const fleck=grain.r.add(grain.g).sub(1)
  skin.colorNode=uniform(skin.color).mul(vec3(1.167,1.09,.821)).mul(fleck.mul(.77).add(1))
  skin.normalNode=emboss(fleck.mul(.000178))
  skin.emissiveNode=light.polish(roughness*7,.0044,.053).mul(vec3(1.07,1,.89)).add(light.bounce.mul(.0074))
    .mul(fleck.mul(.632).add(1))
  return skin
}
export function bright(light,color=0xb4a997,roughness=.201,base=.19){
  const metal=new T.MeshStandardNodeMaterial({color,metalness:.827,roughness})
  metal.emissiveNode=light.polish(.31+roughness*6,base,.462)
  return metal
}

// Profiles are radius and distance along the shaft in millimetres.
// Positive Z is towards the driver. The part origin is in car metres.
export function turned(group,surface,x,y,z,profile,segments=48){
  const points=profile.map(([r,d])=>new T.Vector2(r*.001,d*.001))
  const geometry=new T.LatheGeometry(points,segments).rotateX(Math.PI*.5)
  return piece(group,geometry,surface,x,y,z)
}
export function die(shape,depth=.002,bevel=.00035){
  return new T.ExtrudeGeometry(shape,{depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3,curveSegments:14})
}
export function crest(group,badge,x,y,z,width){
  const geo=new T.PlaneGeometry(width,width*1.27,12,16)
  const st=geo.attributes.uv
  for(let i=0;i<st.count;i++)st.setY(i,1-st.getY(i))
  return piece(group,geo,badge,x,y,z)
}
export function artwork(w,h,draw){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  draw(canvas.getContext('2d'),w,h)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  return map
}
