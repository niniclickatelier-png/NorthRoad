import * as T from 'three/webgpu'
import {uv,vec2,vec3,positionLocal,positionWorld,cameraPosition,cameraViewMatrix,wgslFn} from 'three/tsl'
import {lens} from './headlamp.js'
import {mount} from './bays.js'

// Project the hull, cabin and cases from each ceiling light. Use a wider
// penumbra on the taller sections. The contact bake supplies the tyres.
const silhouette=wgslFn(`
fn coachShadow(q:vec2f,delta:vec3f,axes:vec2f,grade:vec2f)->f32{
  let side=delta.x*axes.x-delta.z*axes.y;
  let ahead=-delta.x*axes.y-delta.z*axes.x;
  let direction=vec2f(side,ahead*grade.x+delta.y*grade.y)/max(delta.y*grade.x-ahead*grade.y,1.);
  let hull=abs(q+.453*direction)-vec2f(.451,1.678);
  let cabin=abs(q+1.013*direction+vec2f(0.,.294))-vec2f(.417,.786);
  let rack=abs(q+1.575*direction+vec2f(.013,.28))-vec2f(.399,.241);
  let a=smoothstep(.237,.402,length(max(vec2f(.0),hull)));
  let b=smoothstep(.081,.369,length(max(vec2f(.0),cabin)));
  let c=smoothstep(.037,.433,length(max(vec2f(.0),rack)));
  return 1.-a*b*c;
}`)
const pools=wgslFn(`
fn throwLight(p:vec3f,axle:vec3f,axes:vec2f,grade:vec2f,lamps:f32,street:f32,bay:vec2f,fitting:vec4f,lining:vec4f)->vec3f{
  if(lamps+street<=0.){return vec3f(0.);}
  let off=p-axle;
  let x=off.x*axes.x-off.z*axes.y;
  let z=-off.x*axes.y-off.z*axes.x;
  // Two dipped beams from the centres of the glass, in car space.
  // Lift the cutoff on the right shoulder and dip it on the left.
  let forward=z*grade.x+off.y*grade.y;
  let travel=forward-${-lens[2]};
  let y=(off.y*grade.x-z*grade.y-${lens[1]})/max(.115,travel);
  let aim=(x+vec2f(${lens[0]},-${lens[0]}))/max(.115,travel)-vec2f(.007,.031);
  let cone=exp(-4.242*aim*aim-vec2f(14.58*(y+.113)*(y+.113)));
  let hot=exp(-28.44*aim*aim-vec2f(116.*(y+.063)*(y+.063)));
  let tilt=clamp(.24*aim,vec2f(.0),vec2f(.069));
  let cutoff=1.-smoothstep(vec2f(-.037),vec2f(.019),vec2f(y)-tilt);
  let spill=dot(.64*cone+.59*hot,.042+.958*cutoff);
  let v=lamps*spill*smoothstep(.21,.941,travel)*10.51/(3.35+travel*travel*.878);
  let headlamp=vec3f(1.,.779,.46)*v;
  if(street<=.0){return headlamp;}
  let stride=abs(fract((-p.z-${mount.first}.)/${mount.spacing}.+.5)-.5)*${mount.spacing}.;
  let a=abs(bay.x);
  let drop=${mount.y}-bay.y;
  let span=vec2f(a-${mount.x},a+${mount.x});
  // Direct lobes are cut off above the lens. Keep a little warm light
  // on the crown from the reflector housing and the pavement below.
  let d2=span*span+vec2f(drop*drop+1.55+stride*stride);
  let incidence=clamp((1.24*drop+vec2f(.37,.87))*inverseSqrt(d2),vec2f(0.),vec2f(1.));
  let ceiling=1.-smoothstep(3.64,5.247,bay.y);
  let spread=exp(-.072*stride*stride);
  var light=vec2f(1.);
  if(fitting.w>0.&&bay.y<.1&&dot(off,off)<36.){
    let ray=fitting.xyz-p;
    let dx=vec3f(select(-${mount.x},${mount.x},bay.x>=0.),0.,0.);
    let at=vec2f(x,forward);
    let near=coachShadow(at,ray+dx,axes,grade);
    let far=coachShadow(at,ray-dx,axes,grade);
    light-=vec2f(near,far)*fitting.w*.983;
  }
  let beam=dot(incidence*light/d2,vec2f(4.36,4.29))*(.156+.844*spread)*ceiling;
  let rim=exp(-.46*span.x*span.x-.214*stride*stride)*.045;
  let bounce=(.019+.046*ceiling)*(.487+.513*spread)*(.419+.291*(light.x+light.y));
  let fixture=lining.rgb*(beam+rim+bounce);
  return headlamp+street*(fixture+vec3f(.004,.0043,.0047));
}`,[silhouette])
export function poolsOfLight(l,street,x,y=0){
  return pools(positionWorld,l.axle,l.axes,l.grade,l.lamps,street,vec2(x,y),l.fixture,l.lining)
}

// Small local diffraction patterns for the high-luminance lamps. Each
// fitting carries a camera-facing quad tucked under its glass, depth
// tested against the lining. Nothing is drawn across an occluding wall.
const iris=wgslFn(`
fn rays(st:vec2f,d:f32)->f32{
  let q=(st-.5)*2.;
  let r=length(q);
  let aa=clamp(fwidth(r),.0,.19);
  let axis=vec3f(.169*q.x+.986*q.y,-.769*q.x+.639*q.y,.938*q.x+.347*q.y);
  let w=.0062+.007*r+aa*.398;
  let spread=exp(-abs(axis)/w);
  let lines=dot(spread,vec3f(1.,.629,.792))*.014/max(.014,w);
  let halo=.037*exp(-8.64*r)+.231*exp(-14.7*r);
  let streaks=.116*lines*pow(1.-saturate(r),1.54);
  return (halo+streaks)*(1.-smoothstep(.54,1.,r))*(1.-smoothstep(17.,84.,d));
}`)
const quad=wgslFn(`
fn lens(p:vec3f,st:vec2f,m:mat4x4f)->vec3f{
  let right=vec3f(m[0].x,m[1].x,m[2].x);
  let up=vec3f(m[0].y,m[1].y,m[2].y);
  let toward=vec3f(m[0].z,m[1].z,m[2].z);
  return p+right*(st.x-.5)*1.47+up*(st.y-.5)*1.47+toward*.493;
}`)
export function halation(group,centres,profile){
  const g=new T.BufferGeometry(),points=[],tex=[],idx=[]
  for(const centre of centres){
    const base=points.length/3
    points.push(...centre,...centre,...centre,...centre)
    tex.push(0,0,1,0,1,1,0,1)
    idx.push(base,base+1,base+2,base,base+2,base+3)
  }
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
  g.setIndex(idx)
  const m=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false,blending:T.AdditiveBlending})
  m.positionNode=quad(positionLocal,uv(),cameraViewMatrix)
  m.colorNode=vec3(...profile.light).mul(1.06).add(.17)
  m.opacityNode=iris(uv(),positionWorld.sub(cameraPosition).length())
  const flare=new T.Mesh(g,m)
  flare.renderOrder=8
  group.add(flare)
}
