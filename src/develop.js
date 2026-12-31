import * as T from 'three/webgpu'
import {texture,uv,uniform,vec2,vec4,sRGBTransferOETF,agxToneMapping,wgslFn,sampler} from 'three/tsl'
import {stock} from './stock.js'

export function screen(outputNode){
  const mat=new T.NodeMaterial()
  mat.fragmentNode=outputNode
  mat.depthWrite=false;mat.depthTest=false
  return new T.QuadMesh(mat)
}
export const target=(w,h,depthBuffer=false)=>new T.RenderTarget(w,h,{type:T.HalfFloatType,depthBuffer,generateMipmaps:false})
// On a phone the two small mirrors and the handset can share the driving
// camera's compiled shaders. A throwaway path attachment is much cheaper
// than compiling every visible car material a second time for one output.
export function cameraTarget(w,h){
  const film=new T.RenderTarget(w,h,{count:2,type:T.HalfFloatType,generateMipmaps:false,
    depthTexture:new T.DepthTexture(w,h,T.FloatType)})
  film.textures[0].name='output'
  film.textures[1].name='path'
  return film
}

// All secondary cameras in one world agree on the attachment layout.
// Restore the main view even if a pipeline or draw fails.
export function secondaryViews(renderer,compact){
  const views={
    compact,channels:null,
    target:(w,h)=>compact?cameraTarget(w,h):target(w,h,true),
    draw(expose){
      const image=renderer.getRenderTarget(),channels=renderer.getMRT()
      try{
        renderer.setMRT(views.channels)
        return expose()
      }finally{
        renderer.setMRT(channels)
        renderer.setRenderTarget(image)
      }
    }
  }
  return views
}
const expose=wgslFn(`
fn optics(image:texture_2d<f32>, samp:sampler,p:vec2f,stepUV:vec2f,glow:vec3f) -> vec3f {
  let c=textureSample(image,samp,p).rgb;
  let east=stepUV*vec2f(1.,0.);
  let north=stepUV*vec2f(0.,1.);
  let low=.25*(textureSample(image,samp,p+north).rgb+textureSample(image,samp,p-north).rgb+
    textureSample(image,samp,p+east).rgb+textureSample(image,samp,p-east).rgb);
  let r2=dot(p-.5,p-.5);
  let contrast=abs(dot(c-low,vec3f(.25,.5,.25)));
  let detail=clamp((c-low)*mix(.18,.032,smoothstep(.027,.145,contrast)),vec3f(-.018),vec3f(.063));
  let result=c+detail+vec3f(.103,.088,.082)*glow;
  return max(vec3f(0.),result*(1.-1.11*r2*r2)*vec3f(1.021,1.021,.982));
}`)
// Retain the black level and mid-grey chosen by the reflected-light meter.
// A wide exposure range (e.g. glacier behind a shaded cabin) reduces
// highlight contrast before AgX. Use one gain to keep hue continuous.
const compress=wgslFn(`
fn highlightShoulder(value:vec3f,meter:vec4f,iso:f32,glow:vec3f)->vec3f{
  let c=value*(meter.r*iso);
  let luma=dot(c,vec3f(.213,.715,.072));
  let peak=max(c.x,max(c.y,c.z));
  let key=mix(luma,peak,.37);
  // An image of the sun in a door handle is much smaller than the
  // diffusion footprint. Its surroundings are dim. Let those few bright
  // points burn through while retaining texture in large sunlit areas.
  let support=dot(glow,vec3f(.213,.715,.072))*meter.r*iso;
  let wide=smoothstep(.028,.21,support/max(.01,luma));
  let strength=mix(.301,.644,wide)*meter.w;
  let gain=exp2(-strength*log2(1.+17.9*key*key));
  let x=key*gain;
  let hot=max(0.,x-1.51);
  let line=1.-(hot*hot)/max(.001,x*(hot+mix(5.83,3.47,wide)));
  return c*(gain*line);
}`)
const silver=wgslFn(`
fn silver(p:vec2f,frame:f32)->f32{
  // Independent pairs of samples keep a low, uniform grain density
  // without the diagonal bands of interleaved gradient noise.
  let q=vec2u(p);
  var h=(q.x+q.y*16384u)*747796405u+u32(frame)*2891336453u+277803737u;
  h=((h>>((h>>28u)+4u))^h)*277803737u;
  h=(h>>22u)^h;
  return (f32(h&65535u)+f32(h>>16u))/65535.-1.;
}`)
// The contrast pass takes some channels below zero. Extending the
// square root through zero lightens black and can reverse the colour
// of a shadow. Below the join, match both the value and the slope
// with a positive curve that approaches the density of the clear base.
export const response=`
fn dye(value:vec3f)->vec3f{
  let lum=dot(value,vec3f(.2126,.7152,.0722));
  let c=(mix(vec3f(lum),value,1.154)-.41)*1.142+.401;
  let join=.036;
  let black=.024;
  let y=sqrt(join*join+.00271);
  let gradient=join/y;
  let p=max(c,vec3f(join));
  let q=p-c;
  let toe=sqrt(p*p+.00271)-gradient*q/(1.+gradient/(y-black)*q);
  return mix(toe,c,smoothstep(.072,.36,lum));
}`
const dye=wgslFn(response)
export function develop(image,w,h){
  const meter=stock(image,w,h)
  const source=texture(image),pitch=uniform(new T.Vector2(1/w,1/h))
  const frame=uniform(0),ev=uniform(1.122)
  const glow=texture(meter.glow,uv()).rgb
  const film=expose(source,sampler(source),uv(),pitch,glow)
  const graded=agxToneMapping(compress(film,texture(meter.light,vec2(.5)),ev,glow),1)
  const value=sRGBTransferOETF(graded)
  const emulsion=dye(value)
  const grain=silver(uv().div(pitch),frame).mul(.0146)
  const grade=uniform(1)
  const proof=value.mul(.916).add(.028)
  const pass=screen(vec4(grade.mix(proof,emulsion.add(grain)),1))
  return {pitch,frame,source,ev,grade,pass,meter,dispose(){meter.dispose();pass.material.dispose()},show(renderer,i=0,dt=1/24,cut=i===0){
    frame.value=i%1024
    meter.render(renderer,dt,cut)
    renderer.setRenderTarget(null)
    pass.render(renderer)
  }}
}
export function halton(i,b){
  let f=1,val=0
  while(i>0){f/=b;val+=f*(i%b);i=Math.floor(i/b)}
  return val
}
export function sunSample(i){
  const radius=.0047*Math.sqrt(halton(i,5)),theta=6.283185*halton(i,7)
  return [radius*Math.sin(theta),radius*Math.cos(theta)]
}
