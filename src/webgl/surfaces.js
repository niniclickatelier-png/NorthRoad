import * as T from 'three/webgpu'
import {glslFn,uniform,texture,uv,attribute,varying,positionGeometry,positionWorld,
  cameraPosition,normalGeometry,normalWorld,modelWorldMatrix} from 'three/tsl'
import {smooth} from '../math.js'

// One direct, display-referred pass. The fourth light component tracks
// the warm late-afternoon stretch that ends on the coast.
export function daylight(){
  const sun=uniform(new T.Vector4()),clock=uniform(0),axle=uniform(new T.Vector3())
  const head=uniform(new T.Vector2()),layers=uniform(5)
  return {sun,clock,axle,head,layers,update(r,auto,v){
    const gold=smooth(15900,26900,r.d)*smooth(32400,28400,r.d)
    const az=-.795-1.325*gold,alt=.5-.437*gold
    sun.value.set(Math.cos(az)*Math.cos(alt),Math.sin(alt),Math.sin(az)*Math.cos(alt),gold)
    clock.value=(v.time||0)%1024
    axle.value.copy(auto.car.position)
    head.value.set(Math.cos(auto.car.rotation.y),Math.sin(auto.car.rotation.y))
  }}
}
export function surfaceMaterial(node,side=T.DoubleSide){
  const m=new T.MeshBasicNodeMaterial({side})
  m.fragmentNode=node
  return m
}

const sky=glslFn(`
vec4 alpsSky(vec3 p,vec3 eye,vec4 sun,sampler2D clouds) {
  vec3 ray=normalize(p-eye);
  float glow=max(0.,dot(ray,sun.xyz));
  float h=pow(max(ray.y,0.),.54);
  vec3 horizon=mix(vec3(.86,.852,.804),vec3(1.,.747,.502),sun.w);
  vec3 deep=mix(vec3(.179,.397,.574),vec3(.278,.354,.469),sun.w);
  vec3 c=mix(horizon,deep,smoothstep(0.,.8,h));
  vec2 q=ray.xz*.114/max(.058,ray.y+.047);
  float mass=texture(clouds,q).r+.17*texture(clouds,q*2.79).g;
  float vapor=smoothstep(.52,.88,mass)*smoothstep(.001,.18,ray.y);
  c=mix(c,mix(vec3(.967,.933,.862),vec3(1.,.802,.646),sun.w),vapor*.75);
  c+=vec3(1.,.764,.45)*(.179*pow(glow,8.)+.231*pow(glow,176.));
  float disc=1.-smoothstep(.007,.011,length(ray-sun.xyz));
  return vec4(mix(c,vec3(1.,.981,.83),disc),1.);
}`)
const mist=glslFn(`
vec3 alpsMist(vec3 c,float d,vec4 sun){
  vec3 air=mix(vec3(.743,.791,.803),vec3(.92,.704,.544),sun.w);
  return mix(c,air,1.-exp(-d*.000137));
}`)
const mountain=glslFn(`
vec4 alpsSummit(vec3 p,vec3 eye,vec4 sun,vec2 st,sampler2D slopes,sampler2D ice,sampler2D horizon,sampler2D rock){
  vec3 slope=texture(slopes,st).rgb;
  vec2 xz=slope.rg*2.-1.;
  vec3 n=vec3(xz.x,sqrt(max(.002,1.-dot(xz,xz))),xz.y);
  vec3 mask=texture(ice,st).rgb;
  vec2 q=vec2(p.x+p.z*.59,p.y-p.z*.36);
  float detail=texture(rock,q/144.).g-.542;
  float low=texture(rock,q/600.).r-.59;
  float snow=smoothstep(.076,.79,mask.g+1.27*detail+.84*low);
  float forest=smoothstep(.2,.77,mask.b+detail+.47*low)*(1.-smoothstep(720.,1190.,p.y+low*1350.));
  vec3 c=mix(vec3(.491,.433,.328),vec3(.414,.405,.397),mask.r);
  c=mix(c,vec3(.236,.289,.183),forest);
  c=mix(c,vec3(.946,.953,.963),snow);
  float light=max(dot(n,sun.xyz),0.)*(1.-.7*texture(horizon,st).r);
  vec3 tint=mix(vec3(.939,.95,1.),vec3(1.,.894,.743),sun.w);
  c*=vec3(.51,.574,.65)+light*.72*tint;
  c*=clamp(.815+.37*slope.b+.83*detail+.75*low,.53,1.36);
  return vec4(alpsMist(c,distance(p,eye),sun),1.);
}`,[mist])

const hillside=glslFn(`
vec4 alpsLand(vec3 p,vec3 eye,vec4 sun,vec3 n,vec2 st,vec4 site,sampler2D rock,sampler2D grass,sampler2D meadow,sampler2D soil,float layer){
  vec2 q=vec2(p.x+.41*p.y,st.y-.71*p.y);
  vec3 cliff=texture(rock,q/8.).rgb;
  vec3 dirt=texture(grass,p.xz/5.).rgb;
  vec3 field=texture(meadow,q/60.).rgb;
  float speck=texture(grass,q/45.).r-.59;
  float variation=texture(meadow,p.xz/90.).r-.41;
  float stone=smoothstep(.22,.76,site.x+1.21*speck+.87*variation+max(0.,.74-n.y));
  float snow=smoothstep(.14,.73,site.z+.58*speck+.32*variation-.65*stone);
  float slope=mix(.6,1.,smoothstep(-.14,.71,dot(n,sun.xyz)));
  vec3 pasture=mix(dirt*vec3(.883,.915,.918),field*vec3(1.14,1.121,1.07),.57);
  pasture*=mix(vec3(1.),vec3(.518,.689,.557),site.y);
  vec3 c=mix(pasture,cliff*.892,stone);
  c=mix(c,dirt*.81+cliff*.106,1.-smoothstep(3.59,4.5+speck,abs(st.x)));
  c=mix(c,vec3(.948,.944,.923)+.3*speck,snow);
  c*=.988+.65*variation+.446*speck;
  c*=mix(vec3(.764,.81,.853),vec3(1.17,1.072,.923),slope-.25*sun.w);
  c*=1.-.37*clamp(site.w,0.,1.);
  // Darken the bases of real crowns and rocks. Clamp within one tile
  // rather than bleeding through to an unrelated part of the pass.
  float slot=floor(mod(st.y,2880.)/180.);
  vec2 page=vec2(mod(slot,4.),floor(slot*.25));
  vec2 coord=vec2(.5+st.x/80.,fract(st.y/180.));
  vec2 shade=texture(soil,.25*(page+clamp(coord,.004,.996))).rg;
  float reach=1.-smoothstep(28.,39.,abs(st.x));
  c*=(1.-dot(shade,vec2(.37,.218))*reach*step(3.,layer));
  float fall=smoothstep(.27,.97,-site.w+.56*speck+.3*variation);
  c=mix(c,vec3(.769,.811,.842)*(.94+.26*speck),fall*.82);
  return vec4(alpsMist(c,distance(p,eye),sun),1.);
}`,[mist])
const asphalt=glslFn(`
vec4 alpsRoad(vec3 p,vec3 eye,vec4 sun,vec2 st,vec4 site,vec3 axle,vec2 axis,sampler2D seal,sampler2D contact){
  vec3 grit=texture(seal,st/5.).rgb;
  float x=abs(st.x);
  float aa=max(.009,fwidth(st.x)*.67);
  float edges=1.-smoothstep(.061-aa,.062+aa,abs(x-3.281));
  float broken=1.-smoothstep(1.45,1.66,abs(mod(st.y,10.)-5.));
  float marks=max(edges,(1.-smoothstep(.063-aa,.064+aa,x))*broken);
  float trail=smoothstep(.23,.46,abs(abs(x-1.63)-.63));
  vec3 c=grit*(.811+.089*trail)+vec3(.034,.027,.022);
  c=mix(c,vec3(.483,.467,.425),smoothstep(3.34,3.75,x)*.4);
  c=mix(c,vec3(.89,.853,.735)*(.826+.414*grit.r),marks*clamp(.12/aa,0.,1.));
  c*=mix(vec3(1.),vec3(1.044,.931,.804),sun.w)*(1.-.26*site.x);
  vec3 rel=p-axle;
  vec2 local=mat2(axis.x,axis.y,-axis.y,axis.x)*rel.xz;
  vec2 uv=local/vec2(4.4,6.8)+.5;
  float shadow=texture(contact,uv).r;
  float lights=exp(-abs(local.x)*.27-abs(local.y+5.)*.058);
  c*=mix(1.,.26+.552*lights,site.z);
  c*=1.-.81*shadow*(1.-smoothstep(2.1,3.1,length(rel)));
  return vec4(alpsMist(c,distance(p,eye),sun),1.);
}`,[mist])
const lake=glslFn(`
vec4 alpsLake(vec3 p,vec3 eye,vec4 sun,float t,sampler2D wave,float layer){
  vec3 v=normalize(p-eye);
  vec2 q=p.xz/vec2(45.,9.);
  float ripple=texture(wave,q+vec2(t/128.,t/64.)).r-.54;
  float run=texture(wave,q*.38-vec2(t/256.,t/128.)).r-.56;
  float silver=pow(max(0.,1.-abs(v.y)+.21*ripple),5.);
  vec3 c=mix(vec3(.148,.429,.47),vec3(.567,.723,.723),silver);
  c+=(.243*ripple+.168*run)*step(4.,layer);
  float glint=pow(max(0.,dot(v,vec3(sun.x,-sun.y,sun.z))),68.);
  c+=vec3(.855,.666,.293)*glint*(1.+ripple);
  return vec4(alpsMist(c,distance(eye,p),sun),1.);
}`,[mist])
const tunnel=glslFn(`
vec4 alpsLining(vec3 p,vec3 eye,vec2 st,vec4 details,sampler2D rock){
  float s=texture(rock,st/4.).r;
  float pool=.566+.434*cos(st.y*.49);
  float beam=exp(-distance(eye,p)*.038);
  float entrance=smoothstep(.14,.91,details.x);
  vec3 c=mix(vec3(.25,.215,.172)*(.46+.51*pool+beam),vec3(.81,.773,.694),entrance);
  return vec4(c*s,1.);
}`)

export function surfaces(a,light,soil){
  const {sun,axle,head,clock}=light
  const p=positionWorld,e=cameraPosition,s=varying(attribute('state','vec4'))
  const tex=name=>texture(a[name])
  const rock=tex('rock')
  const materials={
    sky:surfaceMaterial(sky(p,e,sun,tex('clouds')),T.BackSide),
    mountain:surfaceMaterial(mountain(p,e,sun,uv(),tex('slopes'),tex('ice'),tex('horizon'),rock)),
    ground:surfaceMaterial(hillside(p,e,sun,normalWorld,uv(),s,rock,tex('grass'),tex('meadow'),texture(soil),light.layers)),
    road:surfaceMaterial(asphalt(p,e,sun,uv(),s,axle,head,tex('asphalt'),tex('contact'))),
    lake:surfaceMaterial(lake(p,e,sun,clock,rock,light.layers)),
    lining:surfaceMaterial(tunnel(p,e,uv(),varying(attribute('details','vec4')),rock))
  }
  materials.sky.depthWrite=false
  return materials
}

const fan=glslFn(`
vec3 alpsFan(vec3 pos,vec4 root,vec4 form,mat4 frame,vec3 eye){
  vec3 offset=eye-(frame*vec4(root.xyz,1.)).xyz;
  vec2 across=normalize(vec2(offset.z,-offset.x)+.0001);
  float lean=(fract(15.61*form.z)-.5)*.196*(pos.y-.21);
  vec2 side=across*root.w*(pos.x+lean);
  return root.xyz+vec3(side.x,pos.y*form.x,side.y);
}`)
const leaves=glslFn(`
vec4 alpsLeaves(vec3 p,vec3 eye,vec4 sun,vec2 st,vec4 form,sampler2D grasses,sampler2D bushes){
  float seed=fract(form.z*3.47);
  float shrub=1.-step(.2,abs(form.y-6.));
  float tree=step(3.9,form.y)*(1.-step(7.9,form.y))*(1.-shrub);
  float kind=mod(form.y,8.);
  vec2 cell=vec2(mod(kind,4.),1.-floor(kind/4.));
  vec4 sprig=texture(grasses,(cell+.018+.964*st)*vec2(.25,.5),.15);
  vec2 crown=vec2(step(.5,seed),step(.5,fract(form.z*31.41)));
  vec4 leaf=texture(bushes,(crown+.01+.98*vec2(st.x,1.-st.y))*.5,.25);
  vec4 tex=mix(sprig,leaf,shrub);
  float d=distance(eye,p);
  float end=mix(mix(114.,329.,shrub),845.,tree)*(.803+.197*seed);
  float weight=1.-smoothstep(.72*end,end,d);
  if(tex.a*weight<.29)discard;
  float green=smoothstep(.27,.86,form.w+.21*seed);
  vec3 straw=mix(vec3(.695,.525,.286),vec3(.365,.391,.14),green);
  vec3 bush=mix(vec3(.436,.321,.163),vec3(.272,.293,.128),seed);
  vec3 pine=mix(vec3(.164,.196,.13),vec3(.22,.273,.169),seed);
  vec3 c=mix(mix(straw,bush,shrub),pine,tree);
  c*=(.483+.66*tex.g+.334*tex.b)*(.55+.61*st.y)*(.885+.23*seed);
  c*=mix(vec3(.922,.949,.93),vec3(1.07,.98,.763),st.x);
  return vec4(alpsMist(c,d,sun),1.);
}`,[mist])
const prop=glslFn(`
vec3 alpsProp(vec3 pos,vec4 x,vec4 y,vec4 z,vec4 seat){
  return mat3(x.xyz,y.xyz,z.xyz)*pos+seat.xyz;
}`)
const enamel=glslFn(`
vec3 alpsEnamel(vec3 n,vec4 x,vec4 y,vec4 z,vec4 sun){
  vec3 axis=mat3(normalize(x.xyz),normalize(y.xyz),normalize(z.xyz))*n;
  float light=max(0.,dot(sun.xyz,axis));
  return vec3(x.w,y.w,z.w)*(.719+.4*light+.126*axis.y);
}`)
const hardware=glslFn(`
vec4 alpsHardware(vec3 p,vec3 eye,vec4 sun,vec3 paint){
  return vec4(alpsMist(paint,distance(p,eye),sun),1.);
}`,[mist])
export function roadside(a,{sun}){
  const root=attribute('root','vec4'),form=attribute('form','vec4')
  const plants=surfaceMaterial(leaves(positionWorld,cameraPosition,sun,uv(),varying(form),texture(a.flora),texture(a.scrub)))
  plants.positionNode=fan(positionGeometry,root,form,modelWorldMatrix,cameraPosition)
  const [x,y,z,seat]=['east','up','along','seat'].map(name=>attribute(name,'vec4'))
  const color=varying(enamel(normalGeometry,x,y,z,sun))
  const posts=surfaceMaterial(hardware(positionWorld,cameraPosition,sun,color))
  posts.positionNode=prop(positionGeometry,x,y,z,seat)
  return {plants,posts}
}
