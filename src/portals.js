// The road follows the same centre line through each cutting. Rings and
// abutments are perpendicular to the local tangent in elevation. Coordinates
// are in metres so lamp falloff and wall texture scale agree at the portals.
import * as T from 'three/webgpu'
import {attribute,uv,texture,vec2,varying,wgslFn,materialColor} from 'three/tsl'
import {poolsOfLight,halation} from './pool-light.js'
import {mount,stations,lining} from './bays.js'
import {LENGTH,tunnels,route,smooth} from './route.js'
import {instances} from './nature.js'
import {surface} from './materials.js'
import {portalReach} from './requests.js'

const tunnelShade=wgslFn(`
fn ashlar(st:vec2f,grain:vec3f,weather:vec3f,streak:vec3f,chip:vec3f,portal:vec3f,lining:vec4f)->vec3f{
  let course=st.y*.963+.033*weather.r;
  let row=floor(course);
  let col=st.x*.587+row*.5+.021*weather.g;
  let dist=abs(fract(vec2f(col,course))-.5);
  let joints=smoothstep(.461,.496,max(dist.x,dist.y));
  let tone=.83+.29*fract(sin(dot(floor(vec2f(col,course)),vec2f(41.3,77.7)))*951.);
  let granite=pow(grain,vec3f(2.07))*.76*(.73+.53*weather.r)*tone;
  let stain=.476+.459*weather.g+.27*weather.b;
  let water=smoothstep(.437,.846,streak.g+.174*weather.b+.124*(grain.g-.44));
  let binder=clamp(.574+.553*grain.r+.284*weather.g+.271*(chip.r-.34),.491,1.214);
  let cement=vec3f(.214,.202,.181)*binder*(1.-.227*water);
  let face=mix(cement,granite,portal.x);
  let wet=face*(.88+.135*smoothstep(.22,.68,weather.g+.19*grain.g));
  let top=1.-smoothstep(2.98,5.57,portal.y);
  let smoke=.401+.552*top;
  let paint=smoothstep(.94,1.1,lining.w);
  let base=mix(vec3f(.258,.244,.216),vec3f(.401,.416,.421),paint);
  let coat=smoothstep(lining.w-.022,lining.w+.013,portal.y+.044*(grain.r-.39));
  let plinth=mix(base*(.73+.44*grain.r)*stain,wet,max(step(.49,portal.x),coat));
  let grime=mix(smoke,1.,portal.x);
  // Formwork joints and recessed tie ends. Keep the small fixings
  // below the spatial resolution of the side view on a fast pass.
  let grid=vec2f(2.216,1.274);
  let tile=(fract((st+vec2f(.07,.358))/grid)-.5)*grid;
  let span=fwidth(st);
  let seams=abs(tile+grid*.5)-grid;
  let border=min(abs(seams),abs(tile+grid*.5));
  let line=1.-smoothstep(vec2f(.001),vec2f(.015)+span*.6,border);
  let edge=max(line.x,line.y)*(1.-smoothstep(.005,.106,max(span.x,span.y)));
  let tie=length(abs(tile)-vec2f(.871,.436));
  let hole=(1.-smoothstep(.019,.038,tie))*(1.-smoothstep(.013,.044,length(span)));
  let finish=1.-(.186*edge+.457*hole)*(1.-portal.x);
  let grimeLine=.241+.759*smoothstep(.176,.711,portal.y+.072*(weather.b-.5));
  let skin=plinth*grime*finish*(1.-joints*(.007+.632*portal.x))*grimeLine;
  let facade=mix(vec3f(.219,.211,.202),vec3f(.43,.43,.424),smoothstep(3.,3.19,lining.w));
  let poured=facade*(.483+.513*binder+.171*grain.r)*(1.-.169*water)*(.72+.41*stain);
  let seams0=1.-.214*edge-.621*hole;
  let casing=seams0*grimeLine*(.742+.304*grain.r);
  if(portal.x>2.8){
    let slope=st.x+st.y*.826;
    let stripe=abs(fract(slope*1.739)-.5);
    let coat=mix(vec3f(.012,.014,.016),vec3f(.936,.818,.59),smoothstep(.231,.267,stripe));
    return coat*(.686+.282*grain.g);
  }
  if(portal.x>2.2){return vec3f(.508,.517,.489)*casing;}
  if(portal.x>1.9){return vec3f(.179,.202,.217)*casing;}
  if(portal.x>1.5){return vec3f(.069,.084,.092)*casing;}
  return mix(skin,poured*seams0*grimeLine,paint*step(.705,portal.x));
}`)
function masonry(a,l) {
  const m=new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:.784,metalness:.012})
  const state=varying(attribute('details','vec4'))
  m.colorNode=tunnelShade(uv(),texture(a.shale,uv().mul(.28)).rgb,texture(a.clouds,uv().mul(.027)).rgb,
    texture(a.clouds,uv().mul(vec2(.184,.017))).rgb,texture(a.asphalt,uv().mul(.53)).rgb,state.xyz,l.lining)
  m.emissiveNode=m.colorNode.mul(poolsOfLight(l,state.z,state.w,state.y))
  return m
}
const flashing=new T.MeshBasicNodeMaterial({colorNode:materialColor,color:new T.Color().setRGB(1.12,.329,.064)})
const duct=new T.MeshStandardNodeMaterial({colorNode:materialColor,color:0x2d3031,roughness:.61,metalness:.35})
const curb=new T.MeshStandardNodeMaterial({colorNode:materialColor,color:0x989389,roughness:.84,metalness:.03})
const cube=new T.BoxGeometry()
const count=32, R=4.46, onset=1.47
const polar=(i,r=R)=>[-r*Math.cos(i*Math.PI/count),onset+r*Math.sin(i*Math.PI/count)]
export function addBore(parent,s0,s1,material,mountain,roof,glow=halation){
  const profile=lining(s0)
  const lamp=new T.MeshBasicNodeMaterial({colorNode:materialColor,color:new T.Color().setRGB(...profile.glass)})
  const p=[],tex=[],attr=[],index=[]
  const batch=new Map(),pose=new T.Object3D()
  function beam(mat,s,x,y,w,h,d,angle=0,front=false,rake=0) {
    if(!batch.has(mat))batch.set(mat,[])
    const r=route(s),q=route(s+.5),v=route(s-.5)
    const yaw=-Math.atan(q.x-v.x)
    pose.position.set(r.x+x,r.h+y,-s)
    pose.rotation.set((front?0:Math.atan(q.h-v.h))+rake,front?0:yaw,angle,'YXZ')
    pose.scale.set(w,h,d/Math.cos(yaw));pose.updateMatrix()
    batch.get(mat).push(pose.matrix.clone())
  }
  const point=(s,x,y)=>{const r=route(s);return [r.x+x,r.h+y,-s]}
  const add=([x,y,z],u,v,stone,height,local,radius=0)=>{
    p.push(x,y,z);tex.push(u,v);attr.push(stone,height,local,radius)
    return p.length/3-1
  }
  function join(a,b,c,d){index.push(a,b,c,c,b,d)}
  function band(s,t,points,stone,local){
    let last
    for(let i=0;i<points.length;i++){
      const [x,y]=points[i]
      const a=add(point(s,x,y),s,i*.433,stone,y,local,x)
      const b=add(point(t,x,y),t,i*.433,stone,y,local,x)
      if(i)join(last,last+1,a,b)
      last=a
    }
  }
  function arch(radius){
    return [[-radius,-.36],...Array.from({length:count+1},(_,j)=>polar(j,radius)),[radius,-.36]]
  }
  // Segmented cast concrete lining and recessed maintenance plinth.
  const rings=Math.ceil((s1-s0)/2.21)
  for(let i=0;i<rings;i++){
    const d=(s1-s0)/rings
    const s=s0+i*d
    const street=.37+.63*smooth(0,20,Math.min(s-s0,s1-s))
    band(s,s+d,arch(R),0,street)
    if(i%5===1)band(s,s+.21,arch(R-.094),.57,.53)
    for(const sign of [-1,1]){
      const x=sign*R
      beam(curb,s+d*.5,x-sign*.36,.086,.74,.18,d+.092)
      // A recessed drain behind the curb. Short retaining clips and
      // occasional inspection covers break up the service run.
      beam(duct,s+d*.5,x-sign*.656,.179,.053,.013,d+.087)
      if(sign>0){
        beam(duct,s+d*.5,x-sign*.047,.776,.054,.036,d+.1)
        if(i%2===0)beam(duct,s,x-sign*.046,.776,.081,.119,.057)
        if(i%13===3){
          beam(duct,s,x-sign*.109,.945,.241,.821,.575)
          beam(curb,s,x-sign*.235,.949,.031,.754,.512)
          beam(duct,s-.163,x-sign*.271,.961,.047,.123,.053)
        }
      }
      if(i%3===0){
        beam(duct,s,x-sign*.739,.098,.027,.128,.184)
        beam(flashing,s,x-sign*.758,.119,.026,.052,.121)
      }
      beam(duct,s+d*.5,sign*mount.x,5.394,.112,.125,d+.107,-sign*.459)
      if(i%2===0)beam(duct,s,sign*mount.x,5.413,.294,.189,.066,-sign*.459)
    }
  }
  const centres=[]
  for(const s of stations(s0,s1)){
    for(const sign of [-1,1]){
      beam(duct,s,sign*mount.x,mount.y+.082,.387,.186,1.14,-sign*.338)
      beam(lamp,s,sign*(mount.x-.035),mount.y-.021,.233,.068,.856,-sign*.338)
      centres.push(point(s,sign*(mount.x-.035),mount.y-.078))
      for(const end of [-1,1])beam(duct,s+end*.485,sign*mount.x,mount.y+.037,.407,.24,.081,-sign*.338)
    }
  }
  glow?.(parent,centres,profile)
  // Voussoirs, keystone, haunches and wing walls have real thickness.
  for(const [s,sgn] of [[s0,1],[s1,-1]]){
    function face(A,B,C,D,depth,stone=.91){
      const pts=[A,B,C,D].map(([x,y])=>add(point(s-depth*sgn,x,y),x,y,stone,y,0))
      join(...pts)
    }
    // A stepped reveal on the forest road. The longer coastal hood
    // flares outwards and projects farther at the crown than at its feet.
    const gallery=profile.name==='gallery'
    if(profile.name!=='granite'){
      const rings=gallery?
        [[R-.027,-.04,2.1],[R-.019,.57,2.1],[R+.251,2.19,2.4],
          [R+.283,2.251,2.4],[R+.635,2.251,2.4],[R+.676,2.184,2.1],[R+.405,.047,2.1]]:
        [[R-.021,-.04,1.7],[R-.019,.418,1.7],[R+.163,.514,2.1],
          [R+.192,.822,2.4],[R+.625,.822,2.4],[R+.685,.757,2.1],[R+.692,.057,2.1]]
      const shell=rings.map(([radius,reach])=>{
        return arch(radius).map(([x,y])=>{
          const shade=gallery?.283*Math.max(0,y)*smooth(.24,1.9,reach):0
          return {p:point(s-(reach+shade)*sgn,x,y),y}
        })
      })
      for(let k=1;k<shell.length;k++){
        const row=shell[k],prior=shell[k-1]
        const finish=rings[k-1][2]
        for(let j=1;j<row.length;j++){
          const sample=(lane,i,u)=>add(lane[i].p,u,i*.439,finish,lane[i].y,.069)
          const start=rings[k-1][1],end=rings[k][1]+.118
          join(sample(prior,j-1,start),sample(row,j-1,end),sample(prior,j,start),sample(row,j,end))
        }
      }
      if(gallery){
        // Reflective depth gauge on the transverse beam.
        const height=4.562
        beam(duct,s-.949*sgn,0,height+.149,6.706,.337,.219,0,true)
        face([-3.29,height+.023],[3.29,height+.023],[-3.29,height+.269],[3.29,height+.269],1.073,3)
        for(const x of [-2.14,2.14])beam(duct,s-.949*sgn,x,height+.486,.087,.49,.139,0,true)
      }
    }
    const radius=R+.79
    for(let j=0;j<count;j++){
      const a=polar(j),b=polar(j+1),c=polar(j,radius),d=polar(j+1,radius)
      const thick=.256+.019*(j%2)
      const u=.015+Math.floor(j/2)*.5
      const tile=[[a,u,.023],[b,u+.471,.023],[c,u,.988],[d,u+.471,.988]]
      const ids=tile.map(([[x,y],u,v])=>add(point(s-thick*sgn,x,y),u,v,1,y,0))
      join(...ids)
      band(s-.37*sgn,s+.07*sgn,[a,b],.62,.12)
      band(s-thick*sgn,s+.046*sgn,[c,d],.79,0)
      band(s-thick*sgn,s+.055*sgn,[a,c],1,0)
      face(c,d,[c[0],7.49],[d[0],7.49],0)
    }
    for(let side of [-1,1]){
      const x=side*R,t=side*radius
      face([x,-1],[t,-1],[x,onset],[t,onset],.325)
      band(s-.34*sgn,s+.1*sgn,[[x,-.68],[x,onset]],.8,.12)
      band(s-.35*sgn,s+.03*sgn,[[t,-.68],[t,onset]],.8,0)
      face([t,-1.9],[side*11,-1.9],[t,7.49],[side*11,3.67],0)
      band(s-.03*sgn,s+3*sgn,[[side*11,-1.9],[side*11,3.67]],.94,0)
      band(s-.03*sgn,s+2*sgn,[[side*11,3.67],[t,7.49]],.94,0)
      // Reveal the ashlar at a small return along each haunch.
      beam(curb,s+.239*sgn,side*(radius+2.89),5.59,6.98,.214,.88,-side*.585,true)
      if(profile.name==='granite'){
        beam(curb,s-.069*sgn,side*(R+.404),1.46,.965,.227,.703,0,true)
        for(let k=0;k<4;k++)beam(k%2?curb:duct,s-.369*sgn,side*(R+.274),.36+.23*k,.351,.214,.052)
      }else{
        const col=side*(R+(gallery?.472:.413))
        const lean=gallery?.283:0,angle=sgn*Math.atan(lean)
        const location=y=>s-((gallery?2.306:.869)+lean*y)*sgn
        beam(duct,location(.932),col,.932,.129,1.116,.074,0,false,angle)
        for(let j=0;j<3;j++){
          const y=.548+.384*j
          beam(flashing,location(y)-.049*sgn,col,y,.097,.125,.032,0,false,angle)
        }
      }
    }
    beam(curb,s+.446*sgn,0,7.5,radius*2+.15,.294,1.49,0,true)
    if(profile.name==='granite')for(let j=0;j<2;j++)beam(flashing,s-.449*sgn,(j===0?-1:1)*3.55,4.898,.239,.131,.157)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
  geo.setAttribute('details',new T.Float32BufferAttribute(attr,4))
  geo.setIndex(index);geo.computeVertexNormals()
  const wall=new T.Mesh(geo,material)
  wall.castShadow=wall.receiveShadow=true
  parent.add(wall)
  for(const [m,points] of batch){
    const mesh=instances(parent,cube,m,points.length,m===curb)
    mesh.receiveShadow=m===curb||m===duct
    points.forEach((v,i)=>mesh.setMatrixAt(i,v))
  }

  parent.add(surface(roof,mountain))
}

export function portals(scene,a,l,mats){
  const bores=new Map()
  let stone
  function install({bore,roof}){
    const [from,to]=tunnels[bore]
    const group=new T.Group()
    group.visible=false
    addBore(group,from,to,stone??=masonry(a,l),mats.ground,roof)
    scene.add(group)
    bores.set(bore,{group,center:(from+to)/2})
  }
  function update(s,origin){
    for(const {group,center} of bores.values()){
      group.position.z=-Math.round((s-center)/LENGTH)*LENGTH
      group.visible=Math.abs(s-center+group.position.z)<portalReach
      group.position.z+=origin
    }
  }
  function prepare(s,enqueue){
    for(const {group,center} of bores.values()){
      if(Math.abs(s-center)<2250)group.traverse(mesh=>enqueue(mesh,center-portalReach-s))
    }
  }
  return {install,has:i=>bores.has(i),update,prepare}
}
