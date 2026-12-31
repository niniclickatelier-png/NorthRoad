import dimensions from './coachwork.json' with {type:'json'}
import {normal as lampAxis,across as lampRight,up as lampUp,scale as lampScale} from './headlamp.js'
import {enamel} from './enamel.js'
import {compactGraphics} from './picture.js'
import {swatches,available} from './paint.js'
import {cameraProjectionMatrix,cameraViewMatrix,normalView,viewportSize,output} from 'three/tsl'
import * as T from 'three/webgpu'
import {wgslFn,attribute,cameraPosition,cubeTexture,float,mix,normalWorld,positionWorld,positionGeometry,reflectVector,texture,uniform,uv,varying,vec2,vec3,vec4} from 'three/tsl'

export const probeHeight=1.03

// A stripe is only a few metres away. Project a downward reflection
// onto the local road plane and look up that point from the cube's
// centre. Near the horizon the plane gives way to distant scenery.
const pavementRay=wgslFn(`
fn reflectedRoad(ray:vec3f,p:vec3f,axle:vec3f,axes:vec2f,grade:vec2f,probe:f32)->vec3f{
  let up=vec3f(axes.y*grade.y,grade.x,axes.x*grade.y);
  let delta=p-axle;
  let descent=max(0.,-dot(ray,up));
  let height=max(.012,dot(delta,up)-.003);
  let offset=delta-vec3f(0.,probe,0.);
  let influence=smoothstep(.059,.195,descent);
  return ray+offset*(descent*influence/height);
}`)

// A narrow embossed band. The wheel mesh supplies a polar strip, so these
// markings rotate with the actual tyre rather than the camera or chassis.
function sidewall(){
  const c=document.createElement('canvas')
  c.width=2048;c.height=128
  const ctx=c.getContext('2d')
  ctx.fillStyle='#131618';ctx.fillRect(0,0,c.width,c.height)
  ctx.textBaseline='middle'
  ctx.font='bold 60px Arial'
  ctx.letterSpacing='6px'
  for(const [word,at] of [['185/70 VR15',78],['CLASSIC',685],['RADIAL',1211],['TUBELESS',1660]]){
    ctx.fillStyle='#0a0a0c';ctx.fillText(word,at,66,302)
    ctx.fillStyle='#292a2e';ctx.fillText(word,at-2,63,302)
  }
  for(let i=0;i<6;i++)for(let y of [3,113]){
    ctx.fillStyle='#1e2021';ctx.fillRect(0,y+i*2,2048,1)
  }
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=T.RepeatWrapping
  return map
}

// The polar strip spans both sidewalls. Four interrupted channels run
// around the contact band, with narrow transverse cuts on the shoulders.
const treadPattern=wgslFn(`
fn treadPattern(st:vec2f) -> vec3f{
  let v=st.y*20.-10.;
  let turn=st.x*72.;
  let side=abs(v);
  let stamp=turn*.5+step(0.,v)*.235;
  let turnWidth=max(.001,fwidth(turn));
  let width=.043+min(.46,fwidth(v)*.7);
  let rhythm=abs(fract(stamp+.5)-.5);
  let groove=abs(abs(side-.995)-.539+.154*(rhythm-.25));
  let cut=1.-smoothstep(.067,width+.067,groove);
  let shoulder=step(1.53,side);
  let sipe=abs(fract(turn+v*.381+floor(v)*.24+.073*rhythm)-.5);
  let transverse=1.-smoothstep(.024,.071+min(.25,turnWidth*.43),sipe);
  let block=1.-smoothstep(2.91,3.59,side);
  let channels=mix(max(cut,transverse*(.56+.44*shoulder)),.225,smoothstep(.3,1.3,turnWidth));
  let talc=(1.-smoothstep(1.98,2.51,side))*(1.-channels);
  let reflectance=1.+talc*.574-.78*channels*block;
  return vec3f(reflectance*(1.+.096*cos(st.y*378.)),.767+.12*channels,talc);
}
`)

// Moulded vertical prisms and the horizontal cut-off of a sealed-beam unit.
// Vary their density between the diffuser, the centre and the perimeter.
export const flutes=wgslFn(`
fn sealedBeam(local:vec2f)->vec4f{
  // Tangent coordinates on a 212 mm aperture. The main beam, flare
  // wings and small lower prisms were pressed on separate tool paths.
  let x=local.x;let y=local.y;
  let radial=length(local);
  let lateral=abs(x);
  let central=lateral<.317;
  let height=y-.027*x*x;
  let toe=height < -.635;
  let upper=height > .335;
  let panel=select(.187,.059,central);
  let lower=height < -panel;
  let slot=upper&&height>.563&&height<.685;
  let pitch=select(select(11.63,15.62,central||upper),18.36,toe);
  let fanout=select(.113*max(0.,.195-y),-.051*y,upper);
  let taper=select(fanout,-.019,central);
  let row=select(select(.44,.13,upper),.757,lower);
  let u=(x+x*taper)*pitch+row;
  let v=height*select(2.11,12.46,toe)+.444;
  let line=2.*fract(u)-1.;
  let groove=abs(line);
  let crossLine=2.*fract(v)-1.;
  let width=length(fwidth(local));
  let sharp=1.-smoothstep(.293,1.093,width*pitch);
  let relief=select(1.,.512,slot||toe);
  let ridge=mix(.167,pow(groove,5.),sharp);
  let seam=smoothstep(.6,1.,abs(crossLine))*select(.012,.694,toe)*sharp;
  let ring=smoothstep(.889,.946,radial);
  let edge=1.-smoothstep(.009,.049,abs(radial-.902));
  let base=select(.014,-.134,lower);
  let stepY=select(base,.089,upper)+.021*y;
  let bend=vec2f(line*(.189+.216*groove*groove)*relief,
    stepY+crossLine*select(.028,.162,toe));
  let normal=bend*mix(.062,1.,sharp)+vec2f(x,y)*ring*.52;
  let attenuation=1.-.767*ridge-.249*seam-.16*ring;
  let cap=1.-smoothstep(.023,.072,radial);
  let divide=min(abs(height+panel),min(abs(height+.635),abs(height-.335)));
  let band=1.-smoothstep(.003,.023,divide);
  let lobe=.381*max(0.,y+.183);
  let peak=pow(max(0.,1.-abs(line+.585+.148*x)*3.24),2.)*sharp;
  let glint=(.167+.268*lobe)*ridge+(.128+.208*relief)*band+(.412+lobe)*peak;
  return vec4f(normal,attenuation,glint+.192*seam+.147*cap+.543*edge);
}
`)

// The Targa body is a rigid frame. Remove its translation before
// projecting into it, including chassis pitch and suspension travel.
const bodyFrame=wgslFn(`
fn bodyCoordinates(p:vec3f,m:mat4x4f)->vec3f {
  return (vec4f(p-m[3].xyz,0.)*m).xyz;
}
`)

// View from the inside of the laminated screen. Reflect a softened
// projection of the padded top onto the glass. The lowest part of the
// screen sees the cowl, including the dark outlines of the speaker and
// demisters. Leave the winding lights and rear heater to the pane shader.
const innerGlass=wgslFn(`
fn laminated(q:vec3f,n:vec3f,ray:vec3f,m:mat4x4f,st:vec2f,wear:f32)->vec3f{
  let d=(vec4f(ray,0.)*m).xyz;
  let normal=(vec4f(n,0.)*m).xyz;
  let front=step(q.z,-.054)*smoothstep(.39,.59,abs(normal.z));
  let t=(q.y-.914)/max(.001,-d.y);
  let top=q+d*t;
  let pad=min(.65-abs(top.x),.182-abs(top.z+.508));
  let face=smoothstep(-.047,.042,pad)*smoothstep(.02,.096,t)*smoothstep(.07,.31,-d.y);
  let centre=(top.xz-vec2f(.099,-.529))/vec2f(.119,.088);
  let speaker=1.-smoothstep(.69,1.19,length(centre));
  let vent=smoothstep(-.021,.018,min(.02-abs(top.z+.553),.111-abs(abs(top.x)-.409)));
  let rubber=min(min(st.x,1.-st.x)*1.21,min(st.y,1.-st.y)*.58);
  let laminate=1.-smoothstep(.003,.028,rubber);
  let p=vec2f(q.x,.67*st.y+.022);
  let r=min(distance(p,vec2f(-.231,0.)),distance(p,vec2f(.285,0.)));
  let sweep=abs(r-.411);
  let print=(1.-smoothstep(.0008,.0057,sweep))*(.32+.68*wear);
  let arc=sin(1571.*r+1.06*sin(373.*r));
  let film=print*.0028+smoothstep(.374,.437,r)*wear*.0066+wear*(.0016+.0006*arc);
  return front*vec3f(face*(1.-.47*speaker-.6*vent),laminate,film);
}`)

// The 16 mm louvre pitch on the falling engine cover can project to
// less than two pixels. Estimate its span perpendicular to a slat.
// This carries the same average radiance onto the bar and the gap.
const {height,camber,pitch,centre}=dimensions.grille
const grillePitch=wgslFn(`
fn louvres(eye:vec3f,p:vec3f,body:mat4x4f,focal:f32) -> vec4f{
  let toward=eye-p;
  let q=(vec4f(p-body[3].xyz,0.)*body).xyz;
  let dz=q.z-${centre};
  // Cubic fit of the tube centres on deck(x,z) + 10 mm in brightwork.py.
  let bow=vec3f(${camber});
  let rise=vec4f(${height});
  let curve=bow.x+dz*(bow.y+dz*bow.z);
  let x=2.*curve*q.x;
  let tilt= -(rise.y+dz*(2.*rise.z+3.*rise.w*dz))+(bow.y+2.*bow.z*dz)*q.x*q.x;
  let axis=body[0].xyz-x*body[1].xyz;
  let across=body[1].xyz+tilt*body[2].xyz+x*body[0].xyz;
  let height=rise.x+dz*(rise.y+dz*(rise.z+rise.w*dz))-curve*q.x*q.x;
  let norm=max(.012,length(cross(toward,axis)));
  let facing=dot(toward,across);
  let pitch=${pitch}*focal*abs(facing)/(norm*max(.1,length(toward)));
  // Project both slats and backing onto their shared mean surface.
  let shift=(height-q.y)*dot(toward,body[2].xyz)/max(.02,facing);
  return vec4f(pitch,tilt,x,(dz+shift)/${pitch});
}
`)
const grilleBlend=wgslFn(`
fn gainCycles(p:vec4f)->vec2f{
  // The fundamental survives a little below Nyquist. Suppress the
  // higher frequencies first, then crossfade to the resolved tubes.
  let merge=1.-smoothstep(1.534,3.482,p.x);
  let detail=smoothstep(.866,2.18,p.x);
  return vec2f(merge*(1.-.234*detail),1.+.957*cos(6.2831853*p.w)*detail);
}
`)

// The lamp seal stands proud of the wing. Its contact shadow is narrower
// than a vertex of the pressing, especially between the lens and grille.
// Solve the short falloff in the same plane as the two reflector bowls.
const lampContact=wgslFn(`
fn lampSeat(p:vec3f,ambient:f32)->f32 {
  let delta=vec3f(abs(p.x),p.yz)-vec3f(${dimensions.headlamp.centre});
  let h=dot(vec3f(${lampAxis}),delta);
  let uv=vec2f(dot(delta,vec3f(${lampRight})),dot(delta,vec3f(${lampUp})));
  let radius=length(uv/vec2f(${lampScale}));
  let annulus=smoothstep(.117,.128,radius)*(1.-smoothstep(.146,.171,radius));
  let support=annulus*smoothstep(-.029,-.006,h)*(1.-smoothstep(.002,.01,h));
  let gap=max(0.,radius-.129);
  let rim=.937-.412*exp(-95.*gap);
  return mix(ambient,rim,support);
}
`)

// The shield and socket occupy more of the view in the silvered
// dish than in direct sight. Each flute displaces the reflected edge.
export const socket=wgslFn(`
fn shieldReturn(uv:vec2f,axes:vec2f,flute:vec2f)->vec3f {
  let r=length(uv);
  let width=max(.008,length(fwidth(uv)));
  let q=uv-.271*axes+flute*vec2f(.484,.551);
  let bend=q.x*q.x;
  let lower=q.y+.106-.176*bend;
  let hood=length(vec2f(q.x*1.983,lower*4.782));
  let occlusion=1.-smoothstep(.764-width,1.056+width,hood);
  let back=length(vec2f(q.x*1.092,(q.y+.274-.616*bend)*1.95));
  let dish=1.-smoothstep(.593,1.102,back);
  let crescent=abs(q.y+.548-.479*bend+.027*flute.x);
  let arc=(1.-smoothstep(.011,.042+.46*width,crescent))*(1.-smoothstep(.52,.849,abs(q.x)));
  let facet=smoothstep(-.099,.131,flute.x+.31*flute.y);
  let reflected=(.952+.124*facet)*occlusion+.199*dish;
  let rim=(1.-smoothstep(.021,.063+width,abs(r-.838)))*(1.-smoothstep(-.651,-.276,uv.y));
  let shoulder=smoothstep(.49,.88,abs(q.x))*(1.-smoothstep(.184,.512,abs(q.y+.058)));
  let clear=1.-smoothstep(.09,.314,width);
  let top=smoothstep(.171,.28,q.y)*(1.-smoothstep(.46,.514,q.y));
  let window=top*(1.-smoothstep(.218,.429,abs(q.x)));
  let glint=smoothstep(.032,.121,flute.x)*smoothstep(.512,.799,uv.y);
  let rise=window*(.164+1.213*facet)+1.891*glint;
  return vec3f(1.-.931*min(1.,reflected),clear*(arc*(.461+.586*facet)+.936*rim+rise),shoulder);
}`)

// Filter the moulded ribs in screen space. A full lens can shrink
// below one pixel in the travelling camera.
const ribs=wgslFn(`
fn lensRibs(st:vec2f)->vec2f{
  let width=fwidth(st);
  let passBand=1.-smoothstep(vec2f(.236),vec2f(.687),width);
  return cos(st*6.2831853)*passBand;
}`)
const chamber=wgslFn(`
fn returnedLight(st:vec2f,eye:vec2f,incidence:f32,ribs:vec2f,shape:vec2f)->vec2f{
  let width=fwidth(st);
  let u=st.x-shape.x-.164*eye.x+.027*ribs.x;
  let h=st.y-.107*eye.y+.023*ribs.y;
  let q=u*shape.y;
  let drift=.048*incidence+.026*q;
  let lobe=length(vec2f(q+.083,h-.311+drift)*vec2f(1.734,4.881));
  let pupil=length(vec2f(q+.016,h-.778+.51*drift)*vec2f(3.224,6.614));
  let arc=abs(h-.289+drift+q*.311);
  let band=1.-smoothstep(.006,.031+.417*width.y,arc);
  let stripe=band*(1.-smoothstep(.201,.411,abs(q+.058)));
  let inner=1.-smoothstep(.182,.451,abs(q+.093));
  let rays=inner*smoothstep(.24,.791,ribs.y)*(1.-smoothstep(.117,.325,arc));
  let core=.083*(1.-smoothstep(.442,1.07,lobe));
  let highlight=core+.154*exp(-5.61*lobe*lobe)+.487*exp(-5.32*pupil*pupil)+.616*stripe+.268*rays;
  let rim=abs(st.y-.153+.039*ribs.x);
  let rib=1.-smoothstep(.015,.071+.31*width.y,rim);
  let peak=abs(h-.817-.028*ribs.x);
  let line=1.-smoothstep(.031,.096+.32*width.y,peak);
  let upper=-.091+.331*ribs.x+.157*ribs.y;
  let glass=.387*line+.723*rib+.216*max(.0,upper);
  return vec2f(highlight,glass)*(.817+.27*ribs.x+.314*ribs.y);
}`)

// Integrate the 0.65 mm copper traces over a pixel. The actual widths are
// well below one mirror texel. A row of cylinders breaks into orange dashes.
const demister=wgslFn(`
fn demister(st:vec2f,z:f32) -> f32 {
  let band=(st.y-.215)*12.93;
  let p=abs(fract(band+.5)-.5);
  let radius=max(.001,fwidth(band)*.5);
  let within=max(0.,min(.0068,p+radius)-max(-.0068,p-radius));
  let line=mix(within/(2.*radius),.0136,smoothstep(.27,.55,radius));
  let inside=smoothstep(.172,.2,st.y)*(1.-smoothstep(.922,.954,st.y));
  return .74*line*inside*(1.-smoothstep(.647,.685,st.x))*step(.713,z);
}
`)

// Sparse, optically shaded beads on the inside view of the windshield.
// A drop carries its dark lower rim and a pair of caustics in separate channels.
function droplets(){
  const c=document.createElement('canvas')
  const scale=compactGraphics?.5:1
  c.width=1536*scale;c.height=640*scale
  const g=c.getContext('2d')
  g.scale(scale,scale)
  g.fillStyle='#000';g.fillRect(0,0,1536,640)
  let seed=781133
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  for(let i=0;i<3780;i++){
    const x=rand()*1536,y=rand()*640
    if(Math.abs(y-640*.51)<124&&Math.abs(x-1536*.39)<270&&rand()<.73)continue
    const r=.41+4.13*rand()**5
    const shade=g.createRadialGradient(x-.37*r,y-.47*r,0,x,y,r)
    shade.addColorStop(0,'#fffaff')
    shade.addColorStop(.34,'#451000')
    shade.addColorStop(.73,'#550c04')
    shade.addColorStop(.89,'#a64310')
    shade.addColorStop(1,'#000000')
    g.fillStyle=shade;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()
  }
  const map=new T.CanvasTexture(c)
  return map
}

// On narrow curved trim the reflected ray can sweep a large part of
// the probe in a pixel. Filter that footprint even on polished metal.
const metalMip=wgslFn(`
fn metalMip(ray:vec3f,edge:f32)->f32{
  let cone=max(length(dpdx(ray)),length(dpdy(ray)));
  return clamp(log2(max(1.,cone*edge*.24)),0.,3.4);
}`)
export function finishes(a,cube,light,bodyMatrix){
  const inside=uniform(0),ivory=uniform(new T.Color(swatches[0].rgb)),braking=uniform(0),beam=uniform(0)
  const mat={}
  const vis=varying(attribute('color','vec4'))
  const view=cameraPosition.sub(positionWorld).normalize()
  const cos=normalWorld.dot(view).abs().clamp()
  const fresnel=cos.oneMinus().pow(5)
  const local=varying(positionGeometry)
  const fleck=texture(a.clouds,local.xy.add(local.zz.mul(vec2(.312,.475))).mul(.26))
  const grain=texture(a['rock-n'],local.yz.add(local.xz.mul(.727)).mul(3.21))
  const body=uniform(bodyMatrix)
  const relative=varying(bodyFrame(positionWorld,body))
  const low=relative.y
  const visibility=mix(vis.g,vis.r,normalWorld.y.mul(.5).add(.5)).mul(.721).add(vis.b.mul(.279))
  const occlusion=visibility.mul(.927).add(.073)
  const reflection=(rough=0,dir=reflectVector)=>{
    const ray=typeof rough==='number'&&rough>2.83?dir:pavementRay(dir,positionWorld,light.axle,light.axes,light.grade,float(probeHeight))
    return cubeTexture(cube,ray,typeof rough==='number'?uniform(rough):rough).rgb.mul(light.specular)
  }
  const sky=reflection(.38)
  const faceWidth=uniform(512).onRenderUpdate(()=>cube.renderTarget.width)
  const polish=metalMip(reflectVector,faceWidth)
  const shell=new T.MeshPhysicalNodeMaterial({roughness:.305,metalness:.018,side:T.DoubleSide,clearcoat:.98,clearcoatRoughness:.086})
  const dirt=low.smoothstep(.18,.535).oneMinus().mul(fleck.g.mul(.59).add(grain.r.mul(.15))).mul(.49)
  const varnish=reflectVector.add(vec3(grain.xy.sub(.5),0).mul(.017)).normalize()
  const topLight=normalWorld.y.mul(.38).add(.904).clamp(.51,1.06)
  const paint=mix(ivory,vec3(.202,.145,.105),dirt)
  const shellAO=lampContact(relative,occlusion)
  shell.colorNode=paint.mul(shellAO).mul(topLight)
  // Opaque materials can share the unused 0…1 range of the motion
  // receiver channel. Keep the original sprite's ivory and tail lamps
  // recognisable in shadow on the extra radio station.
  shell.receiverNode=uniform(.75)
  // Dust kicked up from the road broadens the reflected footprint on
  // the lower panels. Preserve a clear reflection above the beltline.
  const coatMip=varnish.y.negate().smoothstep(.023,.261).mul(low.smoothstep(.27,.69).oneMinus()).mul(1.58).add(dirt.mul(1.2)).add(.134)
  const returnLight=uniform(.079)
  shell.emissiveNode=reflection(coatMip,varnish).mul(fresnel.mul(.83).add(returnLight)).add(reflection(3.5).mul(.019)).mul(shellAO).mul(dirt.oneMinus())
  shell.clearcoatNode=light.specular.mul(.98)
  shell.clearcoatRoughnessNode=grain.r.mul(.055).add(.079).add(dirt.mul(.68))
  mat.ivory=shell
  const metal=(name,c,m,r,env=0,detail=false,specular=1)=>{
    const base={metalness:m,roughness:r,side:T.DoubleSide}
    const f=specular===1?new T.MeshStandardNodeMaterial(base):
      new T.MeshPhysicalNodeMaterial({...base,specularIntensity:specular})
    const color=uniform(new T.Color(c))
    f.colorNode=color.mul(occlusion)
    if(env>0){
      // A rough metal sees a cone, not the nearest texel. Use its GGX
      // width to choose a footprint on the mipmapped reflection probe.
      const mip=Math.log2(1+148*r*r)
      const ref=reflection(name==='chrome'?polish.max(mip):mip)
      f.emissiveNode=ref.mul(uniform(env)).mul(occlusion)
    }
    if(detail){
      f.roughnessNode=grain.r.mul(.2).add(uniform(r-.085))
      f.colorNode=f.colorNode.mul(fleck.g.mul(.24).add(.87))
    }
    mat[name]=f
    return f
  }
  mat.rail=new T.MeshStandardNodeMaterial({metalness:.95,roughness:.124,color:0x80786e})
  mat.rail.emissiveNode=reflection(polish.max(.38)).mul(.62)
  const brass=mat.brass=new T.MeshStandardNodeMaterial({metalness:.83,roughness:.317,color:0xd3984e})
  brass.emissiveNode=reflection(2.1).mul(vec3(.522,.321,.117))
  // Grain runs down each oiled slat. Use the rack's coordinates so
  // the fibres continue across the rounded ends and onto the sides.
  const oak=mat.oak=new T.MeshStandardNodeMaterial({metalness:.018,roughness:.435})
  const knot=texture(a.clouds,local.xz.mul(vec2(2.91,1.4))).rg
  const grainUV=vec2(local.x.mul(9.72).add(local.y.mul(6.24)).add(knot.r.mul(.213)),local.z.mul(.193))
  const fibre=texture(a.ground,grainUV).r
  const early=grainUV.x.mul(158.).add(knot.g.mul(6.6)).sin().mul(.081)
  const cut=fibre.add(knot.g.mul(.186)).add(early).smoothstep(.297,.81)
  oak.colorNode=mix(vec3(.092,.027,.011),vec3(.289,.131,.059),cut)
  oak.emissiveNode=reflection(3.4).mul(.028)
  metal('chrome',0xaea9a6,.97,.117,.84)
  metal('mirror',0xdadada,.98,.059,.9)
  metal('grilleSilver',0x988f84,.78,.22,.36)
  metal('disc',0x504943,.53,.641,.065,true)
  metal('black',0x121215,.02,.77)
  metal('rubber',0x191817,.02,.71,0,true)
  metal('grille',0x0b0b0a,.34,.84)
  const focal=cameraProjectionMatrix.element(1).y.mul(viewportSize.y).mul(.5)
  const pitch=varying(grillePitch(cameraPosition,positionWorld,body,focal))
  const blend=grilleBlend(pitch)
  const grille=relative.z.greaterThan(1.44).select(1.,0.).mul(blend.x)
  const coverNormal=body.mul(vec4(pitch.z,1.,pitch.y,0.)).xyz.normalize()
  const coverSky=reflection(4.27,view.negate().reflect(coverNormal))
  const coverPlate=coverSky.mul(.053).div(coverSky.mul(.53).add(1.))
  const coverFill=light.indirect(coverNormal)
  const oxidised=coverPlate.add(coverFill.mul(coverFill.g.smoothstep(.129,.284).mul(.024).add(.045))).mul(blend.y)
  const replace=k=>vec4(mix(output.rgb,oxidised,k),output.a)
  mat.grille.outputNode=replace(grille)
  // Beyond the ends of the dark inlet the slats sit on ivory.
  // Leave those ends reflective and keep the cross braces recessed.
  const bridge=relative.z.greaterThan(1.44).select(uv().y,0.)
  const blades=grille.mul(relative.x.abs().smoothstep(.401,.418).oneMinus())
  mat.grilleSilver.outputNode=vec4(mix(output.rgb,oxidised,blades).mul(bridge.mul(-.71).add(1)),output.a)
  metal('shut',0x070708,.04,.84)
  metal('leather',0x1b1816,.02,.57,0,true)
  metal('hide',0x262323,.01,.65,0,true)
  metal('wood',0x9a4d21,.09,.24,.025,true)
  metal('top',0x232121,.01,.68,.012,true)
  // Carbon black is matte in full sun. Keep the shoulder a little
  // dustier than the soft sidewall, especially between the tread blocks.
  const shoulder=metal('tyre',0x17191d,0,.83,0,true,.27)
  const side=metal('sidewall',0x131618,0,.805,0,false,.211)
  const stamp=texture(sidewall(),vec2(uv().x.oneMinus(),uv().y)).rgb
  side.colorNode=stamp.mul(occlusion).mul(fleck.g.mul(.341).add(.957))
  // The moulded lettering and sidewall ridges scatter the sky, even
  // on the dark side of the car. Reduce the lobe in the road contact.
  const shoulderLight=light.indirect(normalWorld).mul(low.smoothstep(.015,.462).mul(.34).add(.317))
  const scatter=mix(vec3(.0125,.0111,.0108),stamp,.34)
  side.emissiveNode=scatter.mul(occlusion).mul(shoulderLight)
  shoulder.emissiveNode=shoulder.colorNode.mul(shoulderLight).mul(.66)
  metal('enamel',0x252325,.21,.291,.052)
  const rim=metal('rim',0xc4beb4,.642,.271,0,true)
  const soft=reflection(3.78)
  const satin=mix(soft,vec3(soft.dot(vec3(.236,.607,.157))),.66)
  rim.emissiveNode=satin.mul(vec3(.363,.356,.336)).mul(occlusion)
  const tread=metal('tread',0x222426,0,.82,0,true,.52)
  const block=treadPattern(uv())
  tread.roughnessNode=block.g
  tread.colorNode=tread.colorNode.mul(block.r).add(vec3(.038,.033,.028).mul(block.b).mul(occlusion))
  const steel=metal('steel',0x96938f,.88,.39)
  const brushed=texture(a['rock-n'],uv().mul(vec2(4.2,.19))).rgb
  // Elongate the specular lobe across the brushing on the steel band.
  const across=body.mul(vec4(0,0,1,0)).xyz
  const tangent=across.sub(normalWorld.mul(across.dot(normalWorld))).normalize()
  const brushRay=reflectVector.add(brushed.sub(.5).mul(.069))
  let brushedLight=reflection(3.44,brushRay).mul(.32)
  for(const shift of [-.19,-.078,.078,.19]){
    brushedLight=brushedLight.add(reflection(4.694,brushRay.add(tangent.mul(shift))).mul(Math.abs(shift)<.1?.22:.12))
  }
  const steelTone=mix(brushedLight,vec3(brushedLight.dot(vec3(.299,.587,.114))),.645)
  steel.emissiveNode=steelTone.mul(.362).mul(occlusion).mul(brushed.r.mul(.174).add(.901))
  steel.roughnessNode=brushed.r.mul(.193).add(.315)
  // All panes share one mesh with outward winding. Show the back of the
  // opposite pane before laying the near reflection over it. Index order
  // alone reverses this blend when the camera travels ahead of the car.
  const glass=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:false})
  // Lower only the right winding pane, including its rolled edge. Follow
  // the rake of the chrome divider in greenhouse.py, leaving the fixed
  // quarterlight and the wraparound rear screen in the shared glass mesh.
  const lowered=uniform(0)
  const divider=relative.y.sub(.863).mul(.110/.346).sub(.095)
  glass.maskNode=lowered.lessThan(.5).or(relative.x.lessThan(.5))
    .or(relative.z.lessThan(divider)).or(relative.z.greaterThan(.67))
  // Colours here are radiance at the outer surface. Transmission is controlled
  // by coverage, so the interior and opposite panes remain visible.
  const f0=fresnel.mul(.82).add(.083)
  const trans=mix(.321,.027,inside)
  const pupil=uv()
  const skyDust=light.shade.mul(-.923).add(1)
  const dust=texture(a.clouds,pupil.mul(1.728)).g.smoothstep(.924,.998).mul(.061).mul(skyDust)
  const bead=texture(droplets(),pupil.add(vec2(0,light.t.mul(.003).sin().mul(.011)))).rgb.mul(light.spray)
  const smear=texture(a.clouds,pupil.mul(vec2(3.14,2.8))).r
  const faint=innerGlass(relative,normalWorld,reflectVector,body,pupil,smear).mul(inside)
  const coverage=bead.r.mul(.87).add(dust).mul(inside).add(faint.y.mul(.137)).add(faint.z)
  const trace=demister(uv(),relative.z)
  glass.opacityNode=mix(f0.add(trans).add(coverage),1,trace).clamp(0,.989)
  // Both halves of the curved rear screen start at u=0. The middle
  // joint is continuous glass. Keep the edge tint at the seals only.
  const first=relative.z.greaterThan(.713).select(1,pupil.x)
  const border=first.min(pupil.x.oneMinus()).min(pupil.y).min(pupil.y.oneMinus())
  const tint=mix(vec3(.003,.009,.007),vec3(.0004,.002,.0016),border.smoothstep(0,.081))
  const density=low.smoothstep(.86,1.34)
  const greySky=mix(sky,vec3(sky.dot(vec3(.24,.69,.07))),.34)
  const glaze=greySky.mul(vec3(.87,1.03,.958)).mul(density.mul(.59).add(.64))
  const etched=faint.z.add(faint.y.mul(.0035)).mul(skyDust)
  const pad=faint.x.mul(skyDust).mul(vec3(.0091,.0081,.0076))
  const throughPane=mix(glaze.mul(f0).mul(.29),pad,faint.x).add(etched)
    .add(dust.mul(.33)).add(bead.g.mul(.72))
  const radiance=mix(glaze.mul(f0),throughPane,inside).add(tint)
  glass.colorNode=mix(radiance,vec3(.058,.023,.011),trace).div(glass.opacityNode)
  mat.windows=glass
  const lens=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true})
  // Both optical surfaces carry the same projection onto the rim.
  const coords=uv().mul(2).sub(1)
  const flute=flutes(coords)
  const sign=relative.x.sign()
  const right=vec3(sign.mul(lampRight[0]),0,lampRight[2])
  const up=vec3(sign.mul(lampUp[0]),lampUp[1],lampUp[2])
  const ripple=body.mul(vec4(right.mul(flute.x).add(up.mul(flute.y)),0)).xyz
  const ray=reflectVector.add(ripple).normalize()
  const sight=vec4(view,0).mul(body).xyz
  const glassAxes=vec2(sight.dot(right),sight.dot(up))
  const shield=socket(coords,glassAxes,flute.xy)
  lens.opacityNode=float(.229).add(fresnel.mul(.427)).add(beam.mul(.168))
  const edge=coords.length().smoothstep(.56,1.11)
  const hot=coords.length().smoothstep(.041,.86).oneMinus().pow(2)
  const lit=vec3(1,.805,.559).mul(beam).mul(hot.mul(2.34).add(.235)).mul(flute.z.add(flute.w))
  const through=mix(shield.x,1,.156)
  const lensSky=reflection(.53,ray).mul(.693).mul(through.mul(.65).add(.35))
  lens.colorNode=lensSky.add(flute.w.mul(through)).add(lit)
  mat.headlamp=lens
  const bowl=metal('bowl',0xb6b0a7,.971,.214)
  // Light coming back from the silver passes through the moulding
  // again. Split the sun on the same prisms that distort the sky.
  bowl.normalNode=normalView.add(cameraViewMatrix.mul(vec4(ripple,0)).xyz.mul(.487)).normalize()
  const caustic=ray.add(ripple.mul(1.796)).normalize()
  const bounce=reflection(.448,caustic)
  const inner=mix(bounce,vec3(bounce.dot(vec3(.266,.623,.111))),.823).mul(flute.z).mul(1.592).add(.018)
  const chrome=shield.y.mul(.918).add(shield.z.mul(.261))
  const caustics=mix(bounce,vec3(1,.989,.946),.578).mul(chrome)
  bowl.emissiveNode=inner.add(flute.w.mul(.871)).mul(edge.mul(-.36).add(1))
  bowl.outputNode=vec4(output.rgb.mul(shield.x.mul(1.135)).add(caustics).add(lit.mul(.794)),output.a)
  mat.bulb=new T.MeshBasicNodeMaterial()
  mat.bulb.colorNode=vec3(1,.946,.837).mul(beam.mul(12).add(.434))
  // Pressed glass over three separate reflector chambers. The darker
  // horizontal divider and tiny corner prisms move through the highlight.
  for(const [name,hex,cols] of [['amber',0xe57412,57],['ruby',0xb00617,17],['prism',0xbbb6ae,11],['reflector',0x9e0910,21]]){
    const f=metal(name,hex,.281,.158)
    if(name!=='prism')f.receiverNode=float(name==='amber'?.625:.5)
    const color=uniform(new T.Color(hex))
    const u=uv().x,h=uv().y
    const edge=u.min(u.oneMinus()).min(h.min(h.oneMinus())).smoothstep(.022,.144)
    const facets=ribs(uv().mul(vec2(cols,name==='reflector'?13:23)))
    const rows=facets.y,grooves=facets.x
    const prism=rows.mul(grooves).mul(.233).add(rows.mul(.19)).add(grooves.mul(.111)).add(.705)
    const aim=name==='amber'?.211:.52
    const r=vec2(u.sub(aim).mul(name==='amber'?3.44:1),h.sub(.35)).length()
    const bulb=r.smoothstep(.059,.437).oneMinus()
    const ridge=h.sub(.545).abs().smoothstep(.01,.033)
    const rim=prism.mul(.32).add(.65).mul(ridge.mul(.61).add(.39))
    f.colorNode=color.mul(occlusion).mul(rim).mul(edge.mul(.30).add(.35))
    // Unpowered lenses show the silvered cup through the coloured
    // prisms. Only the ruby chamber carries the two-filament lamp.
    const lamp=name==='ruby'?braking.mul(2.01).add(beam.mul(.276)):float(0)
    const cup=bulb.mul(name==='reflector'?.009:.036).add(.013).mul(occlusion)
    const lightCell=cup.add(lamp.mul(bulb.add(.231)))
    const highlight=reflection(.62,reflectVector.add(vec3(grooves,rows,0).mul(.037)))
    const lensImage=highlight.mul(fresnel.mul(.22).add(.053)).mul(h.mul(.84).add(.58))
    f.emissiveNode=color.mul(lightCell).mul(prism.mul(.88).add(.36)).mul(edge).mul(ridge).add(lensImage)
    if(name==='reflector')continue
    // The mirrored lower cup and the small facets above the divider
    // catch a bright sky even when the bulb is off. Keep the number
    // plate light, which shares the clear material, out of the cups.
    const glass=name==='prism'
    const panel=glass?relative.x.abs().smoothstep(.29,.31):float(1)
    const amber=name==='amber'
    // Only the clear lens shares its material with the plate light.
    // For the other lenses panel is exactly 1. Fold the mix here so
    // Firefox's WGSL validator never receives an all-literal mix().
    const base=glass?mix(1,.491,panel):amber?.343:.715
    f.colorNode=f.colorNode.mul(base)
    const look=vec2(sight.x.mul(sign),sight.y)
    const incidence=light.dir.dot(normalWorld)
    const range=vec2(amber?.297:aim,amber?2.05:1.51)
    const sweep=chamber(uv(),look,incidence,facets,range)
    const lightRay=reflectVector.add(vec3(facets.x.mul(.21),.659,0)).normalize()
    const sky=reflection(4.387,lightRay)
    const energy=sky.dot(vec3(.26,.609,.131))
    const visibility=energy.div(energy.add(.394)).mul(1.39).add(incidence.max(0).mul(.48))
    const returnColor=glass?vec3(.878,.931,1):name==='ruby'?vec3(1,.001,.018):vec3(1,.261,.001)
    // A silver facet sends the brightest flash to the trailing
    // three-quarter view. Straight behind it only the inner rib shows.
    const grazing=look.x.abs().smoothstep(.193,.358)
    const side=amber?grazing.mul(3.521).add(.768):grazing.mul(.277).add(.356)
    const tint=returnColor.mul(glass?sweep.y:sweep.x.mul(side))
    const inside=tint.mul(visibility).mul(panel).mul(edge).mul(ridge).mul(occlusion)
    const transmission=amber?vec3(1.21,.875,.541):vec3(1.23,.719,.826)
    if(!glass)f.emissiveNode=f.emissiveNode.mul(transmission)
    f.emissiveNode=f.emissiveNode.add(inside)
  }
  mat.badge=enamel()
  function livery({color,wishes}){
    const paint=swatches[available(color,wishes)?color:0]
    ivory.value.set(paint.rgb)
    shell.metalness=paint.wishes?0:.018
    returnLight.value=paint.wishes?.041:.079
    shell.receiverNode.value=paint.ink??.75
    lowered.value=wishes?1:0
  }
  return {mat,ivory,braking,beam,inside,livery}
}
