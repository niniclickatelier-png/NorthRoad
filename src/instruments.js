// Original dial artwork. Printed marks are one atlas. The seven pointers
// sit between the printed layer and the curved glass, in separate pivots.
import * as T from 'three/webgpu'
import {uv,texture,cubeTexture,reflectVector,positionViewDirection,sampler,uniform,wgslFn} from 'three/tsl'
import {clamp,TAU} from './route.js'
import {turned} from './trim.js'
import {contacts,ease} from './intro/timeline.js'
import {compactGraphics} from './picture.js'

const ink='#efe8cc'
const degrees=Math.PI/180
export const layout=[
  [-.213,.039,'fuel'],[-.116,.048,'oil'],[0,.0565,'rpm'],[.117,.0485,'speed'],[.216,.039,'clock']
]
export function instrumentPod(){
  const pod=new T.Group()
  pod.position.set(-.322,.823,-.303)
  pod.rotation.x=-.246
  return pod
}
export function dialSeat(x){
  return {y:-.002-Math.abs(x)*.048,z:.014-Math.abs(x)*.022}
}
const revs=[-125,-110,-74,-35,7,49,90,124]
export function revAngle(rpm){
  const t=7*clamp(rpm/7000)
  const i=Math.min(6,Math.floor(t))
  return revs[i]+(revs[i+1]-revs[i])*(t-i)
}
const first=-134,sweep=263
function print(c,index){
  const [,,kind]=layout[index]
  c.save()
  c.translate(256+index*512,256)
  const circle=(r,fill,stroke,line=2)=>{
    c.beginPath();c.arc(0,0,r,0,TAU)
    if(fill){c.fillStyle=fill;c.fill()}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke()}
  }
  const type=(text,x,y,size=19,tint=ink,font='Arial')=>{
    c.fillStyle=tint;c.font='bold '+size+'px '+font
    c.textAlign='center';c.textBaseline='middle'
    c.fillText(text,x,y)
  }
  const tick=(a,r1,r2,width=2,color=ink)=>{
    c.save();c.rotate(a*degrees)
    c.fillStyle=color;c.fillRect(-width*.5,-r2,width,r2-r1);c.restore()
  }
  const number=(n,a,r,size,color=ink)=>type(n,r*Math.sin(a*degrees),-r*Math.cos(a*degrees),size,color)
  const brush=c.createRadialGradient(-36,122,16,0,0,256)
  brush.addColorStop(0,'#282a2b');brush.addColorStop(.63,'#1f2021');brush.addColorStop(.93,'#181719');brush.addColorStop(1,'#090a0a')
  circle(256,brush,'#303033',7)
  circle(239,null,'#0c0c0b',6)
  circle(236,null,'#343431',2)
  if(kind==='rpm'){
    for(let j=2;j<=35;j++){
      const a=revAngle(j*200)
      const major=j%5===0
      tick(a,major?184:201,233,major?7.1:4.64)
      if(major)number(j/5,a,155,43)
    }
    c.fillStyle='#df2c14'
    c.fillRect(143,-4,48,20)
    number(6,89.2,162,43)
    type('U P M / R P M',0,141,15)
    type('× 1000',0,159,16)
    for(const j of [-1,1])type(j<0?'◀':'▶',61*j,-164,27,'#22372f')
    c.beginPath();c.arc(0,191,14,0,TAU);c.fillStyle='#10141e';c.fill()
  }else if(kind==='speed'){
    for(let j=0;j<=40;j++){
      const a=first+sweep*j/40,major=j%4===0
      tick(a,major?205:j%2===0?213:221,232,major?7:j%2===0?5:2.8)
      if(major&&j)number(j*5,a,174,31)
    }
    for(const v of [50,90,130])tick(first+sweep*v/200,203,231,3.2,'#c8462b')
    type('K M / H',0,142,21)
    c.fillStyle='#040403'
    c.fillRect(-79,-94,158,40);c.fillRect(-64,54,128,40)
    c.fillStyle='#414143'
    c.fillRect(-79,-54,158,2);c.fillRect(-64,94,128,2)
  }else if(kind==='clock'){
    for(let k=0;k<60;k++)tick(k*6,k%5?207:190,229,k%5?3.2:6.9)
    for(let k=3;k<=12;k+=3)number(k,k*30,159,34)
    type('KIENZLE',0,116,12)
  }else{
    const temp=kind==='oil'
    // A stepped opening in the outer stamping exposes the narrow scale,
    // the central hub and a recessed lower warning sector.
    function arc(y0,y1,fill){
      c.beginPath();c.arc(0,0,y0,-2.19,-.952)
      c.lineTo(y1*.579,-y1*.816);c.arc(0,0,y1,-.952,-2.19,true)
      c.closePath();c.fillStyle=fill;c.fill()
    }
    arc(230,139,'#101012');arc(226,145,'#29292b')
    arc(186,183,ink)
    tick(-26,175,200,12,temp?ink:'#e45029')
    tick(26,175,200,12,temp?'#ea4022':ink)
    if(!temp)tick(0,178,198,8)
    type(temp?'T E M P':'F U E L',0,-104,17)
    c.rotate(Math.PI)
    arc(224,141,'#090b0d');arc(217,145,'#1a191a')
    c.restore()
    c.save();c.translate(256+index*512,256)
    for(const j of [-1,1]){
      c.save();c.translate(j*185,0)
      circle(26,'#101013','#363437',3)
      circle(21,j===1&&temp?'#131f19':'#221715','#09090a',3)
      c.restore()
    }
  }
  const by={rpm:213,speed:203,oil:98,fuel:98,clock:87}[kind]
  type('VDO',0,by,kind==='rpm'?13:16)
  if(kind!=='rpm')type('GERMANY',0,by+13,8,'#b5b09d')
  c.restore()
}
// The last column of the atlas holds the ten normal and ten red-on-ivory
// drum faces. Only two small uniforms change as distance accumulates.
function drums(c){
  c.save()
  c.translate(5*512,0)
  c.font='600 28px monospace'
  c.textAlign='center';c.textBaseline='middle'
  for(let k=0;k<20;k++){
    const x=k%5*96+48,y=Math.floor(k/5)*112+56
    const inverted=k>=10
    const paper=c.createLinearGradient(x,y-18,x,y+18)
    paper.addColorStop(0,inverted?'#b5a889':'#171512')
    paper.addColorStop(.41,inverted?'#ede9db':'#322d25')
    paper.addColorStop(1,inverted?'#a6927b':'#151310')
    c.fillStyle='#060806';c.fillRect(x-31,y-38,62,76)
    c.fillStyle=paper;c.fillRect(x-14,y-23,28,46)
    c.fillStyle=inverted?'#a12919':'#ecdec8'
    c.fillText(k%10,x,y+2)
  }
  c.restore()
}
export function counters(metres){
  const t=Math.floor(Math.max(metres,0)/100)
  return [(45312+Math.floor(t/10))%100000,(276+t)%10000]
}
const instrument=wgslFn(`
fn instrument(art:texture_2d<f32>,s:sampler,st:vec2f,odometer:vec2f,direction:vec3f,sky:vec3f,bias:f32,lamps:vec4f)->vec3f{
  let tile=st.x*6.;
  let offset=vec2f(fract(tile)-.5,.5-st.y)*512.;
  let local=offset/256.;
  var coords=st;
  if(floor(tile)==3.&&abs(abs(offset.y)-74.)<17.){
    let trip=offset.y>0.;
    let count=select(5.,4.,trip);
    let px=offset.x+count*15.;
    if(px>=0.&&px<count*30.){
      let idx=floor(px/30.);
      let whole=floor(select(odometer.x,odometer.y,trip)/pow(10.,count-1.-idx)+.0001);
      let digit=whole%10.+select(0.,10.,trip&&idx==3.);
      let origin=vec2f(2608.+96.*(digit%5.),56.+112.*floor(digit/5.));
      let p=origin+vec2f(px-idx*30.-15.,offset.y-select(-74.,74.,trip));
      coords=vec2f(p.x/3072.,1.-p.y/512.);
    }
  }
  // Keep the numerals in the display pixel footprint. The TAA stratum
  // can be twice as wide. Filtering the ink to that footprint first
  // erases the thin ticks before they can be integrated over the jitter.
  let footprint=exp2(min(0.,bias+.153));
  let ink=textureSampleGrad(art,s,coords,dpdx(st)*footprint,dpdy(st)*footprint).rgb;
  let r=length(local);
  let shade=(1.-smoothstep(.884,1.03,r))*(.91+.09*local.y);
  let bend=local+vec2f(.16*direction.x,-.065+.154*direction.y);
  let stripe=bend.y+.56-.213*bend.x*bend.x-.181*bend.x;
  let reflection=exp(-stripe*stripe*77.)*(1.-smoothstep(.24,.86,abs(bend.x)));
  let light=mix(sky,vec3f(dot(sky,vec3f(.25,.64,.11))),.63);
  var glow=light*(.001+.006*reflection)+vec3f(.002,.0021,.003)*reflection;
  // Charging and oil-pressure tell-tales in the temperature instrument.
  if(floor(tile)==1.){
    let dx=length(offset+vec2f(185.,0.));
    let dy=length(offset-vec2f(185.,0.));
    let red=vec3f(.72,.009,.0007);
    let green=vec3f(.001,.361,.016);
    let face=1.-smoothstep(.539,.576,abs(local.x)/max(r,.01));
    let sector=face*smoothstep(.572,.586,r)*(1.-smoothstep(.825,.851,r))*step(0.,local.y);
    glow+=red*(.83-.66*smoothstep(5.,22.,dx))*(1.-smoothstep(18.,21.,dx))*lamps.x;
    glow+=green*(.91-.69*smoothstep(5.,21.,dy))*(1.-smoothstep(18.,21.,dy))*lamps.y;
    glow+=red*sector*lamps.z*(.018+.073*exp(-11.*local.x*local.x));
  }
  if(floor(tile)==2.){
    let rBlue=length(offset-vec2f(0.,191.));
    glow+=vec3f(.037,.29,1.53)*(1.-smoothstep(9.,16.,rBlue))*lamps.w;
  }
  return ink*(.266*shade+.022)+glow;
}`)
// Concentric tooling on the aluminium centre of each hand.
const radial=wgslFn(`
fn brushedCap(st:vec2f,view:vec3f,sky:vec3f)->vec3f{
  let p=st*2.-1.;
  let r=length(p);
  let a=atan2(p.y+.00001,p.x)+view.x*1.3+.5;
  let glow=pow(abs(cos(a)),7.)+.36*pow(abs(sin(a)),3.);
  let edge=smoothstep(.82,.95,r);
  let tool=.93+.047*cos(r*47.)+.019*sin(r*21.);
  let base=vec3f(.88,.878,.84)*(.027+.163*glow)*tool;
  let env=mix(sky,vec3f(dot(sky,vec3f(.25,.64,.11))),.51);
  return base*(1.-edge*.41)+env*(.018+.062*edge);
}`)

export function dialFaces(){
  const canvas=document.createElement('canvas')
  const scale=compactGraphics?.5:1
  canvas.width=3072*scale;canvas.height=512*scale
  const c=canvas.getContext('2d')
  c.scale(scale,scale)
  for(let i=0;i<5;i++)print(c,i)
  drums(c)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  return map
}
export function warningLamps(state){
  const ignition=state.intro?.ignition
  if(!ignition?.power)return [0,0,0]
  const {time:t,compression}=ignition
  const supply=1-.41*compression
  return [ease(contacts.fire+.24,contacts.fire+.11,t)*supply,
    ease(contacts.fire+.75,contacts.fire+.61,t)*supply,ease(14.71,14.55,t)*supply]
}
export function instruments(group,metal,bakelite,cube,sampleBias,light){
  const dials=new T.MeshBasicNodeMaterial()
  const art=texture(dialFaces())
  const distance=uniform(new T.Vector2()),lamps=uniform(new T.Vector4())
  const reflection=cubeTexture(cube,reflectVector,3.4).rgb
  dials.colorNode=instrument(art,sampler(art),uv(),distance,positionViewDirection,reflection,sampleBias,lamps)
  const cap=new T.MeshBasicNodeMaterial()
  cap.colorNode=radial(uv(),positionViewDirection,reflection)
  const rim=new T.MeshStandardNodeMaterial({color:0x151514,metalness:.63,roughness:.244})
  rim.emissiveNode=light.polish(1.7,.039,.186)
  const glass=new T.MeshBasicNodeMaterial({transparent:true,opacity:.044,depthWrite:false})
  glass.colorNode=light.polish(1.32,.278,.729)
  const ivory=new T.MeshBasicMaterial({color:0x998b6c})
  const red=new T.MeshBasicMaterial({color:0xbf2207})
  const tail=new T.MeshBasicMaterial({color:0x25221b})
  const add=(g,m,x,y,z)=>{
    const o=new T.Mesh(g,m)
    o.position.set(x,y,z)
    group.add(o)
    return o
  }
  const pivots=[]
  for(let [i,[x,r,name]] of layout.entries()){
    const {y,z}=dialSeat(x)
    const R=r*1000
    turned(group,bakelite,x,y,z,[[0,-39],[R+5.2,-39],[R+5.4,-9],[R+4.5,-6],[R+3,-5],[R+3,.6],[0,.6]],72)
    turned(group,rim,x,y,z,[[R+3.9,-4],[R+4.2,3],[R+3.4,12.3],[R+2.5,14.5],[R+.8,15.1],
      [R-.73,14.6],[R-1.2,13.9],[R-1.4,10],[R-.6,1],[R,.5]],88)
    const face=new T.CircleGeometry(r,80)
    const attr=face.attributes.uv
    for(let k=0;k<attr.count;k++)attr.setX(k,(i+attr.getX(k))/6)
    add(face,dials,x,y,z+.001)
    const dome=new T.RingGeometry(0,r-.001,72,12)
    const point=dome.attributes.position
    for(let j=0;j<point.count;j++)point.setZ(j,.0024*(1-(point.getX(j)**2+point.getY(j)**2)/(r*r)))
    dome.computeVertexNormals()
    add(dome,glass,x,y,z+.0139)
    const radius=r*(i===4?.086:.146)
    add(new T.CylinderGeometry(radius,radius,.0038,36),metal,x,y,z+.0104).rotation.x=Math.PI/2
    add(new T.CircleGeometry(radius+.00006,36),cap,x,y,z+.01234)
    if(i>=2)for(let j of [-1,1])add(new T.SphereGeometry(.00125,10,6),bakelite,x+j*r*.397,y,z+.0016)
    const count=i===4?3:1
    for(let h=0;h<count;h++){
      const L=r*(i===4?h===0?.52:.799:i<=1?.812:.892)
      const w=r*(h===2?.006:.0154)
      const start=i<=1?r*.564:-r*(h===2?.101:.263)
      const hand=new T.Shape()
      hand.moveTo(0,start)
      hand.lineTo(-w*1.96,start+r*.043)
      hand.lineTo(-w,Math.max(0,start+r*.11))
      hand.lineTo(-w*.61,L)
      hand.lineTo(w*.61,L)
      hand.lineTo(w,Math.max(0,start+r*.11))
      hand.lineTo(w*1.96,start+r*.043)
      const g=new T.ExtrudeGeometry(hand,{bevelEnabled:false,depth:.00069})
      const tip=add(g,i===4&&h<2?ivory:red,x,y,z+.004+h*.0015)
      if(i<=1){
        const stem=new T.Mesh(new T.BoxGeometry(w*1.69,L*.69,.0007),tail)
        stem.position.set(0,L*.35,-.00008)
        tip.add(stem)
      }
      pivots.push(tip)
    }
  }
  for(let o of pivots)o.removeFromParent()
  const hand=(i,degreesClockwise)=>{pivots[i].rotation.z=-degreesClockwise*degrees}
  return {pivots,update(state){
    const {speed=18,rpm=870+speed*128,travel=state.s,time=state.s/18}=state
    distance.value.fromArray(counters(travel))
    lamps.value.set(...warningLamps(state),state.visits?.beam||0)
    const ignition=state.intro?.ignition
    const awake=ignition?ease(contacts.ignition,contacts.ignition+1.32,ignition.time):1
    hand(0,-28+awake*(2+52*(.91-.63*(travel%162000)/162000)))
    hand(1,-28+awake*(7+22*smoothTemp(time)+speed*.214))
    hand(2,revAngle(rpm))
    hand(3,first+clamp(speed*3.6/200)*sweep)
    const clock=4*3600+8*60+time
    hand(4,clock/120)
    hand(5,clock/10)
    hand(6,Math.floor(clock)*6)
  }}
}
function smoothTemp(t){return 1-Math.exp(-Math.max(t,0)/100)}
