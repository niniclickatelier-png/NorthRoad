import * as T from 'three/webgpu'
import {attribute,positionWorld,positionLocal,uv,vec3,wgslFn,varying} from 'three/tsl'
import {countIndirect,gpuAttribute,indirect,compute,makeBuffer} from './gpu.js'
import {PATCHES} from './sward-data.js'
import {rng} from './route.js'

// Low fescue is confined to the near field. Fade the tips into the ground
// at a different range per patch so that no ring follows the camera.
const compact=`
struct View {planes:array<vec4f,6>,eye:vec4f,range:vec4f};
struct Draw {indexCount:u32,instanceCount:atomic<u32>,start:u32,base:u32,offset:u32};
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var<storage,read> samples:array<vec4u>;
@group(0) @binding(2) var<storage,read_write> args:Draw;
@group(0) @binding(3) var<storage,read_write> sites:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> shape:array<vec4f>;
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let data=samples[id.x];
  let code=data.w;
  if(code==0u){return;}
  let point=bitcast<vec3f>(data.xyz);
  let d=distance(point,view.eye.xyz);
  let reach=view.range.w*.572;
  if(d>reach){return;}
  for(var i=0u;i<6u;i++){
    if(dot(vec4f(point,1.),view.planes[i])< -.531){return;}
  }
  let spin=f32(code>>23u)/512.;
  let end=reach*(.57+.43*fract(13.61*spin));
  let height=f32((code>>12u)&63u)*(.193/63.)*(1.-smoothstep(.61*end,end,d));
  if(height<.013){return;}
  let tint=f32((code>>18u)&31u)/31.;
  let tilt=vec2f(f32(code&63u),f32((code>>6u)&63u))/31.5-1.;
  let j=atomicAdd(&args.instanceCount,1u);
  sites[j]=vec4f(point,height);
  shape[j]=vec4f(tilt,spin,tint);
}`
const frond=wgslFn(`
fn bentBlade(vertex:vec3f,age:vec2f,site:vec4f,form:vec4f)->vec3f {
  let a=6.28318*form.z;
  let xz=vec2f(cos(a)*vertex.x+sin(a)*vertex.z,cos(a)*vertex.z-sin(a)*vertex.x);
  let bend=age.y*site.w*(.564+.496*age.y);
  let rough=cos(a+vertex.x*13.86-vertex.z*6.43);
  let drift=xz+vec2f(.423+.211*age.x+.284*rough,.258-.32*age.x-.369*rough)*bend;
  let y=dot(drift,form.xy)+site.w*vertex.y-.009;
  return site.xyz+vec3f(drift.x,y,drift.y);
}`)
const groundlight=wgslFn(`
fn seeds(st:vec2f,form:vec4f,sky:vec3f,sun:vec3f,shadow:f32,p:vec3f,dir:vec3f)->vec3f {
  let edge=smoothstep(.021,.82,st.y);
  let age=.23*form.z+.77*st.x;
  let dry=mix(vec3f(.106,.076,.025),vec3f(.401,.307,.151),age);
  let moist=mix(vec3f(.042,.04,.011),vec3f(.238,.216,.046),age);
  let leaf=mix(dry,moist,smoothstep(.209,.614,form.w+.342*(.57-st.x)));
  // The two faces of a kinked blade can catch very different amounts
  // of light. Yellowed edges transmit light from behind the crown.
  let normal=cross(dpdx(p),dpdy(p));
  let face=abs(dot(dir,normal))*inverseSqrt(max(1e-18,dot(normal,normal)));
  let bloom=smoothstep(.849,.984,st.x);
  let pigment=mix(leaf,vec3f(.608,.529,.189),edge*bloom);
  let glint=.29*smoothstep(.756,.937,face)*edge;
  let irradiance=(.211+.819*edge)*(sky*.21+sun*shadow*(.192+1.397*face+glint));
  return pigment*irradiance;
}`)
function cushion(){
  const random=rng(3134597)
  const p=[],st=[],idx=[]
  // Clusters of leaves share a crown and bend at the last joint. Every
  // plant has its own lean. Keep actual geometry even at grazing angles.
  for(let j=0;j<29;j++){
    const x=.518*(random()-.5),z=.518*(random()-.5)
    const h=.52+.5*random(),age=random()
    for(let k=0;k<4;k++){
      const angle=2*Math.PI*random(),side=angle+3.87+1.73*random()
      const c=Math.cos(angle),s=Math.sin(angle)
      const w=.00257+.00347*random()
      const dx=w*Math.cos(side),dz=w*Math.sin(side)
      const top=h*(.471+.734*random()),reach=.019+.095*random()**1.44
      const a=.68*age+.32*random(),i=p.length/3
      for(const t of [0,.56,1]){
        const run=.019+reach*t*t
        const y=top*t*(1.32-.34*t)-reach*2.463*t**3
        for(const q of t===1?[0]:[-1,1]){
          p.push(x+c*run+q*dx*(1.-t*.59),y,z+s*run+q*dz*(1.-t*.59))
          st.push(a,t)
        }
      }
      idx.push(i,i+1,i+2,i+1,i+3,i+2,i+2,i+3,i+4)
    }
  }
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(st,2))
  g.setIndex(idx)
  return g
}

export function sward(renderer,scene,light,view){
  const geo=cushion(),size=3*PATCHES
  const {device}=renderer.backend
  const source=makeBuffer(device,16*(size+128))
  const site=new T.StorageInstancedBufferAttribute(size,4)
  const form=new T.StorageInstancedBufferAttribute(size,4)
  geo.setAttribute('site',site);geo.setAttribute('form',form)
  geo.instanceCount=size
  const args=indirect(renderer,geo,geo.index.count)
  const run=compute(device,'Fescue / visible patches',compact,[view,source,args,gpuAttribute(renderer,site),gpuAttribute(renderer,form)])
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide,fog:false})
  const spec=attribute('form','vec4')
  mat.positionNode=frond(positionLocal,uv(),attribute('site','vec4'),spec)
  const up=vec3(0,1,0)
  mat.colorNode=groundlight(uv(),varying(spec),light.local(up),light.sunColor,light.foliage(positionWorld,up),positionWorld,light.dir)
  const mesh=new T.Mesh(geo,mat)
  mesh.userData.noSun=mesh.userData.bakedOrigin=true
  mesh.renderOrder=7
  mesh.frustumCulled=false
  mesh.onAfterRender=countIndirect
  scene.add(mesh)
  return {
    source,groups:0,
    cull(encoder,primary){
      const {groups}=this
      mesh.visible=primary&&groups>0
      if(mesh.visible){
        encoder.clearBuffer(args,4,4)
        run(encoder,groups)
      }
    }
  }
}
