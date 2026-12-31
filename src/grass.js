import {tuftShadow} from './tuft-shadow.js'
import {sward} from './sward.js'
import * as T from 'three/webgpu'
import {attribute,positionWorld,positionLocal,cameraPosition,varying,uv,wgslFn,vec3} from 'three/tsl'
import {countIndirect,gpuAttribute,indirect,compute,makeBuffer} from './gpu.js'
import {rng} from './route.js'
import {plantPages,meadowCapacity} from './plant-pages.js'
import {bladeMat,fescue} from './nature.js'

const scatter=`
struct View {planes:array<vec4f,6>,eye:vec4f,range:vec4f};
struct Draw {indexCount:u32, instanceCount:atomic<u32>,start:u32,base:u32,offset:u32};
struct Plant {site:vec4f, extra:vec4f};
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var<storage,read> roots:array<Plant>;
@group(0) @binding(2) var<storage,read_write> draws:Draw;
@group(0) @binding(3) var<storage,read_write> stems:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> varieties:array<vec4f>;

@group(0) @binding(5) var<storage,read_write> cards:Draw;
@group(0) @binding(6) var<storage,read_write> places:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> species:array<vec4f>;

@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=u32(view.eye.w)){return;}
  let seed=roots[id.x];
  let meadow=id.x<u32(view.range.x);
  let delta=distance(view.eye.xyz,seed.site.xyz);
  let highCrown=seed.extra.y==6.&&seed.extra.x>2.6&&view.eye.z-seed.site.z>131.;
  let limit=select(829.,1550.,highCrown);
  let crown=seed.extra.y>31.5;
  if(delta>select(select(limit,98.,meadow),358.,crown)){return;}
  let span=max(seed.site.w,seed.extra.x);
  if(delta*view.range.z>span){return;}
  let radius=(seed.site.w+seed.extra.x)*.62+.12;
  let centre=vec4f(seed.site.xyz+vec3f(0.,seed.extra.x*.5,0.),1.);
  for(var k=0u;k<6u;k++){
    if(dot(centre,view.planes[k]) < -radius){return;}
  }
  let c=atomicAdd(&cards.instanceCount,1u);
  places[c]=seed.site;
  // Mirrors and the moving probe only draw the closest woody forks.
  // Keep the paired silhouettes intact in those cameras.
  var form=seed.extra;
  if(view.range.z>0.&&form.y==6.&&form.w<0.){form.w=-1.-form.w;}
  species[c]=form;
  let blend=view.range.w;
  if(meadow&&delta<blend&&view.range.y>0.){
    let i=atomicAdd(&draws.instanceCount,1u);
    stems[i]=seed.site;
    // The atlas index is integral. Store the thin-stem transition in
    // its fraction, leaving height and the bend of each blade intact.
    form.y+=.25*smoothstep(blend-15.,blend,delta);
    varieties[i]=form;
  }
}`

const sway=wgslFn(`
fn spray(p:vec3f,edge:vec2f,site:vec4f,f:vec4f,st:vec2f,time:f32,phase:vec4f)->vec3f{
  let a=f.z*27.132;
  let bend=st.y*st.y;
  let width=site.w*(.564+.476*fract(f.z*14.14));
  let blade=p.xz-edge*(4.*fract(f.y));
  let xz=vec2f(cos(a)*blade.x+sin(a)*blade.y,cos(a)*blade.y-sin(a)*blade.x)*width;
  let wind=.028+.069*sin(dot(site.xz,vec2f(.391,.71))+phase.x+time*2.7)+.077*sin(dot(site.xz,vec2f(.72,.2))+phase.y-time*1.375);
  let bow=wind*bend*f.x;
  let age=fract(f.z*15.83+st.x*.725);
  let height=f.x*p.y*(.739+.33*age);
  let spread=step(15.5,f.y)*(1.-step(23.5,f.y));
  let bent=step(15.5,f.y);
  let lee=fract(f.z*35.456);
  let tilt=bent*(.213+.286*age+.507*(lee-.25));
  let lean=tilt*f.x*bend;
  let mat=vec2f(fract(st.x*81.63),fract(st.x*27.23))-.5;
  let direction=xz*(1.+.24*age*st.y)+spread*.57*width*mat;
  return site.xyz+vec3f(direction.x+bow+lean,height*(1.-.271*tilt*bend),direction.y+.035*bow+.387*lean);
}`)
const bladeColor=wgslFn(`
fn ochre(p:vec3f,eye:vec3f,f:vec4f,st:vec2f,sun:vec3f,color:vec3f,shadow:f32,sky:vec3f)->vec3f{
  let a=st.y;
  let leaf=st.x;
  let plant=fract(f.z*31.72);
  let lit=(.185+.926*leaf)*(.811+.418*plant);
  let gold=mix(vec3f(.124,.085,.036),vec3f(.71,.587,.276),saturate(f.w+.16*plant));
  let green=vec3f(.135,.136,.045)*(.41+.96*f.w)*(.49+.88*plant);
  let local=mix(gold,green,max(step(7.5,f.y),smoothstep(.668,.93,plant+.08*leaf)));
  let hue=mix(local,fescue(f,.71*leaf+.29*plant),step(15.5,f.y));
  let alp=step(15.5,f.y);
  let fill=sky*(.196+.072*alp);
  let rim=pow(max(dot(sun,normalize(p-eye)),0.),4.);
  let trans=mix(shadow,1.,alp*.128)*color*(.369+.442*a+.522*rim);
  let tip=smoothstep(.78,1.,a)*(.13+.526*plant)*(1.-.48*step(15.5,f.y));
  let grad=mix(.198+.133*alp,1.,smoothstep(.02,.927-.183*alp,a));
  return mix(hue,vec3f(.816,.705,.403),tip)*(lit+.092*alp)*(trans+fill)*grad;
}`,[fescue])

// Thirty-one distinct bowed seed stems form one tuft. The tips taper to a
// point and the planes are independently rotated around a common root.
function plant(){
  const pos=[],tex=[],idx=[],edges=[]
  const random=rng(33143)
  for(let j=0;j<31;j++){
    const a=random()*Math.PI*2,phase=random()*Math.PI*2
    const height=Math.pow(random(),.9)*.76+.25
    const start=random()*.143
    const len=(.25+random()*.24)*(1.17-.59*height)
    const width=.00114+random()*.00287,leaf=random()
    const c=pos.length/3
    for(let i=0;i<=3;i++){
      const t=i/3,h=t*height*(1.58-.58*t)-Math.pow(t,4)*.386*(1-height)
      const spread=start+t*t*len+t*.073
      for(const side of i===3?[0]:[-1,1]){
        const w=width*side*(1-t*.48)
        edges.push(w*Math.cos(phase),w*Math.sin(phase))
        pos.push(spread*Math.cos(a)+w*Math.cos(phase),h,spread*Math.sin(a)+w*Math.sin(phase))
        tex.push(leaf,t)
      }
      if(i<3){
        const k=c+i*2
        idx.push(k,k+1,k+2)
        if(i!==2)idx.push(k+1,k+3,k+2)
      }
    }
  }
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('edge',new T.Float32BufferAttribute(edges,2))
  geo.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
  geo.setIndex(idx)
  return geo
}

export function grass(renderer,scene,l,a){
  const {device}=renderer.backend,max=meadowCapacity,capacity=max+64000
  const geo=plant()
  const site=new T.StorageInstancedBufferAttribute(max,4)
  const spec=new T.StorageInstancedBufferAttribute(max,4)
  geo.setAttribute('site',site);geo.setAttribute('form',spec)
  geo.instanceCount=max
  const args=indirect(renderer,geo,geo.index.count)
  const planes=new T.PlaneGeometry(1,1)
  planes.translate(0,.5,0)
  const cards=new T.InstancedBufferGeometry()
  cards.index=planes.index
  for(const name of ['position','normal','uv'])cards.setAttribute(name,planes.attributes[name])
  const places=new T.StorageInstancedBufferAttribute(capacity,4)
  const species=new T.StorageInstancedBufferAttribute(capacity,4)
  cards.setAttribute('place',places);cards.setAttribute('species',species)
  cards.instanceCount=capacity
  const distant=new T.Mesh(cards,bladeMat(a,l))
  distant.frustumCulled=false
  distant.userData.noSun=true
  distant.userData.bakedOrigin=true
  distant.renderOrder=9
  scene.add(distant)
  const silhouettes=indirect(renderer,cards,cards.index.count)
  const rootData=makeBuffer(device,32*capacity)
  const view=makeBuffer(device,128,GPUBufferUsage.UNIFORM)
  const verge=sward(renderer,scene,l,view)
  const atlas=[silhouettes,gpuAttribute(renderer,places),gpuAttribute(renderer,species)]
  const run=compute(device,'Tussock / compact visible roots',scatter,[view,rootData,args,gpuAttribute(renderer,site),
    gpuAttribute(renderer,spec),...atlas])
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide, fog:false})
  const root=attribute('site','vec4'),form=attribute('form','vec4')
  mat.positionNode=sway(positionLocal,attribute('edge','vec2'),root,form,uv(),l.t,l.reeds)
  const shadow=l.foliage(positionWorld,vec3(0,1,0))
  mat.colorNode=bladeColor(positionWorld,cameraPosition,varying(form),uv(),l.dir,l.sunColor,shadow,l.local(vec3(0,1,0)))
  const strands=new T.Mesh(geo,mat)
  strands.frustumCulled=false
  strands.renderOrder=6
  strands.userData.noSun=true;strands.userData.bakedOrigin=true
  strands.onAfterRender=distant.onAfterRender=countIndirect
  scene.add(strands)
  const pages=plantPages(device,rootData,verge,max)
  let size=0,meadow=0,trees=0
  function roots(s,corridor,prefetch){
    const plants=pages(s,corridor,prefetch)
    size=plants.size;meadow=plants.meadow;trees=plants.trees
  }
  const frame=new Float32Array(32),vp=new T.Matrix4(),frustum=new T.Frustum()
  function cull(camera,target,encoder) {
    strands.visible=!target?.isCubeRenderTarget && !target?.isPlanar && meadow>0
    verge.cull(encoder,strands.visible)
    encoder.clearBuffer(silhouettes,4,4)
    encoder.clearBuffer(args,4,4)
    if(!size)return
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(vp,T.WebGPUCoordinateSystem,true)
    for(const [i,p] of frustum.planes.entries()){
      p.normal.toArray(frame,i*4)
      frame[i*4+3]=p.constant
    }
    camera.getWorldPosition(eye).toArray(frame,24)
    frame[27]=size;frame[28]=meadow;frame[29]=+strands.visible
    const helper=target?.isCubeRenderTarget||target?.isPlanar
    frame[30]=helper?(2.22+.63*l.work)/(target.height*camera.projectionMatrix.elements[5]):0
    frame[31]=36
    device.queue.writeBuffer(view,0,frame)
    run(encoder,Math.ceil(size/128))
  }
  const eye=new T.Vector3()
  const cast=tuftShadow(renderer,a.flora,rootData)
  return {roots,cull,strands,cards:atlas,shadow:(pass,layer,cascade)=>cast(pass,layer,cascade,meadow,trees,size)}
}
