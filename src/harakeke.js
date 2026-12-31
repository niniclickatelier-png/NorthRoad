// New Zealand flax. Pairs emerge from a compressed fan. Younger leaves
// stay upright, older blades arch over with a twist and dry at the tip.
import * as T from 'three/webgpu'
import {attribute,normalWorld,cameraPosition,positionWorld,uv,varying,wgslFn} from 'three/tsl'
import {air} from './light.js'
import {rng} from './math.js'

export function flaxMesh(flowers=true){
  const pos=[],st=[],leaves=[],index=[],far=[]
  const rand=rng(356845)
  const {sin,cos,pow}=Math
  function vertex(x,y,z,u,v,age,a){
    pos.push(x,y,z);st.push(u,v);leaves.push(age,a)
    return pos.length/3-1
  }
  for(let fan=0;fan<3;fan++){
    const angle=fan*2.13+.331*rand(),xo=.119*sin(angle),zo=.119*cos(angle)
    for(let i=0;i<16;i++){
      const dir=angle+(i%2)*Math.PI+(rand()-.5)*(.48+.017*i)
      const x=cos(dir),z=sin(dir)
      const age=(i+.652*rand())/16
      const width=.021+.021*rand()
      const len=(.762+.427*rand())*(.987-.242*age)
      const arch=.129+.894*age
      const bend=1.023+1.831*age*age
      const turn=rand()*1.77-.88
      const base=vertex(xo,.013,zo,.5,0,age,.17)
      for(let j=1;j<=7;j++){
        const t=j/7
        const along=len*(.948*t+.062*t*t)*arch
        const y=len*(t-.353*age*t*t-.272*pow(t,5)*age*bend)
        const w=width*(1.-pow(t,2.14))*(.864+.466*age)
        for(let k=-1;k<=1;k++){
          const rib=w*(1.-Math.abs(k))*(.416+.342*(1.-t))
          const u=k*w*cos(turn*t),v=k*w*sin(turn*t)
          const p=vertex(xo+x*(along+rib)-u*z,y+v,zo+z*(along+rib)+u*x,.5+.5*k,t,age,i/16)
          if(k> -1){
            if(j===1)index.push(base,p,p-1)
            else index.push(p,p-1,p-3,p-1,p-4,p-3)
          }
          if(k===1&&!(i%3===1&&i>2)){
            if(j===2)far.push(base,p,p-2)
            else if(j===5)far.push(p,p-2,p-9,p-2,p-11,p-9)
            else if(j===7)far.push(p,p-8,p-6)
          }
        }
      }
    }
  }
  // A tall flower stalk, with small paired seed heads on ascending twigs.
  function stem(a,b,r0,r1){
    if(!flowers)return
    const first=index.length
    for(let j=0;j<=1;j++)for(let i=0;i<=3;i++){
      const d=i*2.094395,r=j?r1:r0,[x,y,z]=j?b:a
      const k=vertex(x+r*sin(d),y,z+r*cos(d),i/3,j,1.23,0)
      if(j&&i)index.push(k,k-4,k-1,k-1,k-4,k-5)
    }
    // The flowering silhouette clears the leaves. Never lop it off when
    // the rest of the fan switches to its inexpensive distant geometry.
    far.push(...index.slice(first))
  }
  stem([0,0,0],[-.214,1.54,.131],.0163,.0072)
  for(let i=0;i<7;i++){
    const y=1.+.0723*i,u=.176*(1.-.116*i),x=Math.sin(i*2.39),z=Math.cos(i*2.39)
    const a=[-.139*y,y,.085*y],b=[a[0]+u*x,y+.137,a[2]+u*z]
    stem(a,b,.0077,.0053)
    for(let j=0;j<5;j++){
      const d=.216*j-.21
      const root=[b[0]-d*u*x,b[1]-d*.137,b[2]-d*u*z]
      stem(root,[root[0]+.026*x,root[1]+.043+.048*rand(),root[2]+.038*z],.016,.007)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(st,2))
  geometry.setAttribute('maturity',new T.Float32BufferAttribute(leaves,2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  const proxy=new T.BufferGeometry()
  proxy.attributes={...geometry.attributes}
  proxy.setIndex(far)
  return {geometry,proxy}
}
const tone=wgslFn(`
fn flax(growth:vec2f,st:vec2f,p:vec3f,eye:vec3f,n:vec3f,sun:vec3f,light:vec3f,sky:vec3f,vis:f32,gold:f32)->vec3f{
  let age=growth.x;
  let edge=abs(st.x-.5)*2.;
  let dry=smoothstep(.864,1.21,age+.27*st.y+.074*edge+.094*sin(43.1*growth.y));
  let resin=smoothstep(.796,1.,edge);
  let striae=.71+.24*pow(max(0.,1.-edge),6.)+.063*sin(53.*st.x);
  let green=mix(vec3f(.041,.072,.021),vec3f(.227,.218,.057),.32*growth.y+.87*resin);
  let pigment=mix(mix(green,vec3f(.362,.231,.089),dry),vec3f(.081,.038,.019),step(1.11,age));
  let cover=.124+.876*smoothstep(.023,.917,st.y+.103*growth.y);
  let through=abs(dot(sun,n));
  let rim=pow(max(0.,dot(sun,normalize(p-eye))),5.);
  let glow=light*vis*(.175+.733*through+.344*rim);
  let finish=pow(saturate(abs(dot(n,normalize(sun+normalize(eye-p))))),31.);
  let wax=(.029+.097*resin)*(1.-dry)*finish*vis*light*(1.-.86*smoothstep(6.,23.,length(p-eye)));
  let surface=pigment*striae*(sky*.338+glow);
  return aerial((surface+wax)*cover,p,eye,sun,gold);
}`,[air])
export function harakeke(l){
  const material=new T.MeshBasicNodeMaterial({fog:false,side:T.DoubleSide})
  const n=normalWorld
  const maturity=varying(attribute('maturity','vec2'))
  material.colorNode=tone(maturity,uv(),positionWorld,cameraPosition,n,l.dir,l.sunColor,l.local(n),l.foliage(positionWorld,n),l.gold)
  // Only the flower stem and seed heads need thin-object integration.
  material.receiverNode=maturity.x.greaterThan(1.11).select(-.5,1.)
  const bed=flowers=>({...flaxMesh(flowers),material,shadow:true,range:'detail'})
  return {flax:bed(false),flowering:bed(true)}
}
