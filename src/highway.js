import * as T from 'three/webgpu'
import {cameraPosition,positionWorld,output,texture,mix,vec2,vec4,uniform,materialColor} from 'three/tsl'
import {air} from './light.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

// Carry the motion MRT through a node material even on solid finishes.
// A stationary world matrix would let the material observer skip our
// previous-view uniform, freezing the first frame across the entire drive.
const post=new T.MeshStandardNodeMaterial({colorNode:materialColor,color:0xf2f2ed,roughness:.44})
const red=new T.MeshStandardNodeMaterial({colorNode:materialColor,color:0xf23b12,emissive:0x5f0902})
const black=new T.MeshStandardNodeMaterial({colorNode:materialColor,color:0x1d2220})
const wire=new T.MeshStandardNodeMaterial({colorNode:materialColor,color:0x524c45,roughness:.67,metalness:.29})
const fastener=new T.MeshStandardNodeMaterial({colorNode:materialColor,color:0xa6a398,roughness:.39,metalness:.48})
const box=new T.BoxGeometry()
const round=new RoundedBoxGeometry(1,1,1,1,.024)
const stud=new T.SphereGeometry(1,6,4)

// W-section crash barrier with rolled edges. Local Z runs along the rail.
function pressedSteel(){
  const edge=[[0,.5],[-.47,.381],[-.49,.3],[-.46,.218],[-.06,.054],[-.036,0],
    [-.06,-.054],[-.46,-.218],[-.49,-.3],[-.47,-.381],[0,-.5],[.22,-.5]]
  const pt=[],index=[]
  for(let i=0;i<edge.length;i++){
    const [x,y]=edge[i]
    for(let z of [-.5,.5])pt.push(x,y,z)
    const k=i*2
    if(i)index.push(k-2,k,k-1,k-1,k,k+1)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pt,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

export function roadside(a,l){
  const steel=pressedSteel()
  function weathered(base,edge,roughness,metalness,sx,sy){
    const material=new T.MeshStandardNodeMaterial({roughness,metalness,side:T.DoubleSide})
    // Use the fence program for the zinc and concrete at the first
    // bridge, too. Literal colours, scale or gloss fork the WGSL and
    // can stop a cold Metal device for two compiles during the drive.
    material.name='Weathered roadside'
    const p=l.mapPoint(positionWorld)
    const v=vec2(p.z.add(p.x.mul(.69)),p.y.add(p.x.mul(.244))).mul(uniform(new T.Vector2(sx,sy)))
    const stain=texture(a.ground,v).r
    // The two grain scales share the same integer repeat in Z.
    const stainScale=Math.round(sx*9000*.22)/(sx*9000)
    const patina=texture(a.clouds,v.mul(uniform(stainScale))).g
    const wear=patina.mul(.46).add(stain.mul(.74)).smoothstep(.31,.802)
    material.colorNode=mix(uniform(new T.Color(base)),uniform(new T.Color(edge)),wear)
    material.roughnessNode=wear.mul(-.28).add(uniform(roughness+.13))
    return material
  }
  const wood=weathered(0x574235,0x9b846a,.82,.015,.87,.13)
  const zinc=weathered(0x747775,0xd4d6d4,.417,.29,.346,.525)
  const rock=weathered(0x514f4e,0xc7bfad,.87,.053,.27,.28)
  const registry={}
  const materials={post,red,black,wood,zinc,rock,wire,fastener}
  const shapes={box,round,steel,stud}
  const veil=vec4(air(output.rgb,positionWorld,cameraPosition,l.dir,l.gold),output.a)
  for(const [name,material] of Object.entries(materials)){
    material.outputNode=veil
    for(const [type,geometry] of Object.entries(shapes)){
      const guide=material===post||material===black||material===red
      registry[name+'/'+type]={geometry,material,guide,tint:guide,range:'road',shadow:material!==wire&&material!==fastener}
    }
  }
  return registry
}
