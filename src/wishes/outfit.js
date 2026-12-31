import {CatmullRomCurve3,Vector3} from 'three/webgpu'
import {Sculpt} from './sculpt.js'
import {TAU,smooth} from '../route.js'

const {sin,cos,abs,pow,sign}=Math
const linen=0xeedac2,rose=0xbf2957,denim=0x425774,cuff=0x5095a4
const honey=0xed9b28,skin=0xf0b6a1,navy=0x233040

function cushion(shape){
  // Follow the slope of the pleated seat, then roll the two sides of
  // the booster up round the legs. Contrasting cord along the top seam.
  const corner=u=>sign(u)*pow(abs(u),.42)
  function edge(t,k,h){
    const x=.166*corner(sin(t))*k,z=.04+.167*corner(cos(t))*k
    return [x,.52+h-.099*z+.009*smooth(.134,.177,z)+.023*smooth(.12,.17,abs(x)),z]
  }
  shape.patch(52,12,true,(u,v)=>{
    const a=TAU*u,b=TAU*v
    const height=.029+.031*sin(b)
    return [...edge(a,.88+.12*cos(b),height),navy,1-.33*cos(a)]
  })
  shape.oval([0,.549,.049],[.158,.032,.17],navy,[.09,0,0])
  shape.tube(Array.from({length:53},(_,j)=>[...edge(j*TAU/52,.961,.052),.0022]),cuff,7)
  // Back pad follows the 13.6 degree rake of the pleated seat. Roll
  // the upper edge just below the collar, where the webbing emerges.
  shape.patch(48,19,true,(u,v)=>{
    const y=.54+.353*v,k=1-.81*smooth(.931,1,v)**2
    const x=.121*k*corner(sin(u*TAU))
    const z=.243+.241*(y-.734)+.031*k*corner(cos(u*TAU))
    return [x,y,z,navy,.77+.17*abs(sin(u*TAU))]
  })
  for(const side of [-1,1]){
    shape.tube([[side*.117,.56,.197,.002],[side*.117,.805,.245,.0021],
      [side*.116,.868,.26,.0021],[side*.104,.882,.263,.002],[side*.017,.892,.271,.001]],cuff,6,5)
  }
}

function trousers(s){
  for(const side of [-1,1]){
    const x=side*.066
    s.loft('z',[
      [-.229,x,.594,.006,.007],[-.222,x,.608,.031,.032],
      [-.194,x,.619,.048,.056],[-.144,x,.623,.052,.055],
      [-.09,x,.63,.054,.054],[.01,.061*side,.63,.062,.06],
      [.096,.053*side,.634,.067,.061],[.166,.051*side,.636,.058,.057]
    ],denim,22,3,(p,u,v)=>{p[4]=.88+.069*sin(v*66+sin(TAU*u))})
    s.tube([[x+side*.047,.61,-.194,.001],[x+side*.053,.626,-.134,.0013],
      [x+side*.055,.634,-.06,.0011],[x+side*.061,.648,.1,.001]],cuff,5,6)
    s.loft('y',[
      [.369,-.229,x,.023,.025],[.447,-.224,x,.027,.028],
      [.453,-.223,x,.039,.039],[.478,-.22,x,.038,.039],
      [.485,-.219,x,.035,.034],[.565,-.197,x,.042,.046],
      [.622,-.18,x,.04,.043]
    ],denim,20,3,(p,u,v)=>{
      if(v<.22)p[3]=linen
      else if(v<.577)p[3]=cuff
      p[4]=.94+.09*sin(v*51+sin(5*u*TAU))
    })
    // Rubber foxing, two straps and canvas uppers.
    s.loft('y',[
      [.328,-.261,x,.054,.029],[.332,-.262,x,.077,.036],
      [.346,-.262,x,.077,.036],[.35,-.262,x,.075,.035],
      [.373,-.257,x,.068,.034],[.396,-.228,x,.036,.031],
      [.404,-.226,x,.026,.026]
    ],rose,21,3,p=>{if(p[1]<.349)p[3]=linen})
    for(let i=0;i<2;i++)s.tube([[x-.029,.365+i*.01,-.267+i*.015,.0042],
      [x,.384+i*.01,-.271+i*.015,.005],[x+.029,.365+i*.01,-.267+i*.015,.0042]],linen,6,5)
  }
}

function jumper(s){
  s.loft('y',[
    [.593,.094,0,.053,.081],[.62,.1,0,.092,.107],[.66,.11,0,.093,.119],
    [.702,.126,0,.093,.104],[.756,.139,0,.084,.097],[.771,.147,0,.069,.081],
    [.781,.151,0,.04,.049]
  ],denim,44,4,(p,u,t)=>{
    const crease=sin(61*t+sin(19*u))+sin(94*t+sin(28*u))
    p[2]+=.0018*cos(TAU*u)*crease
    p[4]=.92+.06*crease
  })
  // Padded shoulder straps wrap over the sweater to a single buckle.
  for(const side of [-1,1]){
    const path=new CatmullRomCurve3([
      [.072,.861,.257],[.071,.881,.219],[.068,.896,.185],[.066,.896,.144],
      [.062,.875,.109],[.056,.828,.08],[.046,.771,.057],[.018,.703,.03]
    ].map(p=>new Vector3(...p)))
    const points=path.getPoints(28)
    const normals=points.map((_,j)=>{
      const {y,z}=path.getTangent(j/28)
      return new Vector3(0,-z,y)
    })
    function seam(j,k,h){
      const p=points[j].clone().addScaledVector(normals[j],h-.005*k)
      return [side*(p.x+.016*k),p.y,p.z]
    }
    s.patch(16,28,true,(u,v)=>{
      const a=u*TAU,k=cos(a)
      return [...seam(Math.round(v*28),k,.005*sin(a)),navy,.91+.07*cos(k*26)]
    },side<0)
    for(const k of [-.82,.82])s.tube(points.map((_,j)=>[...seam(j,k,.003),.0007]),0x958372,5,1)
    s.oval([side*.017,.706,.034],[.026,.021,.012],navy)
  }
  s.oval([0,.703,.025],[.023,.021,.009],0x384452)
  s.oval([0,.704,.016],[.016,.012,.003],0xb43931)
}

// Child-sized hands. A cupped palm, four different length fingers curled
// round the fleece and a thumb opposed to them.
function hand(side){
  const s=new Sculpt()
  s.oval([0,0,0],[.028,.018,.034],skin)
  for(let j=0;j<4;j++){
    const x=-side*(j-1.5)*.0117,l=[.027,.034,.037,.032][j]
    s.tube([[x,0,-.013,.0075],[x,-.003,-.032,.0067],[x,-.004,-.024-l*.69,.0058],
      [x,-.009,-.022-l,.0054],[x,-.016,-.02-l,.0042],[x,-.018,-.019-l,.0004]],skin,8)
  }
  s.tube([[-side*.018,-.002,.008,.012],[-side*.029,-.011,-.003,.01],
    [-side*.032,-.017,-.016,.0086],[-side*.029,-.02,-.024,.0059],[-side*.027,-.021,-.026,.0014]],skin,9)
  return s.pack()
}

function sleeves(){
  const arm=new Sculpt(),forearm=new Sculpt()
  function folds(p,u,v){
    const f=1+.036*sin(43*v+2*cos(TAU*u))+.022*cos(7*u*TAU+13*v)
    p[0]*=f;p[2]*=f
    p[4]=1+.056*sin(47*v+cos(2*TAU*u))
  }
  arm.loft('y',[
    [-.046,0,0,.005,.005],[-.026,0,0,.042,.039],[.01,0,0,.05,.047],
    [.083,0,0,.042,.041],[.144,0,0,.041,.041],[.18,0,0,.043,.041],[.205,0,0,.008,.008]
  ],linen,22,4,folds)
  forearm.loft('y',[
    [-.037,0,0,.008,.008],[-.022,0,0,.036,.035],[.021,0,0,.042,.042],
    [.09,0,0,.037,.038],[.126,0,0,.035,.036],[.133,0,0,.028,.029],
    [.159,0,0,.027,.028],[.162,0,0,.021,.02]
  ],linen,22,4,(p,u,v)=>{
    folds(p,u,v)
    if(p[1]>.128)p[3]=p[1]>.14&&p[1]<.149?honey:rose
  })
  return {upper:arm.pack(),lower:forearm.pack(),leftHand:hand(-1),rightHand:hand(1)}
}

export function passenger(){
  const outfit=new Sculpt()
  cushion(outfit)
  trousers(outfit)
  jumper(outfit)
  return {outfit:outfit.pack(),...sleeves()}
}
