// A planar reflection has its own projection. Keep sampling the old
// projection with this frame's waves while its parallax error is small.
// Near banks, a cut and the first glimpse of a lake get a fresh view.
const width=128,height=72
export class WaterView{
  constructor(){
    this.sample=-100
    this.drawn=-100
    this.area=0
    this.near=Infinity
    this.start=0
  }
  accept(frame,count,metres){
    if(frame<this.start||frame<=this.sample)return
    if(this.sample>=this.start&&count&&this.area===0&&frame>this.drawn)this.drawn=-100
    this.sample=frame
    this.area=count/(width*height)
    this.near=metres
  }
  reuse(frame,cut,speed,dt){
    if(cut)this.start=frame
    // No fresh reading (including devices without timestamp queries).
    if(this.sample<this.start||frame-this.sample>4||dt>.06)return false
    const age=frame-this.drawn
    if(this.area===0)return age<8
    if(this.near<25&&this.area>.003)return false
    // Reflecting distant peaks tolerates more lateral motion than
    // reflecting a nearby abutment. Limit age even at a standstill.
    const range=this.near*(this.area>.042?.027:.049)
    return age<5&&age*Math.abs(speed)*dt<Math.max(.84,range)
  }
}

// Read a sparse grid of the jittered velocity attachment. The same
// eight bytes as the frame timer's spare space hold both counters.
const code=`
@group(0) @binding(0) var path:texture_2d<f32>;
struct Reading{ water:atomic<u32>, closeness:atomic<u32> }
@group(0) @binding(1) var<storage,read_write> reading:Reading;
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u){
  let uv=(vec2f(id.xy)+.5)/vec2f(${width},${height});
  let p=textureLoad(path,vec2i(uv*vec2f(textureDimensions(path))),0);
  if(p.w>1.5){
    atomicAdd(&reading.water,1u);
    atomicMax(&reading.closeness,u32(512.-clamp(p.z,0.,512.)));
  }
}`
export function waterMeter(renderer){
  const {device}=renderer.backend
  const pipeline=device.createComputePipeline({layout:'auto',label:'Lake / visible area',
    compute:{module:device.createShaderModule({code}),entryPoint:'main'}})
  const buffer=device.createBuffer({size:8,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC})
  const groups=new WeakMap(),view=new WaterView()
  function read(image,frame){
    return (encoder,slot,offset)=>{
      const path=renderer.backend.get(image.textures[1]).texture
      let group=groups.get(path)
      if(!group){
        group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
          entries:[{binding:0,resource:path.createView()},{binding:1,resource:{buffer}}]})
        groups.set(path,group)
      }
      encoder.clearBuffer(buffer)
      const pass=encoder.beginComputePass({label:'Lake / visible area'})
      pass.setPipeline(pipeline)
      pass.setBindGroup(0,group)
      pass.dispatchWorkgroups(width/8,height/8)
      pass.end()
      encoder.copyBufferToBuffer(buffer,0,slot,offset,8)
      return ([count,close])=>view.accept(frame,count,512-close)
    }
  }
  return {view,read}
}
