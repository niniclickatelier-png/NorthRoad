// The coats, joints and faces are rigid meshes. Build them once on the
// approach, outside the frame loop. Compute bounds here too so the first
// visibility check never has to walk tens of thousands of vertices.
import {Shape,tint} from './shape.js'
import {TAU,noise,hash,smooth} from '../route.js'

const {cos,sin}=Math
const hoof=0x312b27,hide=0xc5b495
const wool=[0xdacaa5,0xede0be,0xbfb099]

function fleece(seed){
  // Deep crimp along the flank. End each tuft in a lighter tip and
  // let the light rake across the ridges of the displaced surface.
  return (p,u,v)=>{
    const [x,y,z]=p
    const a=noise(x*17-y*4,z*15+y*22+seed)
    const b=noise(x*39+z*11,y*38-z*30+seed)
    const k=.013*(a-.46)+.009*(b-.48)+.006*(hash(Math.round(u*2281+v*40393))-.5)
    p[1]+=k*cos(u*TAU)
    p[2]+=k*sin(u*TAU)
    p[4]=(.57+.42*a+.36*b)*(.42+.58*smooth(.29,.63,y))
  }
}

function body(index){
  const coat=wool[index]
  const s=new Shape()
  // From the brisket to the dock, including the hollow behind the withers.
  s.loft('x',[
    [-.505,.596,0,.015,.024],[-.463,.573,0,.153,.121],[-.383,.542,0,.223,.183],
    [-.29,.535,0,.232,.195],[-.133,.507,0,.216,.206],[.027,.507,0,.219,.211],
    [.179,.52,0,.224,.20],[.307,.54,0,.215,.193],[.392,.543,0,.186,.159],
    [.457,.55,0,.133,.116],[.494,.565,0,.054,.071],[.502,.57,0,.002,.002]
  ],coat,78,10,fleece(index))
  // The neck ruff overlaps the shoulder. Sparse wool near the dock
  // catches the low sun and gives way to mud at the heel.
  s.loft('x',[
    [-.56,.69,0,.059,.071],[-.507,.677,0,.141,.121],[-.456,.63,0,.188,.156],
    [-.383,.601,0,.204,.184],[-.31,.59,0,.188,.169],[-.174,.56,0,.088,.115]
  ],coat,56,10,fleece(index+7))
  s.tube([[.437,.677,0,.037],[.466,.648,0,.043],[.49,.593,0,.043],[.502,.54,0,.017],[.501,.533,0,.001]],tint(coat,hide,.49),15,4)
  return s.geometry()
}

function head(index){
  const coat=wool[index],face=index===2?0xb1a494:0xe5dbc4
  const s=new Shape()
  s.loft('x',[
    [-.234,-.047,0,.006,.026],[-.224,-.05,0,.029,.044],[-.194,-.042,0,.046,.051],
    [-.136,-.01,0,.069,.065],[-.086,.007,0,.088,.084],[-.033,.019,0,.102,.094],
    [.021,.03,0,.094,.084],[.071,.015,0,.061,.064],[.099,.004,0,.001,.002]
  ],face,34,4,(p,u,v)=>{
    const mask=smooth(-.21,-.08,p[0])*smooth(.054,-.014,p[1])
    const temple=Math.exp(-(((p[0]+.099)/.048)**2+((p[1]-.041)/.022)**2))
    p[4]=(.94+.17*noise(v*39,u*57))*(1-.28*mask-.31*temple)
  })
  s.loft('x',[
    [-.22,-.074,0,.006,.021],[-.194,-.081,0,.017,.035],[-.158,-.07,0,.022,.043],
    [-.122,-.051,0,.022,.049],[-.074,-.037,0,.022,.051]
  ],tint(face,hide,.22))
  s.oval([-.224,-.043,0],[.014,.016,.034],0x655854,[0,0,-.34])
  s.tube([[-.234,-.071,0,.001],[-.236,-.058,0,.002],[-.236,-.05,0,.002]],0x3b2c2a)
  // A woolly poll, lid folds, amber horizontal pupils and split lip.
  const poll=new Shape().oval([.014,.088,0],[.083,.049,.079],coat,[0,0,-.14],24,13)
  const ears=[],eyes=[]
  for(const side of [-1,1]){
    const z=d=>side*d
    s.oval([-.233,-.044,z(.022)],[.006,.006,.012],0x221d1a,[.52*side,.24*side,0])
    s.tube([[-.227,-.069,0,.002],[-.216,-.072,z(.026),.0021],[-.189,-.072,z(.043),.001],[-.176,-.07,z(.047),.0006]],0x594341)
    s.oval([-.102,.034,z(.068)],[.039,.026,.013],tint(face,0x554236,.64),[0,-side*.47,0])
    const iris=new Shape()
    iris.oval([0,0,0],[.021,.011,.006],0x352922)
    iris.oval([-.003,0,z(.004)],[.012,.008,.005],0x8f6c45)
    iris.oval([-.003,0,z(.008)],[.011,.0035,.002],0x140e09)
    iris.oval([-.01,.004,z(.009)],[.002,.0016,.0013],0xfff8e3,null,6,4)
    eyes.push(iris.geometry())
    s.tube([[-.14,.037,z(.059),.003],[-.114,.052,z(.071),.008],[-.09,.054,z(.077),.009],[-.059,.039,z(.086),.003]],face)
    const blade=new Shape()
    blade.loft('z',[
      [0,0,0,.026,.023],[z(.034),.005,.009,.024,.035],[z(.078),.021,.022,.017,.034],
      [z(.113),.023,.033,.009,.017],[z(.13),.022,.037,.001,.001]
    ],face,22,6,(p,u,v)=>{
      const cup=smooth(.1,.32,v)*smooth(.95,.79,v)*smooth(-.35,-.8,cos(u*TAU))
      p[0]+=.016*cup
      p[3]=tint(face,0x996756,cup)
    })
    ears.push(blade.geometry())
  }
  return {face:s.geometry(),poll:poll.geometry(),ears,eyes}
}

function legShapes(front){
  const upper=new Shape()
  upper.loft('y',[
    [-.252,0,0,.017,.015],[-.227,0,0,.034,.032],[-.16,0,.007,.041,.047],
    [-.096,0,0,.066,.085],[.016,0,front?0:-.024,.094,front?.098:.121],
    [.108,0,0,.061,.08],[.14,0,0,.004,.004]
  ],hide,18,3,(p,u,v)=>{
    p[3]=tint(hide,0xd3c7ae,smooth(.22,.7,v))
    p[4]=.47+.39*v+.23*noise(u*22,v*27)
  })
  const lower=new Shape().loft('y',[
    [-.236,0,0,.017,.021],[-.211,0,0,.025,.023],[-.143,0,0,.016,.017],[-.068,0,0,.019,.021],
    [-.018,0,0,.03,.025],[.019,0,0,.028,.029],[.032,0,0,.013,.018]
  ],hide,12,3,(p,u,v)=>p[4]=.45+v*.31)
  const foot=new Shape()
  foot.oval([0,.061,0],[.025,.041,.022],0x9e8567,[0,0,-.31])
  for(const side of [-1,1]){
    foot.loft('y',[
      [.001,side*.012,-.016,.011,.034],[.017,side*.012,-.017,.012,.033],
      [.039,side*.009,-.007,.012,.019],[.05,side*.009,-.001,.01,.017]
    ],hoof,10,2)
  }
  return [upper,lower,foot].map(s=>s.geometry())
}
// Hand ownership of each typed array to the renderer. All three ewes
// share the same pair of foreleg and hind-leg moulds.
export function flockParts(){
  const transfer=[]
  function pack(geometry){
    geometry.computeBoundingSphere()
    const {position,color,normal}=geometry.attributes
    const {center,radius}=geometry.boundingSphere
    const arrays=[position.array,color.array,normal.array,geometry.index.array]
    for(const array of arrays)transfer.push(array.buffer)
    return {arrays,center:center.toArray(),radius}
  }
  const legs=[legShapes(false).map(pack),legShapes(true).map(pack)]
  const sheep=wool.map((_,i)=>{
    const {face,poll,eyes,ears}=head(i)
    return {body:pack(body(i)),face:pack(face),poll:pack(poll),eyes:eyes.map(pack),ears:ears.map(pack)}
  })
  return {parts:{legs,sheep},transfer}
}
