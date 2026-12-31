import {Batch,surface as M} from './mesh.js'
import {carPoint} from './bend.js'
import {claret,honey,ties} from '../luggage.js'
import spec from '../coachwork.json' with {type:'json'}
import {panels} from './touring.js'

const paint=0xfff2cf,chrome=0xcadee9,glass=0x182840,black=0x151628
const {sin,cos,PI}=Math
function coachwork(b,early){
  // Tail to nose: lengthwise station, half width, deck height, shoulder,
  // and the lower cut for each wheel arch. A single sealed low belt.
  const sections=[
    [2.012,.666,.59,.554,.316],[1.83,.745,.775,.719,.281],
    [1.49,.796,.937,.821,.213],[1.41,.802,.946,.849,.553],
    [1.28,.805,.969,.867,.67],[.972,.798,.984,.864,.67],
    [.81,.782,.958,.84,.526],[.745,.767,.942,.82,.178],
    [-.747,.761,.938,.857,.178],[-.85,.789,.854,.842,.533],
    [-.985,.792,.792,.837,.663],[-1.281,.79,.756,.821,.663],
    [-1.46,.78,.715,.787,.503],[-1.546,.767,.705,.771,.212],
    [-1.82,.735,.635,.735,.244],[-1.99,.632,.54,.57,.261]]
  for(const s of [-1,1]){
    const rings=sections.map(([z,x,y,h,l])=>[
      [0,y,z],[s*x*.827,y-(y-h)*.18,z],[s*x,h,z],[s*x,l,z]])
    for(let i=1;i<rings.length;i++){
      const p=rings[i-1],q=rings[i]
      // The door farthest from the camera is never visible.
      if(s>0||i<4)b.quad(paint,M.paint,p[2],q[2],q[3],p[3])
      if(i<8||s>0){
        if(early){
          if(i<8)b.quad(paint,M.paint,p[1],q[1],q[2],p[2])
        }else b.quad(paint,M.paint,p[1],q[1],q[2],p[2])
      }
      if(!early)b.quad(paint,M.paint,p[0],q[0],q[1],p[1])
    }
    const back=rings[0]
    b.quad(0xd5cfc1,M.paint,[0,.231,2.012],back[3],back[2],back[0])
    if(!early){
      b.box(chrome,M.chrome,s*.766,.212,-.01,.018,.038,1.41)
      b.box(chrome,M.chrome,s*.773,.727,.394,.028,.041,.177)
      b.box(black,M.rock,s*.765,.526,.659,.004,.65,.008)
    }
    const sill=[.702*s,.928,.602],upper=[.542*s,1.288,.666]
    b.quad(chrome,M.chrome,sill,[.711*s,.912,.826],[.571*s,1.267,.811],upper)
    b.quad(glass,M.glass,[.7*s,.932,-.598],sill,upper,[.543*s,1.269,-.027])
    b.quad(black,M.rock,[.677*s,.93,-.644],[.7*s,.932,-.598],[.543*s,1.269,-.027],[.531*s,1.28,-.063])
    b.tri(glass,M.glass,[.711*s,.912,.826],[.656*s,.937,1.49],[.571*s,1.267,.811])
    b.quad(chrome,M.chrome,[.711*s,.91,.826],[.726*s,.94,.792],[.655*s,.953,1.488],[.649*s,.927,1.499])
  }
  if(early){
    const top=i=>{
      const [z,x,y,h]=sections[i]
      return [x*.827,y-(y-h)*.18,z]
    }
    const flip=([x,y,z])=>[-x,y,z]
    let i=0
    for(const j of [1,2,4,6,8,12,15]){
      const a=top(i),c=top(j)
      b.quad(paint,M.paint,flip(a),a,c,flip(c))
      i=j
    }
  }
  b.quad(glass,M.glass,[-.656,.95,1.497],[.656,.95,1.497],[.571,1.267,.811],[-.571,1.267,.811])
  b.quad(chrome,M.chrome,[-.571,1.267,.811],[.571,1.267,.811],[.542,1.288,.666],[-.542,1.288,.666])
  b.quad(black,M.rock,[-.542,1.288,.666],[.542,1.288,.666],[.541,1.28,-.063],[-.541,1.28,-.063])
  b.quad(0x313248,M.rock,[-.417,.796,1.833],[.417,.796,1.833],[.424,.939,1.522],[-.424,.939,1.522])
  b.box(0x7a8490,M.chrome,0,.365,2.045,1.425,.11,.098)
  b.box(0xe2e4e3,M.chrome,0,.408,2.062,1.42,.032,.102)
  for(const s of [-1,1]){
    b.box(chrome,M.chrome,s*.397,.45,2.088,.062,.241,.076)
    b.box(0xe8271c,M.tail,s*.521,.531,2.02,.212,.094,.039)
    b.box(0xff8424,M.tail,s*.657,.531,2.012,.111,.095,.046)
    if(!early){
      b.box(0x282738,M.rock,s*.525,.471,2.013,.279,.023,.025)
      b.box(0x99182a,M.tail,s*.521,.302,2.037,.133,.045,.052)
    }
  }
}

function wheel(b,s,z,n){
  const simple=n===8
  const x=s*(z<0?spec.frontTrack:spec.rearTrack)*.5
  const point=(side,r,i)=>[x+s*side,spec.hub+r*cos(i*2*PI/n),z+r*sin(i*2*PI/n)]
  for(let j=0;j<n;j++){
    const a=point(.093,.325,j),c=point(.093,.325,j+1)
    if(!simple||z>0)b.tri(black,M.tyre,[x+s*.093,.32,z],a,c)
    if(!simple||j>=n/4&&j<n*5/8){
      b.quad(black,M.tyre,a,c,point(-.093,.325,j+1),point(-.093,.325,j))
    }
    if((!simple||s>0&&z>0)&&s>0){
      const r=(side,k)=>point(.097,k,side)
      b.tri(simple?0xcacecc:0x8b908c,M.chrome,[x+.097,.32,z],r(j,.202),r(j+1,.202))
      if(!simple){
        b.tri(black,M.tyre,[x+.098,.32,z],point(.098,.181,j),point(.098,.181,j+1))
        b.tri(chrome,M.chrome,[x+.099,.32,z],point(.099,.071,j),point(.099,.071,j+1))
      }
    }
  }
}
function luggage(b,simple){
  b.box(chrome,M.chrome,0,1.35,.31,.989,.047,.714)
  for(const s of [-1,1]){
    b.box(0x5e6371,M.chrome,.452*s,1.299,.648,.036,.119,.037)
  }
  for(const load of [claret,honey]){
    const {x,y,z,width:w,height:h,depth:d}=load
    const col=load===honey?0xc6642e:0x802f22
    b.box(col,M.hide,x,y+h/2,z,w,h,d)
    if(!simple){
      b.box(0x612512,M.hide,x,y+h*.74,z,w+.006,.009,d+.012)
      b.box(0x41201b,M.hide,x,y+.02,z,w+.006,.006,d+.01)
      b.box(0x422312,M.hide,x,y+.075,z+d*.5,.171,.026,.025)
      for(const v of [-1,1]){
        b.box(0xdca662,M.chrome,x+v*.072,y+.071,z+d*.5+.007,.035,.04,.009)
        b.box(0xb27a37,M.chrome,x+v*(w*.5-.029),y+h-.028,z+d*.5,.053,.041,.014)
      }
    }
    if(!simple||load===honey){
      for(const u of ties){
        const f=z+d/2+.008
        b.quad(0x442422,M.hide,[u-.016,y,f],[u+.016,y,f],[u+.016,y+h,f],[u-.016,y+h,f])
        if(!simple)b.box(0xc28744,M.chrome,u,y+.078,f,.048,.027,.008)
      }
    }
  }
}
// The filtered machines get the curved cases, rolled edges and plated
// feet. Their position on the hoop comes from the full-size Targa.
function rack(b,hd){
  for(const {x,y,z} of spec.rackFeet){
    b.box(0xc4b08f,M.chrome,0,1.34,z,x*2+.017,.022,.025,true)
    for(const s of [-1,1])b.box(chrome,M.chrome,s*x,(1.345+y)/2,z,.023,1.345-y,.036,true)
  }
  for(let j=-3;j<=3;j++){
    b.box(0xad6f3c,M.wood,j*.122,1.35,.31,.061,.023,.762,true)
  }
  for(const s of [-1,1])b.box(chrome,M.chrome,s*.479,1.371,.31,.019,.027,.766,true)
  for(const load of [claret,honey]){
    const {x,y,z,width:w,height:h,depth:d,yaw}=load
    const upper=load===honey,col=upper?0xc16a35:0x762e1f
    const c=cos(yaw),s=sin(yaw)
    const place=(u,v,a)=>[x+u*c-s*a,y+v,z+u*s+c*a]
    function ring(v,inset){
      const list=[]
      const count=hd?4:2
      for(let j=0;j<4;j++){
        const e=(j===0||j===3?1:-1)*(w*.5-.035)
        const f=(j<2?1:-1)*(d*.5-.035)
        for(let k=0;k<=count;k++){
          const a=PI*.5*(j+k/count)
          list.push(place(e+(.035-inset)*cos(a),v,f+(.035-inset)*sin(a)))
        }
      }
      return list
    }
    let previous
    for(const [v,r,colour] of [[0,.016,col],[.012,0,col],[h*.679,0,col],[h*.713,-.005,0x46261d],
      [h*.75,.0006,0xe78d46],[h-.016,.002,col],[h,.017,col]]){
      const next=ring(v,r)
      if(previous)for(let i=0;i<next.length;i++){
        const j=(i+1)%next.length
        b.quad(colour,M.hide,previous[i],previous[j],next[j],next[i])
      }
      previous=next
    }
    for(let i=0;i<previous.length;i++)b.tri(col,M.hide,previous[i],previous[(i+1)%previous.length],place(0,h,0))
    const hardware=(x,y,label,kind,w,h,dz,offset=0)=>b.box(label,kind,
      ...place(x,y,d*.5+offset),w,h,dz,true)
    hardware(0,.072,0x3c1c13,M.hide,.161,.023,.027,.026)
    for(const dir of [-1,1]){
      hardware(dir*.074,.069,0xb99256,M.wood,.018,.027,.041,.011)
      hardware(dir*(w*.5-.045),h-.024,0xc69a5d,M.wood,.041,.047,.008)
      hardware(dir*(w*.5-.045),.023,0x8a6037,M.wood,.041,.036,.008)
    }
  }
  for(const x of ties){
    const path=[[1.348,.707],[1.51,.607],[1.687,.577],[1.698,.543],[1.698,.063],[1.681,.041],[1.54,-.051],[1.36,-.086]]
    for(let i=1;i<path.length;i++){
      const a=path[i-1],c=path[i]
      b.quad(0x502a1b,M.hide,[x-.018,...a],[x+.018,...a],[x+.018,...c],[x-.018,...c])
    }
    for(const y of [1.413,1.452])b.box(0xeac392,M.wood,x,y,.66-(y-1.431)*.65,.052,.007,.014,true)
    for(const s of [-1,1])b.box(0xcca368,M.wood,x+s*.023,1.431,.66,.006,.044,.014,true)
  }
}

const surfaces={
  ivory:[paint,M.paint],black:[black,M.rock],shut:[0x38333b,M.rock],rubber:[0x1b1722,M.tyre],
  chrome:[chrome,M.chrome],rim:[chrome,M.chrome],grille:[0x1f1f27,M.blades],
  steel:[0x969ea3,M.chrome],windows:[0x1d3047,M.glass],top:[black,M.hide],mirror:[chrome,M.chrome],
  amber:[0xfa6213,M.tail],ruby:[0xe51a0f,M.tail],prism:[0x771922,M.tail],reflector:[chrome,M.chrome],
  disc:[chrome,M.chrome],headlamp:[chrome,M.chrome]
}
function* unpack(b,packed){
  let count=0
  for(const {name,vertices,normals,indices} of panels(packed)){
    const [col,kind]=surfaces[name]
    for(const i of indices){
      if(++count%6144===0)yield
      const p=i*3,x=vertices[p],y=vertices[p+1],z=vertices[p+2]
      b.vertex(carPoint(x,y+(kind===M.blades?.005:0),z),
        [normals[p],normals[p+1],normals[p+2]],col,kind,[x,kind===M.blades?z:y])
    }
  }
}
export function* targa(epoch,packed){
  const b=new Batch(p=>carPoint(...p))
  const smooth=epoch>=5&&packed
  if(smooth)yield* unpack(b,packed)
  else coachwork(b,epoch===3)
  for(const side of [-1,1]){
    if(epoch!==3||side>0)wheel(b,side,-spec.wheelbase*.5,epoch===3?8:smooth?28:12)
    wheel(b,side,spec.wheelbase*.5,epoch===3?8:smooth?28:12)
  }
  if(epoch>=5)rack(b,epoch===6)
  else luggage(b,epoch===3)
  const z=smooth?2.034:2.109
  b.quad(black,M.plate,[-.18,.389,z],[.18,.389,z],[.18,.516,z],[-.18,.516,z])
  return b
}
