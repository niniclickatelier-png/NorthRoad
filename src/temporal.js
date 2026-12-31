import {contactPass} from './contact.js'
import {targetLifetime} from './gpu.js'
import {compactGraphics} from './picture.js'
import {fineExposure} from './fine-exposure.js'
import {rollingRadius} from './stance.js'
import {mirrorPlane} from './rearview.js'
import {exposure,pupilSample} from './optics.js'
// The primary view alone writes motion. A cubemap, wing mirror or water
// reflection must never advance the previous car pose. Cache the product
// in double precision before upload so a millimetre is still a millimetre
// after thirty kilometres of driving.
import * as T from 'three/webgpu'
import {Fn,clipSpace,output,positionLocal,uniform,vec4,vec2,varying,mrt} from 'three/tsl'
import {halton,develop,cameraTarget} from './develop.js'
import {arcadeDisplay} from './encounters/raster-drive.js'

export function motion(coachwork){
  const poses=new WeakMap(),view=new T.Matrix4(),now=new T.Matrix4()
  let serial=0,origin=0,primary
  const transform=uniform(new T.Matrix4()).onObjectUpdate(({object,camera})=>{
    // Auxiliary cameras may share this pipeline, never its exposure history.
    if(camera!==primary)return object.matrixWorld
    let data=poses.get(object)
    if(!data){
      data={last:new T.Matrix4(),transform:new T.Matrix4(),n:-1}
      poses.set(object,data)
    }
    if(data.n!==serial){
      const old=data.n===serial-1
      // Most objects carry the tile translation in matrixWorld. Compute-
      // generated roots and mountain vertices carry it in positionLocal.
      if(old&&object.userData.bakedOrigin)data.last.elements[14]+=data.origin-origin
      data.transform.multiplyMatrices(view,old?data.last:object.matrixWorld)
      data.origin=origin
      data.last.copy(object.matrixWorld)
      data.n=serial
    }
    return data.transform
  })
  // The gloves deform independently of the car's rigid body.
  const point=Fn(builder=>builder.material.lastPoseNode??positionLocal)()
  const previous=varying(transform.mul(vec4(point,1)))
  const screen=clipSpace.xy.div(clipSpace.w)
  const flow=screen.sub(previous.xy.div(previous.w.max(.005))).mul(vec2(.5,-.5))
  // A laminated windshield leaves the velocity of the landscape intact.
  // Separate the camera vehicle from scenery crossing behind its edges.
  // -1…-4 identify the rims and -5…-8 their stationary brake calipers.
  // Values below -8 carry the previous viewing depth for the body.
  const part=uniform(0).onObjectUpdate(({object})=>object.userData.wheel!==undefined?
    1+object.userData.wheel:object.userData.upright!==undefined?
    5+object.userData.upright:coachwork.has(object)?-1:object.userData.water?-2:0)
  const z=previous.w.max(.021)
  const key=part.greaterThan(0).select(part.negate(),part.equal(-1).select(z.add(8).negate(),z))
  // The water is opaque. Tag its motion pixels so the next reflection
  // uses the visible footprint, including hills and bridge occlusion.
  const mask=Fn(builder=>builder.material.receiverNode??part.equal(-2).select(2,output.a.step(.995)))()
  const channels=mrt({output,path:vec4(flow,key,mask)})
  // Match the empty colour target so the sky writes motion in gaps.
  channels.setClearColor('path',0,0)
  channels.setBlendMode('path',channels.getBlendMode('output'))
  return {channels,targets:targetLifetime(),start(camera,cut,offset){
    primary=camera
    origin=offset
    now.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    if(cut)view.copy(now)
    serial++
  },end(){view.copy(now)}}
}

const shader=/* wgsl */`
struct Axle{ forward:mat4x4f, inverse:mat4x4f }
struct Lens{ jitter:vec2f, near:f32, far:f32, cut:f32, shutter:f32, frame:f32, strength:f32,
             turn:f32, focus:f32, aperture:f32, density:f32, wheels:array<Axle,4>, shadowToLast:mat4x4f,
             rear:mat3x3f, wing:mat3x3f, stillWeight:f32, reaching:f32 }
@group(0) @binding(0) var image:texture_2d<f32>;
@group(0) @binding(1) var flow:texture_2d<f32>;
@group(0) @binding(2) var depth:texture_depth_2d;
@group(0) @binding(3) var last:texture_2d<f32>;
@group(0) @binding(4) var result:texture_storage_2d<rgba16float,write>;
@group(0) @binding(5) var linear:sampler;
@group(0) @binding(6) var<uniform> lens:Lens;
@group(0) @binding(7) var rearImage:texture_2d<f32>;
@group(0) @binding(8) var wingImage:texture_2d<f32>;
${fineExposure}

fn luminance(c:vec3f)->f32 {return dot(c,vec3f(.25,.5,.25));}
fn encode(c:vec3f)->vec3f {
  let t=c/(1.+luminance(c));
  return vec3f(luminance(t),t.r-t.b,t.g-(t.r+t.b)*.5);
}
fn decode(c:vec3f)->vec3f {
  let rb=c.x-c.z*.5;
  return max(vec3f(0.),vec3f(rb+c.y*.5,c.x+c.z*.5,rb-c.y*.5)/max(.015,1.-c.x));
}
// Catmull-Rom history, four bilinear and five narrow taps, without the
// four tiny corner lobes. Much less diffusion than linear re-sampling.
fn history(uv:vec2f,dims:vec2f)->vec4f {
  let p=uv*dims;
  let t=floor(p-.5)+.5;
  let f=p-t;
  let a=f*f*(1.-.5*f)-.5*f;
  let b=1.+f*f*(-2.5+1.5*f);
  let c=f*(.5+f*(2.-1.5*f));
  let d=.5*f*f*(f-1.);
  let e=b+c;
  let m=(t+c/e)/dims;
  let l=(t-1.)/dims;
  let r=(t+2.)/dims;
  let centre=textureSampleLevel(last,linear,m,0.);
  var col=centre.rgb*(e.x*e.y);
  col+=textureSampleLevel(last,linear,vec2f(l.x,m.y),0.).rgb*(a.x*e.y);
  col+=textureSampleLevel(last,linear,vec2f(r.x,m.y),0.).rgb*(d.x*e.y);
  col+=textureSampleLevel(last,linear,vec2f(m.x,l.y),0.).rgb*(e.x*a.y);
  col+=textureSampleLevel(last,linear,vec2f(m.x,r.y),0.).rgb*(e.x*d.y);
  return vec4f(max(vec3f(0.),col/(1.-(a.x+d.x)*(a.y+d.y))),centre.a);
}
fn wheelTag(z:f32)->bool{return z<0.&&z>= -8.;}
fn pavement(v:f32)->bool{return v>1.09&&v<1.41;}
// The car's contact patch and penumbra move with the car. Reproject just
// the penumbra in its frame. Inside both flat regions the aggregate stays
// in road space and can sweep by as fast as the wheels turn.
fn penumbra(tag:f32,st:vec2f)->bool{
  if(!pavement(tag)){return false;}
  let q=textureGather(3,flow,linear,st);
  return min(1.375,max(max(q.x,q.y),max(q.z,q.w)))-
         max(1.125,min(min(q.x,q.y),min(q.z,q.w)))>.046;
}
fn shadowMotion(uv:vec2f,z:f32)->vec2f{
  let prev=lens.shadowToLast*vec4f((uv-.5)*vec2f(2.,-2.),z,1.);
  return uv-(.5+prev.xy/prev.w*vec2f(.5,-.5));
}
fn exposureWeight(tag:f32,uv:vec2f,res:vec2f)->f32{
  if(!pavement(tag)){return 1.;}
  let other=textureSampleLevel(flow,linear,uv-lens.jitter/res,0.).w;
  return 1.-smoothstep(.022,.137,abs(tag-max(1.125,other)));
}
fn cubic(x:f32)->f32{
  if(x<1.){return 1.+x*x*(1.41*x-2.41);}
  return -.59*(x-1.)*(x-2.)*(x-2.);
}

// A group reconstructs eight display pixels per side. Their overlapping
// 3x3 filters touch a rectangle of at most ten primary samples per side.
// Transform those samples once. At the half-width floor the rectangle
// usually needs only 36 colour transforms instead of 576.
var<workgroup> colourTile:array<vec3f,100>;
@compute @workgroup_size(8,8) fn accumulate(@builtin(global_invocation_id)p:vec3u,
    @builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3u){
  let size=textureDimensions(result);
  let dims=vec2f(size);
  let res=vec2f(textureDimensions(image));
  let origin=vec2f(group.xy*8u);
  let base=vec2i(floor((origin+.5)/dims*res-lens.jitter))-1;
  let hi=vec2i(res)-1;
  if(lens.stillWeight<=0.){
    let end=vec2i(floor((origin+7.5)/dims*res-lens.jitter))+1;
    for(var slot=lane;slot<100u;slot+=64u){
      let q=base+vec2i(i32(slot%10u),i32(slot/10u));
      if(all(q<=end)){
        colourTile[slot]=encode(textureLoad(image,clamp(q,vec2i(0),hi),0).rgb);
      }
    }
    workgroupBarrier();
  }
  if(any(p.xy>=size)){return;}
  let uv=(vec2f(p.xy)+.5)/dims;
  let samplePos=uv*res-lens.jitter;
  let mid=vec2i(floor(samplePos));
  let centre=clamp(mid,vec2i(0),hi);
  let path=textureLoad(flow,centre,0);
  let z=textureLoad(depth,centre,0);
  let edge=penumbra(path.w,samplePos/res);
  var motion=path.xy+lens.jitter/res;
  if(edge){motion=shadowMotion(uv,z);}
  let distance=lens.near/mix(lens.near/lens.far,1.,z);
  // A frozen view stays at display resolution. Integrate in linear
  // light at the pixel centre without sharpening, temporal clipping
  // or reprojection. The first sample discards all driving history.
  if(lens.stillWeight>0.){
    let value=textureLoad(image,p.xy,0).rgb;
    var avg=value;
    if(lens.stillWeight<1.){
      avg=mix(textureLoad(last,p.xy,0).rgb,value,lens.stillWeight);
    }
    textureStore(result,p.xy,vec4f(avg,distance));
    return;
  }
  var sum=vec3f(0.);
  var second=vec3f(0.);
  var lo=vec3f(32.);
  var high=vec3f(-32.);
  var total=0.;
  var weighted=vec3f(0.);
  var nearest=vec3f(0.);
  if(filament(path)){claim(centre,uv,res,size,motion*dims*lens.shutter);}
  for(var j=-1;j<=1;j++){for(var i=-1;i<=1;i++){
    let k=mid+vec2i(i,j);
    let addr=k-base;
    let c=colourTile[addr.x+10*addr.y];
    if(i==0&&j==0){nearest=c;}
    sum+=c;
    second+=c*c;
    lo=min(lo,c);
    high=max(high,c);
    let disp=abs(vec2f(k)+.5-samplePos);
    let weight=cubic(disp.x)*cubic(disp.y);
    weighted+=weight*c;
    total+=weight;
  }}
  let current=clamp(weighted/total,lo,high);
  let dest=uv-motion;
  var colour=current;
  if(lens.cut<.5&&(!wheelTag(path.z)||lens.turn<.016)&&all(dest>vec2f(0.))&&all(dest<vec2f(1.))){
    let old=history(dest,dims);
    let mean=sum/9.;
    let spread=sqrt(max(vec3f(0.),second/9.-mean*mean));
    let speed=length(motion*dims);
    let stable=1.-smoothstep(.035,1.05,speed);
    // Even cubic reprojection attenuates grain when it falls between
    // history texels. Estimate that loss, in fractions of one texel.
    let rem=fract(motion*dims);
    let interp=dot(rem,1.-rem);
    let travel=smoothstep(.015,.48,interp);
    let upscale=saturate(1.93*(1.-res.x/dims.x));
    let refine=stable*mix(.63,1.,upscale);
    let box=spread*mix(1.12,2.44,stable)+vec3f(.0026,.003,.003);
    let allowance=refine*(spread*.64+vec3f(.004));
    let upper=min(high+allowance,max(current,mean+box));
    let lower=max(lo-allowance,min(current,mean-box));
    let prev=encode(old.rgb);
    let clipped=clamp(prev,lower,upper);
    let zOld=textureLoad(last,clamp(vec2i(dest*dims),vec2i(0),vec2i(size)-1),0).a;
    let oldDepth=select(select(-path.z-8.,path.z,path.z>0.),distance,wheelTag(path.z)||edge);
    let diff=min(abs(abs(zOld)-oldDepth),abs(abs(old.a)-oldDepth));
    let error=diff/max(.13,oldDepth);
    let reject=1.-smoothstep(.026,.118,error);
    let agree=1.-smoothstep(.041,.3,abs(current.x-clipped.x));
    // A jittered sample close to the centre of a display pixel carries
    // subpixel detail. Let it replace more history than one near the next
    // output pixel. Retain the cubic filter for disocclusions and travel.
    let offset=(vec2f(mid)+.5-samplePos)*dims/res;
    let footprint=exp2(-5.21*dot(offset,offset));
    let weight=1.-mix(.006,.193+upscale*.242,footprint);
    // A stationary dash still moves in and out of view behind the glove.
    // Drop the old foreground where the reach reveals a deeper surface.
    let uncovered=lens.reaching>.5&&path.z< -8.&&zOld<0.&&oldDepth+zOld>.07;
    let depthWeight=select(mix(reject,1.,stable*.969),0.,uncovered);
    let temporal=mix(.876,.726,smoothstep(.25,19.,speed))*mix(.42,1.,agree)*(1.-.39*travel);
    let confidence=mix(temporal,weight,refine)*depthWeight*select(exposureWeight(path.w,dest,res),1.,edge);
    // Resolve high-contrast moving edges from the existing footprint.
    // When a needle or glint drops between samples, sharpening the new
    // exposure a second time amplifies the sparkle on every other frame.
    let edgeContrast=smoothstep(.035,.137,spread.x);
    let gain=mix(.243*travel,-.21,edgeContrast);
    let detail=clamp(current+(current-mean)*gain,lo,high);
    let measured=mix(detail,nearest,refine*smoothstep(.013,.39,footprint)*depthWeight);
    colour=mix(measured,clipped,confidence);
  }
  textureStore(result,p.xy,vec4f(decode(colour),select(distance,-distance,path.z<0.)));
}

// A centred exposure spans 1/48 s independently of the presentation loop.
// Work in scene-linear light and reject taps from the other side of a
// silhouette. History is *always* the sharp reconstruction above.
// The car gives us velocity for the frame of the mirror, not for
// passing scenery in the glass. Sample the actual reflected image at
// display resolution. Leave a one-pixel border for edge reconstruction.
fn mirrorImage(source:texture_2d<f32>, plane:mat3x3f, roundLens:bool, uv:vec2f, dims:vec2f, fringe:vec3f)->vec3f {
  let m=plane*vec3f(uv*vec2f(2.,-2.)+vec2f(-1.,1.),1.);
  let pos=m.xy/m.z;
  let rim=length(pos);
  let dx=(plane[0].xy-pos*plane[0].z)*(.5/(m.z*dims.x));
  let dy=(plane[1].xy-pos*plane[1].z)*(.5/(m.z*dims.y));
  var color=vec3f(0.);
  for(var i=0u;i<4u;i++){
    let v=pos+select(-dx,dx,(i&1u)!=0u)+select(-dy,dy,(i&2u)!=0u);
    let q=select(v,v*(.948-.342*dot(v,v)),roundLens);
    color+=textureSampleLevel(source,linear,.5-q,0.).rgb;
  }
  color*=.25;
  let silver=select(.86*color,color*vec3f(.751,.813,.825)+.068*smoothstep(.39,.5,rim),roundLens);
  let margin=.5-select(max(abs(pos.x),abs(pos.y)),rim,roundLens);
  let step=max(length(dx),length(dy));
  return mix(fringe,silver,smoothstep(1.4*step,5.*step,margin));
}
@compute @workgroup_size(8,8) fn expose(@builtin(global_invocation_id)p:vec3u){
  let size=textureDimensions(result);
  if(any(p.xy>=size)){return;}
  let dims=vec2f(size);
  let uv=(vec2f(p.xy)+.5)/dims;
  let res=vec2f(textureDimensions(flow));
  if(lens.stillWeight>0.){
    textureStore(result,p.xy,vec4f(textureLoad(image,p.xy,0).rgb,1.));
    return;
  }
  let mid=clamp(vec2i(uv*res-lens.jitter),vec2i(0),vec2i(res)-1);
  let path=textureLoad(flow,mid,0);
  var motion=(path.xy+lens.jitter/res)*lens.shutter*dims;
  var receiver=path.w;
  if(penumbra(receiver,uv-lens.jitter/res)){
    motion=shadowMotion(uv,textureLoad(depth,mid,0))*lens.shutter*dims;
    receiver=1.;
  }else if(pavement(receiver)){
    receiver=clamp(textureSampleLevel(flow,linear,uv-lens.jitter/res,0.).w,1.125,1.375);
  }
  let extent=length(motion);
  let centre=textureLoad(image,p.xy,0);
  var color=centre.rgb;
  let radius=min(lens.aperture*abs(1.-lens.focus/max(.059,abs(centre.a))),dims.x*.00625);
  if(receiver< -.9){
    if(receiver< -1.5){color=mirrorImage(wingImage,lens.wing,true,uv,dims,color);}
    else{color=mirrorImage(rearImage,lens.rear,false,uv,dims,color);}
  }else if(wheelTag(path.z)&&lens.turn>.016){
    // At 65 km/h a spoke turns ~134 degrees in one frame. A straight
    // current-to-previous velocity is a chord through the tyre and fender.
    // Unproject onto the wheel, turn each sample about its axle, reproject.
    let upright=path.z< -4.;
    let rotor=select(path.z,path.z+4.,upright);
    let idx=clamp(i32(-rotor)-1,0,3);
    let wheel=lens.wheels[idx];
    let d=textureLoad(depth,mid,0);
    let q=vec4f(uv*vec2f(2.,-2.)+vec2f(-1.,1.),d,1.);
    let local=wheel.inverse*q;
    // A ray through a gap in the Fuchs wheel reaches the brake several
    // centimetres behind the face. The petal passing over the gap has a
    // different centre of rotation on screen. Intersect the ray with
    // the face in wheel space, feathering back to the real hub and rim.
    let side=select(-1.,1.,idx>=2);
    let plane=side*.054;
    let ray=wheel.inverse[2];
    let den=ray.x-plane*ray.w;
    let face=abs(den)/max(.00001,length(ray.xyz-local.xyz*ray.w/local.w));
    var offset=0.;
    var spoke=0.;
    if(face>.16&&abs(den)>.00001){
      let dz=(plane*local.w-local.x)/den;
      let flat=local+ray*dz;
      let faceRadius=length(flat.yz)/max(.00001,flat.w);
      // The stamped cap sits proud of the spokes, which roll down
      // into a narrow recessed lip at the barrel.
      let bulge=.014*(1.-smoothstep(.031,.082,faceRadius));
      let shoulder=.011*smoothstep(.143,.164,faceRadius);
      let surface=plane+side*(bulge-shoulder);
      spoke=smoothstep(.16,.43,face)*smoothstep(.028,.054,faceRadius)*(1.-smoothstep(.165,.192,faceRadius));
      offset=spoke*(surface*local.w-local.x)/(ray.x-surface*ray.w);
    }
    let r=local.yz+ray.yz*offset;
    let origin=q+vec4f(0.,0.,offset,0.);
    var total=mix(.85,.09,spoke*smoothstep(.06,.65,lens.turn));
    var sum=centre.rgb*total;
    let jitter=fract(52.982*fract(dot(vec2f(p.xy)+lens.frame*.73,vec2f(.06711,.005837))));
    let phase=mix(.5,jitter,.72);
    let count=clamp(i32(lens.turn*27.),6,43);
    for(var j=0;j<count;j++){
      let a=lens.turn*((f32(j)+phase)/f32(count)-.5);
      let ca=cos(a)-1.;
      let sa=sin(a);
      let arc=ca*r+sa*vec2f(-r.y,r.x);
      let point=origin+wheel.forward[1]*arc.x+wheel.forward[2]*arc.y;
      let tap=point.xy/point.w*vec2f(.5,-.5)+.5;
      let pixel=vec2i(tap*res-lens.jitter);
      let tag=textureLoad(flow,pixel,0).z;
      // A spoke can sweep over the caliper. The brake disk behind it
      // cannot. Compare the tap against the reprojected caliper depth
      // (reversed Z) and retain the stationary contribution in gaps.
      let stationary=ca*local.yz+sa*vec2f(-local.z,local.y);
      let brake=q+wheel.forward[1]*stationary.x+wheel.forward[2]*stationary.y;
      let over=tag==rotor&&(!upright||textureLoad(depth,pixel,0)>=brake.z/brake.w);
      // A moving blade can reveal the dark stationary surface behind it.
      // Only use gaps on this wheel, never the body or road beyond it.
      let through=!upright&&spoke>.01&&tag==rotor-4.;
      if(over||through){
        let c=textureSampleLevel(image,linear,tap,0.);
        let weight=select(1.,spoke,through);
        sum+=min(c.rgb,vec3f(3.))*weight;
        total+=weight;
      }else if(upright){
        sum+=centre.rgb;
        total+=1.;
      }
    }
    // A turned rim has the same profile at every angle. Its skylight
    // stays on top as the five forged petals and the tyre pass through it.
    let radiusOnWheel=length(local.yz)/max(local.w,.00001);
    let axial=side*local.x/local.w;
    let bevel=smoothstep(.027,.041,axial);
    // The valve projects above the enamel trough at a radius of 170 mm.
    let valve=smoothstep(.055,.062,axial)*(1.-smoothstep(.176,.181,radiusOnWheel));
    let lip=smoothstep(.164,.17,radiusOnWheel)*(1.-smoothstep(.204,.217,radiusOnWheel))*bevel*(1.-valve);
    color=mix(color,sum/total,lens.strength*(1.-lip*.936));
  }else if(radius>.45){
    // Distribute the same shutter taps over a circular pupil on close
    // focus shots. Rotate by the golden angle, permuting area separately
    // from time. This avoids a slanted oval on a travelling highlight.
    let delta=select(motion*(min(1.,127./extent)/dims),vec2f(0.),lens.cut>.5);
    let dither=fract(52.982*fract(dot(vec2f(p.xy)+lens.frame*.73,vec2f(.06711,.005837))));
    let angle=dither*6.2831853;
    var direction=vec2f(cos(angle),sin(angle));
    let span=length(delta*dims);
    let taps=clamp(i32(ceil((3.+radius*3.17+span*.63)*lens.density)),5,26);
    var total=.49;
    var sum=centre.rgb*total;
    for(var j=0;j<taps;j++){
      let f=(f32(j)+.17+.66*dither)/f32(taps)-.5;
      let r=sqrt(fract(f32(j)*.418979+.71*dither+.16))*radius;
      let tapUV=uv+f*delta+direction*r/dims;
      let sample=textureSampleLevel(image,linear,tapUV,0.);
      // Sharp paint and chrome occlude the distant background. Keep both
      // sides of the moving silhouette out of each other's gather.
      let side=sample.a*centre.a>0.;
      let near=abs(sample.a);
      let here=abs(centre.a);
      let spread=abs(near-here)/max(.13,here);
      let foreground=mix(1.,1.-smoothstep(.05,.36,spread),select(1.,.122,centre.a>0.));
      let w=select(0.,foreground,side)*exposureWeight(receiver,tapUV,res);
      sum+=sample.rgb*w;
      total+=w;
      direction=vec2f(-.737369*direction.x-.67549*direction.y,.67549*direction.x-.737369*direction.y);
    }
    color=mix(color,sum/total,lens.strength*smoothstep(.48,1.32,max(radius,span)));
  }else if(extent>.71&&lens.cut<.5){
    let delta=motion*(min(1.,127./extent)/dims);
    let taps=clamp(i32(ceil(extent*.78)),3,21);
    let dither=fract(52.982*fract(dot(vec2f(p.xy)+lens.frame*.73,vec2f(.06711,.005837))));
    let phase=mix(.5,dither,.69);
    let sweep=smoothstep(1.4,8.,extent);
    var total=.42;
    var sum=centre.rgb*total;
    for(var j=0;j<taps;j++){
      let f=(f32(j)+phase)/f32(taps)-.5;
      let sample=textureSampleLevel(image,linear,uv+f*delta,0.);
      let z=abs(centre.a);
      let distance=abs(sample.a-centre.a)/max(z,.156);
      let same=1.-smoothstep(.077,.23,distance);
      let cross=select(0.,sweep,centre.a>0.&&sample.a>0.);
      let w=mix(same,1.,cross)*exposureWeight(receiver,uv+f*delta,res);
      sum+=sample.rgb*w;
      total+=w;
    }
    color=mix(color,sum/total,lens.strength*smoothstep(.71,1.64,extent));
  }
  color=overlay(p.xy,uv,path,res,size,color);
  textureStore(result,p.xy,vec4f(color,1.));
}
`

function frameBuffer(renderer,w,h){
  const t=new T.StorageTexture(w,h)
  t.type=T.HalfFloatType
  t.generateMipmaps=false
  t.minFilter=t.magFilter=T.LinearFilter
  renderer.initTexture(t)
  return t
}
export function temporal(renderer,width,height,auto,motionData,world){
  const {device}=renderer.backend
  const {targets}=motionData
  const previous=[frameBuffer(renderer,width,height),frameBuffer(renderer,width,height)]
  const display=frameBuffer(renderer,width,height)
  const stock=develop(display,width,height)
  const contact=contactPass(renderer)
  const shaderModule=device.createShaderModule({label:'Cinema / travelling exposure',code:shader})
  const program=entryPoint=>device.createComputePipeline({label:entryPoint,layout:'auto',compute:{entryPoint,module:shaderModule}})
  const aa=program('accumulate'),blur=program('expose')
  const pool=new Map()
  const sampler=device.createSampler({magFilter:'linear',minFilter:'linear'})
  const values=new Float32Array(184)
  const marks=device.createBuffer({label:'Fine exposure',size:4*Math.ceil(width/8)*Math.ceil(height/8),
    usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
  const lens=device.createBuffer({size:values.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  const lastCar=new T.Matrix4(),ride=new T.Matrix4()
  const transform=new T.Matrix4(),local=new T.Matrix4()
  const view=t=>renderer.backend.get(t).texture.createView({mipLevelCount:1})
  const output=view(display),prior=new T.Matrix4()
  let originOfView=0
  const {mirror,image,left,roundImage}=auto.dash
  renderer.initRenderTarget(image)
  renderer.initRenderTarget(roundImage)
  const inside=view(image.texture),outside=view(roundImage.texture)
  const bind=(pipeline,resources)=>device.createBindGroup({
    layout:pipeline.getBindGroupLayout(0),entries:resources.map((resource,binding)=>({binding,resource})).filter(e=>e.resource)})
  let current,frame=0,arcade
  function setup(target){
    if(target.jobs)return
    const rgb=view(contact.create(target).texture),path=view(target.textures[1])
    const z=view(target.depthTexture)
    target.sceneDepth=z
    target.jobs=previous.map((old,i)=>{
      const destination=view(previous[1-i])
      return [
        [aa,bind(aa,[rgb,path,z,view(old),destination,sampler,{buffer:lens},null,null,{buffer:marks}])],
        [blur,bind(blur,[destination,path,z,rgb,output,sampler,{buffer:lens},inside,outside,null,{buffer:marks}])]
      ]
    })
  }
  function size(w,h){
    const key=w+'x'+h
    if(!pool.has(key))pool.set(key,cameraTarget(w,h))
    current=pool.get(key)
    pool.delete(key);pool.set(key,current)
    // Retaining old full-resolution MRTs and contact buffers across
    // adaptive scale changes can exceed a phone's entire frame budget.
    if(pool.size>(compactGraphics?1:3)){
      const [id,first]=pool.entries().next().value
      pool.delete(id);targets.retire(first)
    }
  }
  size(width,height)
  // The motion attachment changes both the shader outputs and the
  // pipeline layout. Compile with the exact target used by draw().
  async function compile(scene,camera,report){
    renderer.setMRT(motionData.channels)
    renderer.setRenderTarget(current)
    try{
      await targets.compile(current,()=>renderer.compileAsync(scene,camera,null,e=>report(e.loaded,e.total)))
    }finally{
      renderer.setMRT(null)
      renderer.setRenderTarget(null)
    }
  }
  function draw(scene,camera,dt,cut=false,strength=1,speed=0,origin=0,focus,still,retro=false){
    const w=current.width,h=current.height
    cut=cut||!frame
    // A long time step invalidates reprojection. Reflected views and
    // the exposure meter are still tracking the same camera.
    const reset=cut||dt>.1
    if(reset){
      auto.occupant.savePose()
      auto.companions?.savePose()
    }
    motionData.start(camera,reset,origin)
    const index=still?.index??1+frame%32
    const jx=halton(index,2)-.5,jy=halton(index,3)-.5
    if(still)pupilSample(camera,focus,w,h,index-1,still.count,jx,jy)
    else camera.setViewOffset(w,h,jx,jy,w,h)
    renderer.setMRT(motionData.channels)
    renderer.setRenderTarget(current)
    const {mist}=world
    const droplets=mist?.active&&!still&&strength>0
    if(droplets)mist.separate.value=1
    renderer.render(scene,camera)
    targets.submitted(current)
    if(droplets)mist.separate.value=0
    renderer.setMRT(null)
    renderer.setRenderTarget(null)
    camera.clearViewOffset()
    motionData.end()
    auto.occupant.savePose()
    auto.companions?.savePose()
    contact.create(current).draw(camera,frame)
    setup(current)
    values.set([jx,jy,camera.near,camera.far,+reset,exposure/Math.max(.012,dt),frame%16,strength])
    values[8]=strength*speed*exposure/rollingRadius
    values[9]=focus?.distance||0
    values[10]=(focus?.spread||0)*width
    values[11]=Math.max(.63,w/width)
    values[180]=still?1/index:0
    values[181]=+auto.occupant.reaching
    transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    local.multiplyMatrices(transform,auto.car.matrixWorld)
    if(reset)lastCar.copy(local)
    ride.copy(local).invert().premultiply(lastCar).toArray(values,140)
    lastCar.copy(local)
    if(auto.dash.group.visible){
      mirrorPlane(values,156,local.multiplyMatrices(transform,mirror.matrixWorld),mirror.geometry)
      mirrorPlane(values,168,local.multiplyMatrices(transform,left.matrixWorld),left.geometry)
    }
    for(const [i,{pivot}] of auto.wheels.entries()){
      local.multiplyMatrices(transform,pivot.matrixWorld)
      local.toArray(values,12+i*32)
      local.invert().toArray(values,28+i*32)
    }
    device.queue.writeBuffer(lens,0,values)
    const encoder=device.createCommandEncoder({label:'Cinema / history and shutter'})
    encoder.clearBuffer(marks)
    for(const [pipeline,bindings] of current.jobs[frame%2]){
      const pass=encoder.beginComputePass()
      pass.setPipeline(pipeline);pass.setBindGroup(0,bindings)
      pass.dispatchWorkgroups(Math.ceil(width/8),Math.ceil(height/8))
      pass.end()
    }
    if(droplets){
      const seconds=exposure*strength
      mist.rain.draw({encoder,z:current.sceneDepth,display:output,previous:reset?transform:prior,
        matrix:transform,delta:reset?0:originOfView-origin,width,height,
        focal:camera.projectionMatrix.elements[5]*.5*height,jx,jy,
        seconds,rate:reset?0:seconds/Math.max(dt,.012)})
      renderer.info.update(mist.plume,6,mist.count)
    }
    prior.copy(transform)
    originOfView=origin
    device.queue.submit([encoder.finish()])
    if(retro){
      arcade??=arcadeDisplay(display,width,height,stock.meter.light,current.textures[1])
      stock.meter.render(renderer,dt,cut)
      arcade.show(renderer,camera,current.textures[1])
    }else stock.show(renderer,still?0:frame,dt,cut)
    frame++
  }
  function dispose(){
    for(const target of pool.values())targets.retire(target)
    pool.clear()
    for(const t of [...previous,display])t.dispose()
    arcade?.dispose()
    contact.dispose();stock.dispose();lens.destroy()
    marks.destroy()
  }
  // Discard one covered frame before repeating a full cut. Keep the same
  // subpixel position, contact sampling, grain and history destination.
  function discard(){if(frame)frame--}
  function shadeInsert(image,camera,index){
    contact.create(image).draw(camera,index,image.viewport.w)
  }
  return {draw,compile,discard,size,dispose,stock,shadeInsert,get image(){return current},get frames(){return frame}}
}
