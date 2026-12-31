// Project seed heads into the middle cascade and the taller pine and shrub
// silhouettes into the outer two from the same light-facing root positions.
// No readback, matrix expansion or CPU traversal of the individual stems.
const code=`
struct Plant {site:vec4f, extra:vec4f};
struct Sun {projection:mat4x4f, axis:vec4f};
struct Vertex {@builtin(position) clip:vec4f, @location(0) uv:vec2f};
@group(0) @binding(0) var<uniform> sun:Sun;
@group(0) @binding(1) var<storage,read> roots:array<Plant>;
@group(0) @binding(2) var greys:texture_2d<f32>;
@group(0) @binding(3) var leaves:sampler;
@vertex fn project(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->Vertex{
  var out:Vertex;
  let item=roots[i];
  let root=item.site.xyz;
  let size=item.extra.x;
  let crown=item.extra.y>=4.&&item.extra.y<8.;
  if(size<sun.axis.w||abs(root.z-sun.axis.z)>select(148.,554.,crown)){
    out.clip=vec4f(2.,2.,2.,1.);
    out.uv=vec2f(0.);
    return out;
  }
  let st=vec2f(f32(v&1u),f32(v>>1u));
  let width=item.site.w*select(.71+.22*fract(item.extra.z*2.185),.919,crown);
  let d=sun.axis.xy*width*(st.x-.5);
  let tilt=step(15.5,item.extra.y)*(.356+.507*(fract(item.extra.z*35.456)-.25));
  let p=root+vec3f(d.x,0.,d.y)+vec3f(tilt,1.-.271*tilt,.387*tilt)*(st.y*size);
  let variety=f32(u32(item.extra.y)%4u);
  out.uv=st*vec2f(.242,.48)+vec2f(.004+variety*.25,select(.51,.01,crown));
  out.clip=sun.projection*vec4f(p,1.);
  return out;
}
@fragment fn cut(v:Vertex){
  if(textureSample(greys,leaves,v.uv).a<.355){discard;}
}`
export function tuftShadow(renderer,map,roots){
  const {device}=renderer.backend
  const shader=device.createShaderModule({label:'Tussock / shadow',code})
  const pipe=device.createRenderPipeline({
    label:'Tussock / light-space silhouette',layout:'auto',
    vertex:{module:shader,entryPoint:'project'},
    fragment:{module:shader,entryPoint:'cut',targets:[]},
    primitive:{topology:'triangle-strip',cullMode:'none'},
    depthStencil:{depthWriteEnabled:true,depthCompare:'greater',format:'depth32float'}
  })
  const data=new Float32Array(20)
  const layers=[1,2].map(()=>device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}))
  renderer.initTexture(map)
  const view=renderer.backend.get(map).texture.createView()
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear'})
  const groups=layers.map(sun=>device.createBindGroup({
    layout:pipe.getBindGroupLayout(0),
    entries:[{buffer:sun},{buffer:roots},view,sampler].map((resource,binding)=>({binding,resource}))
  }))
  return (pass,layer,cascade,meadow,trees,size)=>{
    if(!size)return 0
    layer.projected.value.toArray(data)
    const {x,z}=layer.axis,s=Math.hypot(x,z)
    data[16]=z/s;data[17]=-x/s;data[18]=layer.pos.z
    data[19]=cascade===1?.104:1.27
    device.queue.writeBuffer(layers[cascade-1],0,data)
    pass.setPipeline(pipe)
    pass.setBindGroup(0,groups[cascade-1])
    let draws=0
    if(cascade===1&&meadow){pass.draw(4,meadow);draws++}
    const first=cascade===1?trees:meadow
    if(size>first){pass.draw(4,size-first,0,first);draws++}
    return draws
  }
}
