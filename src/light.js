import daylight from './daylight.json' with {type:'json'}
import {cumulus} from './cumulus.js'
import {bay,lining} from './bays.js'
import {shadeClouds,weatherX,weatherZ,windX,windZ} from './clouds.js'
import * as T from 'three/webgpu'
import {cameraProjectionMatrix,modelViewMatrix,positionGeometry,positionWorld,cameraPosition,
  uniform,wgslFn,sampler,texture,vec3} from 'three/tsl'
import {smooth,mix,mod,surveyOrigin,coastDrop} from './route.js'
import {weatherAt} from './weather.js'

// Sample the optical depths in kilometres, at wavelengths 680, 550 and
// 440 nm. Compute once per lighting key. The height samples are quadratic
// so that the clear-air horizon isn't undersampled.
function atmosphere(){
  const width=192, rows=80, frames=9, R=6371, h0=.7
  const data=new Uint16Array(width*rows*frames*4)
  const layer=(h,scale)=>Math.exp(-Math.max(h,0)/scale)
  const rayleigh=[.0058,.0135,.0331], ozone=[.00065,.00188,.000085]
  for(let k=0;k<frames;k++) {
    const sunY=.035+k/(frames-1)*.5
    // Less aerosol above the alpine basin than beside the sea.
    const dry=smooth(.193,.471,sunY)
    for(let j=0;j<rows;j++){
      const y=(j/(rows-1))**2
      const length=Math.sqrt(((R+h0)*y)**2+(R+90)**2-(R+h0)**2)-(R+h0)*y
      const sumR=[0,0,0],sumM=[0,0,0],mol=[0,0,0]
      let step=length/48
      for(let i=0;i<48;i++){
        let dist=step*(i+.5)
        const h=Math.sqrt((R+h0)**2+dist**2+2*dist*y*(R+h0))-R
        const a=layer(h,8.2),b=layer(h,1.25),o=Math.max(0,1-Math.abs(h-25)/15)
        let sunPath=1/Math.sqrt(.0013+sunY**2)
        for(let c=0;c<3;c++) {
          const r=a*rayleigh[c],m=b*mix(.0057,.00319,dry)
          const extinction=(r+m*1.11+o*ozone[c])*step
          const outward=(r*8.2+m*1.39+ozone[c]*Math.min(15,Math.max(0,40-h)))*sunPath
          const trans=Math.exp(-mol[c]-.5*extinction-outward)
          sumR[c]+=trans*r*step
          sumM[c]+=trans*m*step
          mol[c]+=extinction
        }
      }
      for(let i=0;i<width;i++){
        let mu=i/(width-1)*2-1, g=.775+.051*dry
        const rPhase=3/(16*Math.PI)*(1+mu*mu)
        const mPhase=(1-g*g)/(4*Math.PI*Math.pow(1+g*g-2*g*mu,1.5))
        let index=((k*rows+j)*width+i)*4
        for(let c=0;c<3;c++){
          const scattering=(sumR[c]*rPhase+sumM[c]*mPhase)
          const multiple=(1-Math.exp(-mol[c]))*(.0022+.004*sunY)*(.8+.15*c)
          data[index+c]=T.DataUtils.toHalfFloat((scattering+multiple)*16)
        }
        data[index+3]=T.DataUtils.toHalfFloat(1)
      }
    }
  }
  const tex=new T.DataTexture(data,width,rows*frames,T.RGBAFormat,T.HalfFloatType)
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}
export const air=wgslFn(`
fn aerial(surface:vec3f,p:vec3f,eye:vec3f,light:vec3f,gold:f32) -> vec3f {
  let ray=p-eye;
  let d=length(ray);
  let broad=pow(max(dot(normalize(ray),light),0.),5.);
  // Keep the veil of scattered sunlight in the same angular range as
  // the dry sky. At sea level the aerosols have a much broader lobe.
  let dry=smoothstep(.193,.471,light.y);
  let glow=mix(broad,broad*broad*broad*broad,dry*.83);
  // Integrate the exponentially thinner air up the ray. The valley
  // floor retains a cooler inversion layer below the first snowline.
  let low=max(0.,min(p.y,eye.y));
  let rise=max(.01,abs(p.y-eye.y));
  let delta=rise*.000927;
  let altitude=exp(-low*.000927)*select((1.-exp(-delta))/delta,1.-delta*.5,delta<.031);
  let inversion=exp(-.0037*low)/(1.+.0024*rise);
  // Aerosols fall off faster with elevation in the dry glacial air.
  // Retain the deeper layer of marine haze on the coast.
  let hazeLayer=mix(altitude*altitude,altitude,smoothstep(.0,.74,gold));
  // The first kilometre of dry mountain air contains little haze.
  // The valley inversion picks up suspended dust across the wider
  // span to a distant range. The marine layer remains continuous.
  let clear=(1.-smoothstep(990.,4020.,d))*(1.-smoothstep(.01,.74,gold));
  let marine=.000013+(.000001+.000038*hazeLayer+.000029*inversion+.000027*glow)*(1.-.821*clear);
  // On a slanted ray, each additional metre of air can only increase
  // the optical depth, even when the far ridge is high above the dust.
  // Integrate two exponential layers of 324 m and 108 m above the
  // valley floor. Share the first exponential with the thinner layer.
  let dz=rise/324.;
  let below=exp(-low/324.);
  let transmission=exp(-dz);
  let column=below*select((1.-transmission)/dz,1.-dz*.5,dz<.009);
  // (1 - t^3) / (1 - t) = 1 + t + t^2
  let dust=column*below*below*(1.+transmission*(1.+transmission))/3.;
  let alpine=.0000081+(.00002*column+.000028*dust+.000011*glow*column)*(1.-.662*clear);
  let extinction=mix(marine,alpine,dry*(1.-smoothstep(.028,.64,gold)));
  let opacity=1.-exp(-max(d-36.,0.)*extinction);
  let haze=mix(vec3f(.121,.205,.403),vec3f(.71,.53,.48),gold)*(.624+mix(.417,.601,gold)*glow);
  return mix(surface,haze,opacity);
}`)
const cloudRay=wgslFn(`
fn column(dir:vec3f,field:texture_2d<f32>,sm:sampler,slice:f32,span:f32,delta:vec3f,altitude:f32)->vec4f{
  // Trace a clear sample to the same cloud layer as its neighbours.
  // Even a near-transparent wisp can lie many km along a low ray.
  // First aim at the typical base and then refine the parallax from
  // the premultiplied distance stored in this particular chart row.
  let rise=max(.031,dir.y);
  let base=clamp((2.62-altitude)/rise,.18,36.);
  let approx=normalize(dir*base+delta);
  let uv=vec2f(atan2(approx.x,-approx.z)*.15915494+.5,(asin(approx.y)-.031)/.94);
  let coarse=textureSampleLevel(field,sm,vec2f(uv.x,(slice+clamp(uv.y,.002,.998))*span),0.);
  let limits=clamp((vec2f(1.964,4.93)-altitude+delta.y)/max(.031,approx.y),vec2f(.18),vec2f(36.));
  let first=clamp(36.*coarse.b/max(coarse.a,.006),limits.x,limits.y);
  let distance=mix(base,first,smoothstep(.006,.162,coarse.a));
  let ray=normalize(dir*distance+delta);
  let angle=vec2f(atan2(ray.x,-ray.z)*.15915494+.5,(asin(ray.y)-.031)/.94);
  return textureSampleLevel(field,sm,vec2f(angle.x,(slice+clamp(angle.y,.002,.998))*span),0.);
}`)
export const clearAir=wgslFn(`
fn clearAir(dir:vec3f,sun:vec3f,gold:f32,lut:texture_2d<f32>,sm:sampler)->vec3f{
  let mu=dot(dir,sun);
  let skyStep=clamp((sun.y-.035)*16.,0.,7.999);
  let uv=vec2f((mu*.5+.5)*.994+.003,(floor(skyStep)+(sqrt(saturate(dir.y))*.9875+.00625))/9.);
  let s0=textureSampleLevel(lut,sm,uv,0.).rgb;
  let s1=textureSampleLevel(lut,sm,uv+vec2f(0.,1./9.),0.).rgb;
  let extinction=mix(s0,s1,fract(skyStep));
  let clear=mix(vec3f(.166,.438,.95),vec3f(.2,.28,.51),gold)*.151;
  let polarizer=1.-pow(abs(mu),3.);
  var color=extinction*vec3f(.397,.71,1.13)+clear;
  color*=mix(vec3f(1.1,1.06,1.),vec3f(.215,.364,.706),smoothstep(.005,.319,dir.y)*(.277+.723*polarizer)*(1.-gold));
  let fwd=pow(max(mu,0.),17.);
  let zenith=smoothstep(.004,.537,dir.y);
  let lift=vec3f(.021,.002,.0)*zenith;
  let scatter=color/(.968+color*vec3f(3.81,1.204,.738));
  let alpine=(scatter*vec3f(1.05,.926,1.237)+lift)*mix(vec3f(1.13,1.32,1.26),vec3f(.982,.915,.775),zenith);
  // Deepen daylight skies across the broad arc away from the sun.
  // Preserve the forward-scattering lobe, the thin horizon and dusk.
  let arc=smoothstep(-.08,1.04,mu);
  let overhead=smoothstep(.031,.341,dir.y);
  let dry=smoothstep(.193,.471,sun.y);
  let thin=smoothstep(.739,1.,mu)*dry;
  let forward=vec3f(.341,.382,.418)-vec3f(.088,.093,.071)*thin;
  let density=mix(vec3f(.994,.959,.816),forward,arc);
  let filterSky=mix(vec3f(.99),density,(.819+.181*overhead)*(1.-smoothstep(.985,.999,mu)));
  let lobe=fwd*mix(1.,fwd*fwd,dry);
  color=mix(alpine*filterSky,color,saturate(smoothstep(.11,.93,gold)+.627*lobe*(1.-gold)));
  color+=gold*vec3f(1.,.28,.04)*exp(-max(.0,dir.y)*10.)*(.8+fwd*4.);
  return color;
}`)
// The geometric horizon of the open sea can be many kilometres past
// the mesh. Use its actual depression angle in the empty sky and in
// the distant surface, so neither the end of a bay nor an occluded
// triangle of the range can change the outline of the ocean.
export const seaLine=wgslFn(`
fn seaLine(sky:vec3f,dir:vec3f,height:f32,ocean:f32)->vec3f{
  let dip=sqrt(max(0.,height+.6)*2./6371000.);
  let edge=smoothstep(dip-.00076,dip+.00076,-dir.y);
  let y=dot(sky,vec3f(.268,.592,.14));
  let shadow=smoothstep(.132,1.18,y);
  let tint=mix(vec3f(.802,.818,.887),vec3f(.326,.401,.524),shadow);
  let haze=vec3f(.032,.056,.068)+.011*sky.bgr;
  let exposed=edge*ocean*smoothstep(-.6,.0,height);
  return mix(sky,sky*tint+haze,exposed);
}`)
const skyColor=wgslFn(`
fn skyRadiance(p:vec3f, eye:vec3f, sun:vec3f, gold:f32, t:f32, advection:vec2f, highDrift:vec2f, lut:texture_2d<f32>, sm:sampler, clouds:texture_2d<f32>, cl:sampler, high:texture_2d<f32>, hi:sampler,
  field:texture_2d<f32>,cloudSampler:sampler,atlas:vec4f,shiftA:vec3f,shiftB:vec3f,ocean:f32) -> vec3f{
  let dir=normalize(p-eye);
  let mu=dot(dir,sun);
  var color=clearAir(dir,sun,gold,lut,sm);
  let denom=max(.025,dir.y);
  let xy=(dir.xz/denom*(3200.-eye.y)+eye.xz)/32400.+advection;
  let q=textureSample(clouds,cl,xy);
  let white=mix(vec3f(1.38,1.4,1.49),vec3f(1.75,.74,.35),gold);
  // Parallax to a high ice-crystal layer. Use a photographic optical
  // density field, lit by the moving solar spectrum.
  let drift=vec3f(highDrift.x,eye.y/16000.,highDrift.y);
  let line=normalize(dir+drift*max(.1,dir.y));
  let az=atan2(line.x,-line.z)*.15915494+.167;
  let el=clamp(asin(line.y)*.69,.01,.998);
  let film=textureSampleLevel(high,hi,vec2f(az,el),.08);
  let cirrus=smoothstep(.685,.984,film.r+film.b*.17-q.g*.09)*smoothstep(.03,.24,dir.y);
  let value=mix(vec3f(.78,.835,.92),white,saturate(film.g+film.b*.13));
  color=mix(color,value*mix(1.,.67,gold),cirrus*(.022+.349*gold));
  let prev=column(dir,field,cloudSampler,atlas.x,atlas.w,shiftA,eye.y*.001);
  var next=prev;
  if(atlas.y!=atlas.x){
    next=column(dir,field,cloudSampler,atlas.y,atlas.w,shiftB,eye.y*.001);
  }
  let border=smoothstep(.04,.111,dir.y)*(1.-smoothstep(.691,.821,dir.y));
  let volume=mix(prev,next,atlas.z)*border;
  let cloud=volume.a;
  let phase=.835+.253*mu*mu+.948*pow(max(0.,mu),12.);
  let rim=mix(vec3f(1.831,1.816,1.801),vec3f(1.929,.632,.239),gold);
  let diffuse=mix(vec3f(.758,.866,1.179),vec3f(.673,.393,.379),gold);
  let haze=mix(vec3f(.376,.504,.767),vec3f(.719,.489,.423),gold);
  color=color*(1.-cloud)+volume.r*phase*rim+volume.g*diffuse+volume.b*haze*.43;

  let disc=1.-smoothstep(.0040,.0054,length(dir-sun));
  // A half-degree solar disc, a tight diffraction core and broad,
  // dimmer scatter. Further glare happens after exposure integration.
  let halo=pow(saturate(mu),1640.)*(.391+.274*gold)+5.51*pow(saturate(mu),28600.);
  color+=vec3f(1.,.845-.31*gold,.62-.45*gold)*(disc*83.+halo)*(1.-.998*cloud);
  let sky=mix(vec3f(.16,.19,.22),color,smoothstep(-.12,.025,dir.y));
  return seaLine(sky,dir,eye.y,ocean);
}`,[cloudRay,clearAir,seaLine])
export function lighting(scene,a,renderer,quality){
  const sun=new T.DirectionalLight(0xffecd7,3.85)
  sun.name='LGT_Key_Afternoon'
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{near:2,far:140,left:-14,right:14,top:14,bottom:-14})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias=-.00025
  sun.shadow.normalBias=.009
  sun.shadow.radius=2.2
  scene.add(sun,sun.target)
  // The final title sequence introduces three optical layers in order.
  // All are unity for stills, the lab and the normal drive.
  const l={specular:uniform(1),shadows:uniform(1),aerial:uniform(1),work:0,detail:0,sampleBias:uniform(0),sealBlur:uniform(0),ocean:uniform(0),spray:uniform(0),lamps:uniform(0),axle:uniform(new T.Vector3()),axes:uniform(new T.Vector2()),dir:uniform(new T.Vector3()),sunColor:uniform(new T.Vector3()),gold:uniform(0),t:uniform(0), shade:uniform(0),origin:uniform(0),sun}
  // UVs have their own datum. The view and all four shadow cascades
  // stay near zero, while texture coordinates stay fixed to the terrain.
  l.chart=uniform(0)
  l.reeds=uniform(new T.Vector4())
  const survey=uniform(0)
  l.wave=uniform(0)
  l.mapPoint=p=>vec3(p.x,p.y,p.z.sub(survey))
  l.ridgePoint=p=>vec3(p.x,p.y,p.z.sub(l.chart))
  // Opaque land and the nearest mountain coverage are already in the
  // target. Add sky only to its uncovered fraction, once per pixel.
  const sky=new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false,fog:false,
    blending:T.CustomBlending,blendSrc:T.OneMinusDstAlphaFactor,blendDst:T.DstAlphaFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.ZeroFactor})
  // Reject sky fragments behind the foreground on the reverse-Z buffer.
  // Only Z changes. Project the same ray to a point in front of the
  // nearest possible haze, leaving room for wide fields of view and
  // off-axis eyes. Bound the reflected ray at the oblique water plane.
  const ahead=uniform(235)
  const skyClip=wgslFn(`
  fn skyClip(p:vec3f,toView:mat4x4f,toClip:mat4x4f,reach:f32)->vec4f{
    let screen=toClip*toView*vec4f(p,1.);
    let limit=screen.z+toClip[3].z*(screen.w/reach-1.);
    return vec4f(screen.xy,clamp(limit,.00000001*screen.w,.99999*screen.w),screen.w);
  }`)
  sky.vertexNode=skyClip(positionGeometry,modelViewMatrix,cameraProjectionMatrix,ahead)
  const high=texture(a.cirrus),clouds=texture(a.clouds),lut=texture(atmosphere())
  l.lut=lut.value
  l.clouds=a.clouds
  l.wind=uniform(new T.Vector2())
  l.cirrus=uniform(new T.Vector2())
  l.grade=uniform(new T.Vector2(1,0))
  l.fixture=uniform(new T.Vector4(0,0,0,0))
  l.lining=uniform(new T.Vector4())
  l.direct=p=>shadeClouds(p,l.dir,l.wind,clouds,sampler(clouds))
  const cloud=cumulus(renderer,a.clouds,quality)
  l.preset=cloud.preset
  sky.colorNode=skyColor(positionWorld,cameraPosition,l.dir,l.gold,l.t,l.wind,l.cirrus,lut,sampler(lut),clouds,sampler(clouds),high,sampler(high),
    cloud.samples,sampler(cloud.samples),cloud.state,cloud.a,cloud.b,l.ocean)
  const dome=new T.Mesh(new T.SphereGeometry(37400,48,28),sky)
  dome.frustumCulled=false;dome.renderOrder=3
  scene.add(dome)
  l.update=(r,station,time,jitter=[0,0],preflight=false)=>{
    l.ocean.value=coastDrop(r.d)
    ahead.value=l.ocean.value===0?3950:235+243*smooth(28800,30000,r.d)
    l.chart.value=mod(l.origin.value,32400)
    survey.value=surveyOrigin(l.origin.value)
    l.wave.value=mod(l.origin.value,96)
    const phase=k=>mod(-l.origin.value*k,Math.PI*2)
    l.reeds.value.set(phase(.71),phase(.2),phase(.24),phase(.12))
    l.wind.value.set(mod(weatherX/32.4+windX*time/32400,1),mod(weatherZ/32.4+(windZ*time-l.origin.value)/32400,1))
    l.cirrus.value.set(.326*Math.sin((station*.24+time*2.8)/9754),-.574*Math.sin((station+1.2*time)/12460))
    const g=smooth(15900,26900,r.d)*smooth(32400,28400,r.d)
    const angle=mix(daylight.azimuth,-2.12,smooth(16400,25200,r.d)*smooth(32400,28600,r.d))
    const weather=weatherAt(station)
    const elevation=mix(daylight.elevation,.063,g)+jitter[1]
    l.dir.value.set(Math.cos(angle+jitter[0])*Math.cos(elevation),Math.sin(elevation),Math.sin(angle+jitter[0])*Math.cos(elevation)).normalize()
    if(!preflight&&!jitter[0]&&!jitter[1])cloud.update(r,time,l.dir.value,l.work)
    l.sunColor.value.set((1.59+.19*g)*(.48+.52*weather.day),(1.33-.71*g)*(.56+.44*weather.day),(1.1-.84*g)*(.78+.22*weather.day))
    l.spray.value=r.cataract?smooth(35,5,Math.abs(r.d-r.cataract.s-9)):0
    const fixture=bay(r,l.origin.value)
    const {light,paint}=lining(r.d)
    l.lining.value.set(...light,paint)
    if(fixture)l.fixture.value.set(fixture.x,fixture.y,fixture.z,fixture.weight)
    else l.fixture.value.set(0,0,0,0)
    l.gold.value=Math.max(g,1-weather.day);l.t.value=time;l.shade.value=r.tunnel
    l.weather=weather
    sun.target.position.set(r.x,r.h,l.origin.value-station)
    sun.position.copy(sun.target.position).addScaledVector(l.dir.value,70)
    sun.color.setRGB(1,.879-.39*g,.747-.52*g)
    sun.intensity=(3.7+.25*g)*(1-.24*weather.cloud)*Math.max(.075,weather.day)
    dome.position.copy(sun.target.position)
  }
  return l
}
