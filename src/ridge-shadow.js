import * as T from 'three/webgpu'
import {wgslFn} from 'three/tsl'
import {gpuAttribute,makeBuffer} from './gpu.js'
import {marineVeil} from './marine.js'

// A road cut can be in full sun while a ridge two kilometres across
// the water puts the shore in shade. Draw the actual two elevation
// surveys into one orthographic atlas. Its depth extends almost 10 km
// towards the sun and its cached view is independent of the road camera.
export const extent=2560
const shader=/* wgsl */`
${marineVeil}
struct Survey {project:mat4x4f, chart:f32, axle:f32, across:f32};
struct LightPoint {@builtin(position) pos:vec4f,@location(0) sky:f32};
@group(0) @binding(0) var<uniform> survey:Survey;
@vertex fn ridge(@location(0) p:vec3f,@location(1) sector:f32)->LightPoint{
  let lap=floor((sector+survey.chart-survey.axle)/32400.+.5);
  let z=p.z+survey.chart-lap*32400.;
  let point=vec3f(p.xy,z);
  let sky=marineHaze(point,vec3f(survey.across,0.,survey.axle),survey.chart);
  return LightPoint(survey.project*vec4f(point,1.),sky);
}
@fragment fn receiver(point:LightPoint){
  // Keep the sunlit sea out of the shadow of the distant survey
  // until there is a distinct silhouette against the solar disc.
  if(point.sky>=.556){discard;}
}`

export function ridgeShadow(renderer,light,view,{type,read,compare,parameter,argument,samplers}){
  // Keep sub-texel contact detail in the three local cascades. Only much
  // larger separations should contribute at this scale. A four-point test
  // is sufficient in uniform areas. Search a disc where blockers far from
  // the receiver produce a visible solar penumbra.
  const filter=wgslFn(`
fn horizonLight(world:vec3f,projection:mat4x4f,depth:${type})->f32{
  let p=(projection*vec4f(world,1.)).xyz;
  let edge=max(abs(p.x),abs(p.y));
  if(edge>.979||p.z>=1.||p.z<=0.){return 1.;}
  let res=f32(textureDimensions(depth).x);
  let uv=(p.xy*vec2f(.5,-.5)+.5)*res-.5;
  let cell=vec2i(uv);
  let hit=vec4f(sunDepth(depth,cell),sunDepth(depth,cell+vec2i(1,0)),
                sunDepth(depth,cell+vec2i(0,1)),sunDepth(depth,cell+vec2i(1)));
  let line=(hit-vec4f(p.z))*${extent*6}.;
  let far=max(max(line.x,line.y),max(line.z,line.w));
  if(far<4.){return 1.;}
  let d=smoothstep(vec4f(4.),vec4f(17.),line);
  let g=fract(uv);
  let v=mix(d.xz,d.yw,g.x);
  var shade=mix(v.x,v.y,g.y);
  let radius=.00471*far*res/${extent*2}.;
  if(radius>1.){
    var arc=vec2f(1.,0.);
    var sum=0.;
    for(var i=0;i<12;i++){
      let q=vec2i(uv+.5+arc*sqrt((f32(i)+.47)/12.)*radius);
      sum+=smoothstep(4.,17.,(sunDepth(depth,q)-p.z)*${extent*6}.);
      arc=vec2f(-.737369*arc.x-.67549*arc.y,.67549*arc.x-.737369*arc.y);
    }
    shade=mix(shade,sum/12.,.84*smoothstep(1.,3.,radius));
  }
  return 1.-shade*(1.-smoothstep(.69,.979,edge));
}`,[read])

  // A single filtered tap on the shared atlas covers the car. A texel
  // at this scale is larger than the wheelbase on a phone.
  const tap=wgslFn(`
fn ridgeAtCar(centre:vec3f,m:mat4x4f,d:${type}${parameter})->f32{
  let p=(m*vec4f(centre,1.)).xyz;
  return sunCompare(d,p.xy*vec2f(.5,-.5)+.5,p.z+.00078${argument});
}`,[compare])
  const device=renderer.backend.device
  const module=device.createShaderModule({code:shader})
  const pipeline=device.createRenderPipeline({
    label:'Sun / high ridges',layout:'auto',
    vertex:{entryPoint:'ridge',module,buffers:[
      {arrayStride:12,attributes:[{format:'float32x3',offset:0,shaderLocation:0}]},
      {arrayStride:4,attributes:[{format:'float32',offset:0,shaderLocation:1}]}
    ]},
    fragment:{entryPoint:'receiver',module,targets:[]},
    primitive:{topology:'triangle-list',cullMode:'none'},
    depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'greater'}
  })
  const values=new Float32Array(20)
  const params=makeBuffer(device,values.byteLength,GPUBufferUsage.UNIFORM)
  const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
    entries:[{binding:0,resource:{buffer:params}}]})
  const camera={matrixWorld:new T.Matrix4(),matrixWorldInverse:new T.Matrix4(),projectionMatrix:view.projected.value}
  const target={isPlanar:true,width:view.node.value.image.width}
  const cache=new WeakMap()
  function bindings(geo){
    if(cache.has(geo))return cache.get(geo)
    const index=gpuAttribute(renderer,geo.index,'INDEX')
    const args=gpuAttribute(renderer,geo.indirect,'INDIRECT')
    const position=gpuAttribute(renderer,geo.attributes.position,'VERTEX')
    const sector=gpuAttribute(renderer,geo.attributes.sector,'VERTEX')
    const data={index,args,position,sector}
    cache.set(geo,data)
    return data
  }
  const factor=world=>filter(world,view.projected,view.node)
  function draw(enc,origin,peaks,film){
    if(!film&&view.axis.dot(light.dir.value)>1-.00000145&&view.pos.distanceTo(origin)<142)return 0
    const proj=view.set(origin,light.dir.value)
    camera.matrixWorld.setPosition(origin)
    peaks.cull(camera,target,enc)
    proj.toArray(values,0)
    values.set([light.chart.value,origin.z,origin.x],16)
    device.queue.writeBuffer(params,0,values)
    const pass=enc.beginRenderPass({label:'Sun / valley',colorAttachments:[],
      depthStencilAttachment:{view:view.view,depthLoadOp:'clear',depthClearValue:0,depthStoreOp:'store'}})
    pass.setPipeline(pipeline)
    pass.setBindGroup(0,group)
    let count=0
    for(const mesh of peaks.parts){
      if(!mesh.visible)continue
      const {position,sector,index,args}=bindings(mesh.geometry)
      pass.setVertexBuffer(0,position)
      pass.setVertexBuffer(1,sector)
      pass.setIndexBuffer(index,'uint32')
      pass.drawIndexedIndirect(args,0)
      count++
    }
    pass.end()
    return count
  }
  return {factor,draw,atCar:()=>tap(light.axle,view.projected,view.node,...samplers)}
}
