// Directional spectrum. Integer wave numbers make both derivatives periodic
// at the 96 m tile edge. Use deep-water dispersion for the phase, and carry
// a compression estimate for whitecaps. No read-back on the draw path.
import * as T from 'three/webgpu'
import {texture} from 'three/tsl'
import {rng,TAU} from './route.js'
import {makeBuffer} from './gpu.js'

const waveCode=`
@group(0) @binding(0) var outField:texture_storage_2d<rgba16float,write>;
@group(0) @binding(1) var<storage,read> spectrum:array<vec4f,28>;
@group(0) @binding(2) var<uniform> phases:array<vec4f,7>;
@compute @workgroup_size(8,8)
fn waves(@builtin(global_invocation_id) p:vec3u){
  let q=(vec2f(p.xy)+.5)*96./vec2f(textureDimensions(outField));
  var slope=vec2f(0.);
  var crest=0.;
  var y=0.;
  for(var i=0u;i<28u;i++){
    let k=spectrum[i];
    let a=dot(k.xy,q)+phases[i/4u][i%4u];
    let h=sin(a)*k.z;
    slope+=cos(a)*k.xy*k.z;
    crest+=k.w*h;
    y+=h;
  }
  textureStore(outField,p.xy,vec4f(slope,y,crest));
}`

export function waves(renderer){
  const {device}=renderer.backend
  const N=384,map=new T.StorageTexture(N,N)
  map.name='Water / wind spectrum'
  map.type=T.HalfFloatType
  map.generateMipmaps=false
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=map.minFilter=T.LinearFilter
  renderer.initTexture(map)
  const spectrum=new Float32Array(28*4),phase=new Float32Array(28),info=[]
  const rand=rng(752)
  for(let i=0;i<28;i++){
    const az=.24+(rand()-.5)*1.64
    const periods=6.2*Math.pow(15,i/28)
    const waveNumber=v=>Math.round(periods*v)*TAU/96
    const x=waveNumber(Math.cos(az)),y=waveNumber(Math.sin(az)),k=Math.hypot(x,y)
    const amplitude=(.0043+rand()*.0131)/k
    spectrum.set([x,y,amplitude,k],4*i)
    info.push([rand()*TAU,Math.sqrt(9.81*k)])
  }
  const table=makeBuffer(device,spectrum.byteLength)
  device.queue.writeBuffer(table,0,spectrum)
  const drift=makeBuffer(device,phase.byteLength,GPUBufferUsage.UNIFORM)
  const program=device.createShaderModule({label:map.name,code:waveCode})
  const pipeline=device.createComputePipeline({layout:'auto',compute:{module:program,entryPoint:'waves'}})
  const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
    {binding:0,resource:renderer.backend.get(map).texture.createView()},
    {binding:1,resource:{buffer:table}},{binding:2,resource:{buffer:drift}}
  ]})
  return {map,read:pos=>texture(map,pos.div(96)),update(t){
    for(let i=0;i<28;i++)phase[i]=(info[i][0]-t*info[i][1])%TAU
    device.queue.writeBuffer(drift,0,phase)
    const enc=device.createCommandEncoder(),pass=enc.beginComputePass({label:map.name})
    pass.setPipeline(pipeline);pass.setBindGroup(0,bind)
    pass.dispatchWorkgroups(N/8,N/8)
    pass.end()
    device.queue.submit([enc.finish()])
  }}
}
