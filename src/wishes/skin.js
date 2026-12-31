import {Matrix4,MeshStandardNodeMaterial,Sphere,Vector3} from 'three/webgpu'
import {Fn,attribute,cameraPosition,diffuseColor,normalGeometry,normalLocal,normalWorld,positionGeometry,
  positionWorld,texture,uniform,uniformArray,varying,vec3,vec4,wgslFn} from 'three/tsl'

// The scan bakes the eye and lash line into the same surface as the
// cheeks. Sweep a lid over each eye in bind space (millimetres) and
// catch the light of the window only on the exposed part of the iris.
const portrait=wgslFn(`
fn portrait(p:vec3f,dye:vec3f,blink:f32)->vec4f{
  let curl=max(smoothstep(57.,72.,abs(p.x)),max(smoothstep(51.,78.,p.y),smoothstep(-16.,1.,p.z)));
  let blonde=curl*smoothstep(-126.,-96.,p.y)*smoothstep(.0,.028,dye.g-dye.b);
  var color=dye*(1.+vec3f(.81,.84,.49)*blonde);
  let q=p.xy-vec2f(select(-26.6,27.1,p.x>0.),-2.9);
  let arch=clamp(1.-q.x*q.x/162.,0.,1.);
  let edge=mix(7.*arch-1.9,-2.8*arch-1.6,blink);
  let lid=smoothstep(-1.34,.32,q.y-edge);
  let socket=(1.-smoothstep(-73.,-66.,p.z))*(1.-smoothstep(11.4,15.1,abs(q.x)))*
    (1.-smoothstep(6.7,11.6,q.y))*smoothstep(-8.2,-4.9,q.y);
  let crease=1.-smoothstep(.37,1.43,abs(q.y-edge));
  let skin=vec3f(.61,.337,.256)*(.64+.34*arch-.85*crease);
  color=mix(color,skin,socket*min(1.,lid+crease)*smoothstep(0.,.46,blink));
  let d=distance(q,vec2f(1.36,1.71));
  return vec4f(color,socket*(1.-lid)*(1.-smoothstep(.29,1.42,d)));
}`)
const fleece=wgslFn(`
fn fleece(p:vec3f,dye:vec3f)->vec4f{
  let q=p.xy-vec2f(select(-26.8,26.15,p.x>0.),9.3);
  let eye=(1.-smoothstep(-45.,-39.,p.z))*(1.-smoothstep(5.5,7.1,length(q)));
  let glint=1.-smoothstep(.64,2.16,distance(q,vec2f(1.86,2.15)));
  return vec4f(dye*(1.-.48*eye),eye*glint);
}`)

// Up to four influences per vertex. As on the driver's sleeves, expose
// the previous rendered pose to the velocity pass. Reflections and extra
// shadow views must never advance it.
export function dress(model,light,count){
  const {geometry:g,material:source}=model
  const matrices=()=>Array.from({length:count},()=>new Matrix4())
  const pose=matrices(),last=matrices()
  const current=uniformArray(pose,'mat4'),previous=uniformArray(last,'mat4')
  // Only the dog changes length as it reaches. Transform its normals
  // by the inverse transpose so the coat keeps its soft highlights.
  const scaled=model.name==='labradoodle'
  const normals=scaled?matrices():pose
  const directions=scaled?uniformArray(normals,'mat4'):current
  const index=attribute('_bone','vec4').mul(255).round()
  const weight=attribute('_weight','vec4')
  function bend(joints,p){
    const part=k=>joints.element(index[k].toUint()).mul(p).xyz.mul(weight[k])
    return part('x').add(part('y')).add(part('z')).add(part('w'))
  }
  const cloth=new MeshStandardNodeMaterial({
    map:source.map,normalMap:source.normalMap??null,roughness:.74,metalness:0
  })
  cloth.normalScale.setScalar(.46)
  const blink=uniform(0)
  const p=varying(positionGeometry).mul(1000),dye=texture(source.map).rgb
  const finish=(model.name==='sofia'?portrait(p,dye,blink):fleece(p,dye)).toVar()
  cloth.colorNode=finish.rgb.mul(vec3(.8,.756,.704))
  const sky=light.indirect(normalWorld).dot(vec3(.25,.65,.1))
  const rim=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().oneMinus().pow(3)
  cloth.emissiveNode=diffuseColor.rgb.mul(rim.mul(.132).add(.056)).add(finish.a.mul(.76)).mul(sky)
  cloth.positionNode=Fn(()=>{
    normalLocal.assign(bend(directions,vec4(normalGeometry,0)).normalize())
    return bend(current,vec4(positionGeometry,1))
  })()
  cloth.lastPoseNode=bend(previous,vec4(positionGeometry,1))
  g.userData.fullCount=model.userData.coarse
  g.userData.joints=pose
  g.setDrawRange(g.userData.fullCount,g.index.count-g.userData.fullCount)
  g.boundingSphere=new Sphere(new Vector3(.45,.86,.043),.57)
  return {geometry:g,material:cloth,pose,blink,updateNormals(){
    if(scaled)for(let i=0;i<count;i++)normals[i].copy(pose[i]).invert().transpose()
  },save(){
    for(let i=0;i<count;i++)last[i].copy(pose[i])
  }}
}
