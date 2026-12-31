import {phaseRate} from './route.js'
import * as T from 'three/webgpu'
import {wgslFn,uv,texture,positionWorld,positionLocal,cameraPosition,varying,attribute,vec2,vec3,vec4,referenceAttribute} from 'three/tsl'
import {air} from './light.js'
import {rng,TAU} from './route.js'

// The culling kernel and the fragment shader must agree on the last
// possible leaf. Vary the start per branch so no ring follows the car.
export const crownFade={start:86,end:154}

const shader=wgslFn(`
fn copse(tex:vec4f,detail:vec3f,p:vec3f,eye:vec3f,dir:vec3f,sun:vec3f,sky:vec3f,vis:f32,gold:f32)->vec4f{
  let d=length(p-eye);
  let shoot=detail.x;
  let rim=pow(saturate(dot(normalize(p-eye),dir)),4.);
  let hue=smoothstep(-.48,.59,.31*sin(${phaseRate(.54)}*p.z+.13*p.x)+.317*cos(.21*p.x-${phaseRate(.069)}*p.z)+.39*detail.y);
  let twig=smoothstep(.163,.27,tex.r);
  let moss=mix(vec3f(.009,.014,.006),vec3f(.073,.083,.021),hue);
  let leaf=mix(moss,vec3f(.121,.151,.068),.397*tex.b);
  let grain=clamp(.067+tex.g*tex.g*2.38,.081,1.25);
  let tip=mix(leaf*grain,vec3f(.62,.57,.31),.38*smoothstep(.682,.93,tex.b));
  let material=mix(tip,vec3f(.109,.075,.041)*tex.r,twig);
  let height=smoothstep(.0,.89,detail.z);
  let open=(.27+.73*height)*(.49+.61*shoot);
  let scatter=sky*(.278+.10*height)*(.61+.57*shoot);
  let key=sun*vis*(.36+.14*shoot+.15*height+rim*.59);
  let glint=smoothstep(.61,1.,tex.g*tex.b*1.66)*shoot*shoot*vis*(.67-.46*smoothstep(8.,46.,d));
  let c=material*open*(scatter+key)+glint*sun*vec3f(.094,.079,.051);
  let alpha=tex.a*(1.-smoothstep(${crownFade.start}.+18.*detail.y,${crownFade.end}.,d));
  return vec4f(aerial(c,p,eye,dir,gold),alpha);
}`,[air])

// Build each crown from woody fans radiating upwards and outwards. The
// rolled cards overlap at the root and have their own tips and curvature.
export function thicketMesh(){
  const pos=[],uvs=[],id=[],state=[],remote=[]
  const rand=rng(344138)
  function shoot(base,ang,species,h,lean,w,bank,hue,age){
    const x=Math.cos(ang),z=Math.sin(ang)
    const n=3,offset=pos.length/3
    for(let j=0;j<=n;j++)for(let k=0;k<3;k++){
      const t=j/n,edge=k-1,along=lean*t*(1.48-.48*t)
      const bulge=along+w*(-.267*edge*edge*t+.133*edge*bank)
      const side=(.59+.18*t)*w*edge
      const y=base[1]+h*t+w*(edge*.153*bank-.174*edge*edge)
      const m=pos.length/3
      pos.push(base[0]+x*bulge-z*side,y,base[2]+z*bulge+x*side)
      uvs.push(species%2*.5+.25+edge*.2465,1.-Math.floor(species*.5)*.5-.003-.494*t)
      state.push(.19+.56*t+hue,age,y)
      if(j&&k)id.push(m,m-3,m-1,m-1,m-3,m-4)
      if(j===n&&k)remote.push(m,m-3*n,m-1,m-1,m-3*n,m-3*n-1)
    }
    return pos.slice((offset+7)*3,(offset+8)*3)
  }
  // Separate the crown into small forks. Each of the two flowering
  // tips rolls about its own axis instead of sharing a flat fan.
  for(let i=0;i<11;i++){
    const ang=TAU*i*.381966+rand()*.39
    const h=(i<5?.386:.746)+rand()*.284
    const lean=(i<5?.53:i<8?.314:.138)*(.73+.61*rand())
    const w=.286+rand()*.263,bank=rand()*1.83-.91
    const age=rand()-.52,light=.173*rand()
    const fork=shoot([0,.03,0],ang,i%4,h*.884,lean*.876,w,bank,light,age)
    for(let j=0;j<2;j++){
      const turn=ang+(j?1:-1)*(.347+1.13*rand())
      const rise=(.218+.361*rand())*(.71+.42*h)
      const rake=.126+.141*rand()+.251*lean
      const span=(.172+.189*rand())*(j?1.:.813)
      shoot(fork,turn,(i+j+1)%4,rise,rake,span,rand()*.94-.47,light+.261*rand(),age)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
  geo.setAttribute('habit',new T.Float32BufferAttribute(state,3))
  // Collapse the two middle rows onto their adjacent ends. At the
  // change of index buffer the surviving triangles are identical,
  // including the leaf pattern and the light along each shoot.
  const chord=[],finish=[]
  for(let i=0;i<pos.length/3;i++){
    const end=i-i%12+i%3+(i%12<6?0:9)
    for(let k=0;k<3;k++){
      chord.push(pos[3*end+k]-pos[3*i+k])
      finish.push(state[3*end+k]-state[3*i+k])
    }
    chord.push(uvs[2*end+1]-uvs[2*i+1])
  }
  geo.setAttribute('chord',new T.Float32BufferAttribute(chord,4))
  geo.setAttribute('finish',new T.Float32BufferAttribute(finish,3))
  geo.setIndex(id)
  geo.computeVertexNormals()
  geo.userData.coarse=remote
  return geo
}
export function thicket(a,l){
  const geo=thicketMesh()
  const proxy=new T.BufferGeometry()
  proxy.attributes={...geo.attributes}
  proxy.setIndex(geo.userData.coarse)
  delete geo.userData.coarse
  const mat=new T.MeshBasicNodeMaterial({map:a.scrub,fog:false,side:T.DoubleSide,alphaTest:.36})
  const up=vec3(0,1,0)
  const pose=referenceAttribute('instanceMatrix','mat4')
  const slide=attribute('chord','vec4').mul(pose[0].w)
  mat.positionNode=positionLocal.add(pose.mul(vec4(slide.xyz,0)).xyz)
  const st=varying(uv().add(vec2(0,slide.w)))
  const habit=varying(attribute('habit','vec3').add(attribute('finish','vec3').mul(pose[0].w)))
  const color=shader(texture(a.scrub,st),habit,l.mapPoint(positionWorld),
    l.mapPoint(cameraPosition),l.dir,l.sunColor,l.local(up),l.foliage(positionWorld,up),l.gold)
  mat.colorNode=color.rgb
  mat.opacityNode=color.a
  return {geo,mat,proxy}
}
