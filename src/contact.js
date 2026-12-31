// Short-range horizon occlusion complements the static body bake. Two
// opposite half-rays per slice, with the same rotated pattern in a film
// exposure and a moving frame. Linear depth guards every upsampling tap.
import * as T from 'three/webgpu'

const program=/* wgsl */`
struct Camera{near:f32,far:f32,focus:f32,jitter:f32}
@group(0) @binding(0) var z:texture_depth_2d;
@group(0) @binding(1) var<uniform> camera:Camera;
@group(0) @binding(2) var result:texture_storage_2d<rgba16float,write>;
@group(0) @binding(3) var colour:texture_2d<f32>;
@group(0) @binding(4) var contact:texture_2d<f32>;

fn depth(p:vec2i)->f32{
  let value=textureLoad(z,p,0);
  return camera.near/mix(camera.near/camera.far,1.,value);
}
fn vectorP(p:vec2i,size:vec2f,d:f32)->vec3f{
  return vec3f(((vec2f(p)+.5)-size*.5)*vec2f(1.,-1.)*camera.focus,-1.)*d;
}
fn tangent(p:vec2i,axis:vec2i,centre:vec3f,size:vec2f)->vec3f{
  let plus=depth(p+axis);let minus=depth(p-axis);
  let back=abs(plus+centre.z)>abs(minus+centre.z);
  let tap=select(p+axis,p-axis,back);
  let side=vectorP(tap,size,select(plus,minus,back));
  return select(side-centre,centre-side,back);
}
@compute @workgroup_size(8,8) fn horizons(@builtin(global_invocation_id)id:vec3u){
  if(any(id.xy>=textureDimensions(result))){return;}
  let size=vec2f(textureDimensions(z));
  let p=vec2i(id.xy)*2;
  let d=depth(p);
  if(d>96.){
    textureStore(result,id.xy,vec4f(0.,d,0.,0.));
    return;
  }
  let centre=vectorP(p,size,d);
  let across=tangent(p,vec2i(1,0),centre,size);
  let up=tangent(p,vec2i(0,-1),centre,size);
  let nn=cross(across,up);
  let n=nn*inverseSqrt(max(1.e-26,dot(nn,nn)));
  let radius=clamp(d*.107,.075,1.57);
  let screenRadius=clamp(radius/(camera.focus*d),6.,117.);
  let seed=fract(52.982*fract(dot(vec2f(id.xy)+camera.jitter*18.973,vec2f(.0671106,.0058371))));
  let angle=seed*1.0472;
  let steps=array<f32,5>(.028,.076,.192,.418,.799);
  var occ=0.;
  for(var j=0;j<3;j++){
    let a=angle+f32(j)*1.0471976;
    let line=vec2f(cos(a),sin(a));
    for(var k=0;k<2;k++){
      var height=0.;
      let way=select(-1.,1.,k==0);
      for(var i=0;i<5;i++){
        let f=steps[i]*(.73+.50*fract(seed+f32(i)*.61));
        let q=p+vec2i(round(way*line*(1.+f*screenRadius)));
        let t=vectorP(q,size,depth(q))-centre;
        let r2=dot(t,t);
        let along=(dot(n,t)-.0007)*inverseSqrt(max(1.e-8,r2));
        let range=saturate(1.-r2/(radius*radius));
        height=max(height,(along-.063)*range);
      }
      occ+=height;
    }
  }
  let amount=min(.723,occ*.212)*(1.-smoothstep(52.,96.,d));
  textureStore(result,id.xy,vec4f(amount,d,0.,0.));
}

@compute @workgroup_size(8,8) fn soften(@builtin(global_invocation_id)id:vec3u){
  if(any(id.xy>=textureDimensions(result))){return;}
  let p=vec2i(id.xy);
  let d=depth(p);
  let c=textureLoad(colour,p,0).rgb;
  var v=0.;
  if(d<96.){
    let base=p/2;
    let delta=p-base*2;
    var sum=0.;
    var weights=.001;
    for(var i=0;i<4;i++){
      let step=vec2i(i&1,i/2);
      let tap=textureLoad(contact,base+step,0).xy;
      let screen=vec2f(step*2-delta);
      let diff=abs(d-tap.y)/max(.042*d,.008);
      let w=(1.-smoothstep(.17,1.45,diff))/(.54+dot(screen,screen));
      sum+=tap.x*w;
      weights+=w;
    }
    v=sum/weights;
  }
  // Occlusion removes skylight. Leave strong direct sun and glints alone.
  let correction=1.-v*(.88-.573*smoothstep(.059,.483,dot(c,vec3f(.21,.71,.08))));
  textureStore(result,p,vec4f(c*correction,1.));
}
`

export function contactPass(renderer){
  const {device}=renderer.backend
  const module=device.createShaderModule({label:'Ground contact',code:program})
  const pipeline=entryPoint=>device.createComputePipeline({label:entryPoint,layout:'auto',compute:{module,entryPoint}})
  const trace=pipeline('horizons'),expand=pipeline('soften')
  const camera=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  const data=new Float32Array(4)
  function makeTarget(w,h){
    const t=new T.StorageTexture(w,h)
    t.type=T.HalfFloatType
    t.generateMipmaps=false
    renderer.initTexture(t)
    return t
  }
  const cache=new WeakMap()
  function create(target){
    if(cache.has(target))return cache.get(target)
    const {width:w,height:h}=target
    const out=makeTarget(w,h),scratch=makeTarget(Math.ceil(w/2),Math.ceil(h/2))
    let steps
    function prepare(){
      const view=t=>renderer.backend.get(t).texture.createView({mipLevelCount:1})
      const depth=view(target.depthTexture)
      const group=(pipe,bindings)=>device.createBindGroup({layout:pipe.getBindGroupLayout(0),
        entries:bindings.map((resource,binding)=>({binding,resource}))})
      const a=group(trace,[depth,{buffer:camera},view(scratch)])
      const b=group(expand,[depth,{buffer:camera},view(out),view(target.texture),view(scratch)])
      return [[trace,a,16],[expand,b,8]]
    }
    function draw(lens,frame,resolveHeight=0){
      steps??=prepare()
      data.set([lens.near,lens.far,2/((resolveHeight||h)*lens.projectionMatrix.elements[5]),frame%16])
      device.queue.writeBuffer(camera,0,data)
      const batch=device.createCommandEncoder({label:'Ground contact'})
      for(const [pipe,bind,span] of steps){
        const pass=batch.beginComputePass()
        pass.setPipeline(pipe);pass.setBindGroup(0,bind)
        pass.dispatchWorkgroups(Math.ceil(w/span),Math.ceil(h/span));pass.end()
      }
      // A centred insert viewport can feed another lens. Keep its
      // original texture binding intact for the screen and the GPU cache.
      if(resolveHeight){
        batch.copyTextureToTexture({texture:renderer.backend.get(out).texture},
          {texture:renderer.backend.get(target.texture).texture},[w,h])
      }
      device.queue.submit([batch.finish()])
      return out
    }
    const layer={texture:out,draw}
    cache.set(target,layer)
    target.addEventListener('dispose',()=>{
      out.dispose();scratch.dispose()
      cache.delete(target)
    })
    return layer
  }
  return {create,dispose(){camera.destroy()}}
}
