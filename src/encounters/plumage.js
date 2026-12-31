import {Vector3,Euler,DoubleSide,MeshStandardNodeMaterial} from 'three/webgpu'
import {diffuseColor,faceDirection,normalWorld,positionGeometry,uv,vec3,wgslFn} from 'three/tsl'
import {emboss} from '../trim.js'
import {TAU,hash,smooth,mix,clamp} from '../route.js'
import {Shape,group,tint} from './shape.js'

const {PI,sin,cos,sqrt,abs,round,max}=Math
const quill=0x342e1d,ink=0x271f16
const barbs=wgslFn(`
fn barbs(p:vec3f,st:vec2f)->vec2f{
  let g=p*vec3f(876.,162.,708.);
  let r=dot(g,vec3f(.61,1.,.54));
  let a=sin(r+2.9*sin(.171*g.z+.042*g.x)+1.7*sin(.72*g.x));
  let t=sin(2.12*r+.47*g.x+.71*g.z);
  let k=1.-smoothstep(.0006,.0045,max(length(dpdx(p)),length(dpdy(p))));
  let v=dot(g,vec3f(.37,-.8,-.08));
  let flake=sin(v+3.33*sin(g.z*.053+v*.222))*sin(g.x*.14+g.z*.16);
  // Each vane has a narrow shaft. Fibres sweep out and back from it,
  // following the individual feather through the folding motion.
  let x=abs(2.*st.x-1.);
  let width=fwidth(st.x)*1.2;
  let region=smoothstep(.03,.23,st.y);
  let shaft=(1.-smoothstep(.005,.031+width,x))*(1.-smoothstep(.06,.25,width))*region;
  let arc=st.y-x*(.094+.114*st.y+.067*x);
  let phase=arc*154.+1.25*sin(51.*arc)+sin(g.x*.174+g.z*.093);
  let pattern=(sin(phase)*.19+sin(phase*1.616)*.133)
    *(1.-smoothstep(1.,3.6,fwidth(phase)))*region;
  let bevel=(.6+.4*sin(x*11.+st.y*8.))*smoothstep(.53,.91,x)*region;
  let shade=(a*.107+t*.088+flake*.27)*k+pattern-.184*bevel+.31*shaft;
  return vec2f(1.+shade,.00046*shade+.00028*shaft-.00061*bevel);
}`)
// The feathers are backlit for most of the road. Wrap sky light from the
// probe around each vane and let sun through its thin, pigmented edges.
export function plumage(light,roughness){
  const m=new MeshStandardNodeMaterial({vertexColors:true,roughness:roughness??.86,side:DoubleSide})
  const upward=normalWorld.y.mul(.156).add(.216)
  const bounce=light.indirect(normalWorld).dot(vec3(.212,.715,.073)).mul(upward)
  const scatter=normalWorld.dot(light.dir).negate().max(0).mul(roughness?.037:.094)
  m.emissiveNode=diffuseColor.rgb.mul(bounce.add(scatter).mul(vec3(1.06,1,.93)))
  if(roughness)return m
  const v=barbs(positionGeometry,uv()).toVar()
  m.colorNode=vec3(v.x)
  // Both sides of a paper-thin vane need a normal facing the eye.
  m.normalNode=emboss(v.y).mul(faceDirection)
  return m
}

// Shingled coverts following a curved surface. A narrow dark terminal
// band belonging to each feather gives kea their scalloped outline.
export function mantle(shape,centre,radii,angle,rows,around,brown,olive,seed=0){
  const [rx,ry,rz]=radii
  const rot=new Euler(...angle),o=new Vector3(...centre)
  shape.oval(centre,radii,tint(quill,brown,.39),angle,19,22)
  const p=new Vector3()
  for(let i=0;i<rows;i++){
    const a=-PI*.47+PI*.925*i/rows
    const count=max(5,round(around*cos(a)))
    for(let j=0;j<count;j++){
      const n=seed*10000+i*271+j*31
      const b=TAU*(j+(i%2)*.45+.15*(hash(n+6)-.5))/count
      const hue=tint(brown,olive,clamp(.24+.54*(1+cos(b))*.5+(hash(n)-.5)*.63))
      const size=1.36+.55*hash(n+2)
      // The short down around the bill has much softer tips. Break up
      // the rows across the forehead without opening seams at the poles.
      const edge=tint(hue,ink,rx<.06?.52:rx<.08?.67:.737)
      const offset=.52*(hash(n+237)-.5)+.17*sin(b*4+2*a)
      const twist=hash(n+25)-.5
      shape.patch(4,5,false,(u,v)=>{
        const dx=u*2-1
        const h=a+(offset+v*size-.41*dx*dx+dx*.39*twist)/rows*PI
        const z=b+(dx*.696+.064*sin(i)+v*twist*.35)*TAU/count
        const fray=.13*hash(n+v*50+u*64)
        const f=1.003+v*(.0037/ry)*(.86+fray+twist*.51-.55*dx*dx)
        p.set(rx*sin(h),ry*cos(h)*cos(z),rz*cos(h)*sin(z)).multiplyScalar(f).applyEuler(rot).add(o)
        return [p.x,p.y,p.z,v===1?edge:hue,(.73+.47*v-.12*abs(dx))*(.6+.66*hash(n+4)+fray),[u,v]]
      })
    }
  }
}

// The wing is built flat along local X. Individual tapered vanes bow
// away from the shaft. Dorsal and ventral coverts overlap the same set
// of long flight feathers, so a banking wing exposes its orange lining.
function feather(s,side,start,end,width,hue,trim,depth=1,bars=false,bank=0){
  const [x,y,z]=start,[a,b,c]=end
  const edge=tint(hue,trim,.866)
  const shaft=tint(hue,0xc4af7d,.141)
  const stripe=tint(hue,0xc4ac76,.72)
  s.patch(8,bars?14:7,false,(u,v)=>{
    const dx=2*u-1
    const chord=.13+.93*sqrt(max(0,sin(PI*(.08+v*.86))))
    const t=v-((bars?.071:.144)*dx*dx+.027*dx)*v
    const w=width*chord
    const crown=w*(depth*(.194-.169*dx*dx)+bank*dx)
    const barred=bars&&t<.68&&cos(t*38+dx*1.7)>.61
    const col=(v===1||u===1||u===0)?edge:barred?stripe:u===.5?shaft:hue
    return [mix(x,a,t),mix(y,b,t)+crown,side*(mix(z,c,t)+w*dx),col,.8+.36*v,[u,v]]
  },side*depth<0)
}

export function wing(parent,mat,side){
  const mount=group(parent,-.047,.037,side*.048)
  const s=new Shape()
  const cover=0x777932,rust=0xc74715
  s.loft('x',[
    [-.043,0,0,.003,.006],[-.013,0,0,.017,.058],[.06,0,-.006*side,.025,.076],
    [.122,0,-.005*side,.02,.077],[.185,.002,0,.014,.062],[.225,.004,.023*side,.002,.02]
  ],cover,24,4,p=>{if(p[1]<-.003)p[3]=rust})
  // Ten separate primaries and a shorter inner fan of secondaries.
  const fan=new Shape()
  for(let j=0;j<10;j++){
    const f=j/9
    const hue=tint(0x302831,0x204946,.28+.55*f)
    feather(fan,side,[.155,-.006+.003*f,-.036+.083*f],
      [.319+.105*sin(.1+f*2.26),-.033+.024*f,-.186+.251*f],.024,hue,0x202022,1,true,.13)
  }
  for(let j=0;j<11;j++){
    const f=j/10
    feather(fan,side,[.132*f,.001,0],[.103+.184*f,-.028,-.156-.037*f],.027,
      tint(0x373338,0x394b32,.62*hash(j)),0x211e17,1,true)
  }
  // Long green greater coverts bridge the shoulder and the primaries.
  // Keep them on the upper surface so they slide over the folded fan.
  for(let j=0;j<7;j++){
    const f=j/6,z=(f-.5)*.112
    feather(s,side,[.118,.008,z],[.277+.041*sin(.4+f*2.6),-.006+.009*f,z-.021],.022,
      tint(0x1c6558,0x65802c,.35*hash(j+9)+f*.26),0x173936)
  }
  for(let row=0;row<8;row++){
    for(let j=0;j<8;j++){
      const f=j/7,seed=j+row*19
      const x=-.035+.026*(7-row)+.012*hash(seed)
      const z=(f-.5)*(.151-.019*abs(row-3.5))+.007*(row%2)
      const k=.027-.012*(2*f-1)**2-.0017*abs(row-3.5)
      const hue=tint(row<2?0x226053:0x536727,0xc0ad6b,.63*hash(seed+101))
      feather(s,side,[x,k-.008,z],[x+.089+.014*hash(seed+42)-.027*row/7,k+.007,z*1.24-.015],
        .016+hash(seed+12)*.002,hue,ink)
      feather(s,side,[x,-k,z*.8],[x+.094,-k-.009,z*1.32-.022],.017,
        tint(0xe56322,0x9f280b,.71*hash(seed)),0x752b19,-1)
    }
  }
  s.add(mount,mat)
  const tips=fan.add(mount,mat)
  return (spread,stroke,flex)=>{
    mount.rotation.set(side*PI*.5*(1-spread)+side*flex,-side*1.42*spread,
      mix(-.524,stroke,spread),'YZX')
    mount.scale.set(.66+.34*spread,1,.55+.45*spread)
    tips.scale.z=mix(.315,1,spread)
    tips.position.z=side*.005*(1-spread)
    tips.rotation.y=side*.057*(1-spread)
  }
}

export function fan(parent,mat){
  const mount=group(parent,.085,-.039,0)
  const tail=new Shape()
  // Roll the outer vanes down around the shaft of the tail. Their
  // adjacent edges overlap even when the bird is seen in profile.
  for(let j=-5;j<=5;j++){
    const u=j*.2
    feather(tail,1,[0,-.005*u*u,.024*u],[.167-.013*u*u,-.004-.017*u*u,.051*u],.0143,
      tint(0x237476,0x425a35,abs(u)),ink,1,true,-.67*u)
  }
  tail.add(mount,mat)
  return mount
}
