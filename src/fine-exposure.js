export const fineExposure=/* wgsl */`
// Very thin objects can cross dozens of otherwise stationary pixels.
// Bin the centres of their moving samples along the open shutter. One
// depth-prioritised hint per 8x8 block lets the second pass recover
// motion even at pixels where the centre of the shutter sees the lake.
@group(0) @binding(9) var<storage,read_write> claims:array<atomic<u32>>;
@group(0) @binding(10) var<storage,read> trails:array<u32>;
fn filament(f:vec4f)->bool{return f.w< -.25&&f.w> -.75&&f.z>0.;}
fn seeded(v:vec4f)->bool{return any((v<vec4f(-.25))&(v>vec4f(-.75)));}
// A 3x3 clipping neighbourhood in accumulate() can also admit previous
// silhouettes one pixel beyond the bilinear footprint of the new layer.
fn crosses(pos:vec2f,res:vec2f)->bool{
  let st=(floor(pos)+.75)/res;
  let a=textureGather(3,flow,linear,st,vec2i(-1,-1));
  let b=textureGather(3,flow,linear,st,vec2i(0,-1));
  let c=textureGather(3,flow,linear,st,vec2i(-1,0));
  let d=textureGather(3,flow,linear,st);
  return seeded(a)||seeded(b)||seeded(c)||seeded(d);
}
fn blockAt(p:vec2u,size:vec2u)->u32 {
  return (p.y/8u)*((size.x+7u)/8u)+p.x/8u;
}
fn claim(pos:vec2i,uv:vec2f,res:vec2f,size:vec2u,offset:vec2f){
  let span=length(offset);
  if(span<3.||lens.cut>.5||lens.strength<=0.){return;}
  let n=i32(ceil(min(127.,span)/4.));
  let reach=offset*min(1.,127./span);
  // 23 bits address over eight million texels on the primary grid.
  let priority=(min(511u,u32(span*4.))<<23u)|u32(pos.x+pos.y*i32(res.x));
  var lastBin=0xffffffffu;
  for(var j=0;j<=n;j++){
    let q=vec2u(max(vec2f(0.),uv*vec2f(size)+(f32(j)/f32(n)-.5)*reach));
    if(all(q<size)){
      let bin=blockAt(q,size);
      if(bin!=lastBin){atomicMax(&claims[bin],priority);lastBin=bin;}
    }
  }
}
// Integrate just the moving layer in scene-linear light. The mountain and
// water keep their own velocity. Reconstruct the narrow gap behind a stem
// with the closest uncovered samples on either side of it.
fn overlay(p:vec2u,uv:vec2f,path:vec4f,res:vec2f,size:vec2u,base:vec3f)->vec3f{
  if(path.z<0.){return base;}
  let key=trails[blockAt(p,size)];
  if(key==0u){return base;}
  let index=key&0x7fffffu;
  let stem=filament(path);
  let hint=select(textureLoad(flow,vec2i(i32(index)%i32(res.x),i32(index)/i32(res.x)),0),path,stem);
  // Close foliage and ground already share the flower's shutter. Do
  // not punch sharp blades through them while repairing a distant gap.
  var cover=select(smoothstep(1.28,2.6,path.z/hint.z),1.,stem||path.z<.025);
  if(cover<=0.){return base;}
  let motion=(hint.xy+lens.jitter/res)*lens.shutter;
  let extent=length(motion*vec2f(size));
  let delta=motion*min(1.,127./max(1.,extent));
  let spread=length(delta*res);
  let n=clamp(i32(ceil(1.45*spread)),7,65);
  var ink=vec3f(0.);
  var count=0.;
  var left=vec4f(0.);
  var right=vec4f(0.);
  var l=0.;
  var r=0.;
  let pos=uv*res-lens.jitter;
  let maxPos=vec2i(res)-1;
  let dither=fract(52.982*fract(dot(vec2f(p)+lens.frame*.73,vec2f(.06711,.005837))));
  for(var i=0;i<n;i++){
    let f=(f32(i)+.14+.72*dither)/f32(n)-.5;
    let k=clamp(vec2i(pos+delta*res*f),vec2i(0),maxPos);
    let m=textureLoad(flow,k,0);
    if(filament(m)){
      if(path.z<.025||m.z<path.z*1.17){
        ink+=textureLoad(last,k,0).rgb;
        count+=1.;
      }
    }else if(stem&&(f<0.||r==0.)){
      let alpha=select(smoothstep(1.28,2.6,m.z/hint.z),1.,m.z>=0.&&m.z<.025);
      let plate=vec4f(alpha*textureLoad(last,k,0).rgb,alpha);
      if(f<0.){left=plate;l=1./(.015-f);}
      else{right=plate;r=1./(.015+f);}
    }
  }
  var background=base;
  if(stem){
    if(l+r<=0.){return base;}
    let plate=(left*l+right*r)/(l+r);
    if(plate.a<.01){return base;}
    background=plate.rgb/plate.a;
    cover=plate.a;
  }else{
    // The reconstruction filter may see the stem in a neighbouring
    // texel. Its colour is already included in the moving integral.
    if(crosses(pos,res)){
      background=textureLoad(last,clamp(vec2i(pos),vec2i(0),maxPos),0).rgb;
    }
  }
  let c=background+(ink-count*background)/f32(n);
  return mix(base,c,cover*lens.strength*smoothstep(2.,7.,extent));
}
`
