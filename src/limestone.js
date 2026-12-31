// Frost-shattered dolomite. The normal and horizon atlases are measured
// from the same surface as the silhouette (tools/dolomites.py).
import * as T from 'three/webgpu'
import {texture,positionWorld,cameraPosition,uv,wgslFn,vec3} from 'three/tsl'
import {planes} from './materials.js'
import {fissures} from './fissures.js'
import {air} from './light.js'

const cliff=wgslFn(`
fn dolomite(p:vec3f,eye:vec3f,n:vec3f,sky:vec2f,marble:vec3f,granite:vec3f,face:vec3f,rib:vec3f,
  cloud:vec3f,fine:vec3f,light:vec3f,sun:vec3f,gold:f32)->vec3f{
  let grit=1.04*(granite.r-.414)+.931*(marble.r-.546)+.646*(fine.b-.431);
  let weather=weathering(p*.109,marble,granite,cloud,1.);
  let faceNormal=normalize(cross(dpdx(p),dpdy(p)));
  let facet=faceNormal*sign(dot(faceNormal,n));
  let rock=normalize(mix(n,facet,.319));
  let chamber=smoothstep(.227,.757,sky.r+.187*grit);
  let border=p.y*.137+.0212*p.x-.013*p.z+2.*fine.r+.5*marble.g;
  let bands=.5+.5*sin(border+.52*sin(border*2.1));
  let limestone=mix(vec3f(.042,.044,.053),vec3f(.288,.262,.242),
    saturate(.189+1.21*grit+.645*(cloud.g-.42)+.24*bands))*mix(.54,1.,chamber)*weather;
  let edge=1.22*face+1.35*rib;
  let scarp=normalize(rock+edge);
  let ledge=.508*rock.y+.492*scarp.y;
  let powder=smoothstep(.465,.759,ledge-.088*rock.x-.056*rock.z+grit*.83+fine.r*.28-.17);
  let drift=smoothstep(118.,311.,p.y+117.*cloud.g-51.);
  let path=smoothstep(.37,.78,(1.-sky.r)*.67+ledge*.693-.323+grit*.734);
  let ice=max(powder,path*.74)*drift;
  let white=vec3f(.826,.872,.917)*(.74+.24*marble.r+.231*fine.g);
  let albedo=mix(limestone,white,ice);
  let normal=normalize(rock+edge*(1.-.8*ice));
  let ao=mix(.24,1.,saturate(sky.r*1.54));
  let vis=smoothstep(.19,.89,sky.g);
  let diffuse=light*max(.0,dot(normal,sun))*vis;
  let bounce=(vec3f(.148,.206,.349)*(.42+.67*saturate(normal.y))+vec3f(.075,.06,.046))*ao;
  let reach=clamp(1.+(grit-.08)*1.76,.42,1.236);
  return aerial(albedo*(bounce+diffuse)*mix(reach,1.,ice*.734),p,eye,sun,gold);

}`,[air,fissures])

export function limestone(a,l){
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide,fog:false})
  const p=l.ridgePoint(positionWorld),st=uv()
  const grad=texture(a.karst,st).bias(-.51).rgb.mul(2).sub(1)
  const n=grad.normalize()
  const horizon=texture(a.gorge,st).rg
  const tri=planes(p,n)
  mat.colorNode=cliff(p,l.ridgePoint(cameraPosition),n,horizon,tri(a.rock,.0032),tri(a.shale,.0061),
    tri(a['rock-n'],.0032,true),tri(a['shale-n'],.0061,true),
    tri(a.clouds,.00062),tri(a.clouds,.0041),l.sunColor.mul(l.direct(positionWorld)),l.dir,l.gold)
  return mat
}
