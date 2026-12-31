// Leave the coarser levels at the tail of the index buffer. The dense
// foreground and water grids are rebuilt directly into the head for
// the current lens. The shadow pass retains its own static index copy.
import * as T from 'three/webgpu'
import {countIndirect,gpuAttribute,indirect,makeBuffer} from './gpu.js'

const shader=/* wgsl */`
struct Box{ centre:vec4f, span:vec4f }
@group(0) @binding(0) var<uniform> planes:array<vec4f,6>;
@group(0) @binding(1) var<storage,read> boxes:array<Box>;
@group(0) @binding(2) var<storage,read_write> index:array<u32>;
@group(0) @binding(3) var<storage,read_write> args:array<atomic<u32>>;
var<workgroup> cursor:u32;
@compute @workgroup_size(128)
fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) i:u32){
  let box=boxes[group.x];
  let shape=u32(box.span.w);
  let nx=1u+(shape&7u);
  let ny=1u+((shape>>3u)&15u);
  let cells=nx*ny;
  if(i==0u){
    var keep=true;
    for(var j=0u;j<6u;j++){
      let p=planes[j];
      if(dot(p.xyz,box.centre.xyz)+p.w+dot(abs(p.xyz),box.span.xyz)<0.){keep=false;}
    }
    cursor=0xffffffffu;
    if(keep){cursor=atomicAdd(&args[0],cells*6u);}
  }
  workgroupBarrier();
  if(cursor==0xffffffffu||i>=cells){return;}
  let stride=shape>>7u;
  let a=u32(box.centre.w)+i%nx+(i/nx)*stride;
  let b=a+stride;
  let dest=cursor+i*6u;
  index[dest]=a; index[dest+1]=a+1u; index[dest+2]=b;
  index[dest+3]=b; index[dest+4]=a+1u; index[dest+5]=b+1u;
}`

export function gridView(renderer){
  const {device}=renderer.backend
  const pipeline=device.createComputePipeline({label:'Land and water / index visible cells',layout:'auto',
    compute:{module:device.createShaderModule({code:shader}),entryPoint:'main'}})
  const data=new Float32Array(24)
  const direct=new Uint32Array([0,1,0,0,0])
  const input=new WeakMap()
  const pending=[]
  const vp=new T.Matrix4(),frustum=new T.Frustum()
  function create(mesh){
    const geo=mesh.geometry
    const bounds=geo.userData.cells
    const view=makeBuffer(device,96,GPUBufferUsage.UNIFORM)
    const boxes=makeBuffer(device,bounds.byteLength)
    device.queue.writeBuffer(boxes,0,bounds)
    const args=indirect(renderer,geo,0,1)
    const vertices=gpuAttribute(renderer,geo.index,'INDEX')
    const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[view,boxes,vertices,args].map((buffer,binding)=>({binding,resource:{buffer}}))})
    mesh.onAfterRender=countIndirect
    geo.addEventListener('dispose',()=>{
      view.destroy();boxes.destroy()
      // r188 releases ordinary attributes and the index, but does not
      // include the separate indirect command when disposing a geometry.
      renderer._attributes.delete(geo.indirect)
    })
    const set={args,view,bind,groups:bounds.length/8}
    input.set(mesh,set)
    return set
  }
  function begin(camera){
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(vp,T.WebGPUCoordinateSystem,true)
    pending.length=0
  }
  const prepare=mesh=>input.get(mesh)||create(mesh)
  function submit(mesh,dz,tier=0){
    const set=prepare(mesh)
    const {args,view}=set
    const coarse=tier&&mesh.geometry.userData.lod[tier]
    direct[0]=coarse?coarse.count:0
    direct[2]=coarse?coarse.start:0
    device.queue.writeBuffer(args,0,direct)
    if(coarse)return
    for(let i=0;i<6;i++){
      const p=frustum.planes[i]
      p.normal.toArray(data,i*4)
      data[i*4+3]=p.constant+p.normal.z*dz
    }
    device.queue.writeBuffer(view,0,data)
    pending.push(set)
  }
  function finish(enc){
    if(!pending.length)return
    const pass=enc.beginComputePass({label:'Land and water / visible patches'})
    pass.setPipeline(pipeline)
    for(const set of pending){
      pass.setBindGroup(0,set.bind)
      pass.dispatchWorkgroups(set.groups)
    }
    pass.end()
  }
  return {begin,submit,finish,prepare}
}
