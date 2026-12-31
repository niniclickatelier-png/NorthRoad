// Prepare the two Fal / Meshy character scans for the car. The scans
// have independent scales, UVs and origins. Bake the bind pose in metres
// so collars, hands, paws and door can all be checked in one frame.
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS,EXTMeshoptCompression,EXTTextureWebP,KHRMeshQuantization} from '@gltf-transform/extensions'
import {prune,quantize,reorder} from '@gltf-transform/functions'
import {MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer'
import {stat} from 'node:fs/promises'
import sharp from 'sharp'
import {smooth,mix} from '../../src/math.js'

const source=process.argv[2]||'recordings/daughter-wishes/references'
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({'meshopt.encoder':MeshoptEncoder})
await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready])

// Keep the neck in the embroidered collar as she turns. The outer
// ringlets and bow move with her head, independent of the shoulders.
function passenger(x,y,z){
  const blouse=smooth(-.27,-.58,y)
  const px=-x*mix(.18,.153,blouse)*(1-.34*smooth(-.57,-.946,y))
  const py=.183*(y-.304)+.062*Math.min(0,y+.32)-.003
  const pz=-z*mix(.177,.184,blouse)-.005
  const lock=Math.max(smooth(.24,.42,Math.abs(x)),smooth(-.16,-.36,z))
  const head=smooth(-.405,-.131,y)
  const hair=smooth(-.526,-.279,y)*lock
  const w=Math.max(head,hair)
  return [[px,py,pz],[1-w,w]]
}

// Index order matches the matrices produced by the puppy rig. Separate
// the pinnae from the cheeks, then feather the roots into the scalp.
// Weights use the original scan, before shortening the sitting pose.
function puppy(x,y,z){
  const u=-(x+.079),side=u>0?1:0,across=Math.abs(u)
  const ear=smooth(.182,.296,across)*smooth(.142,.234,y)*smooth(.579,.355,y)*
    smooth(.223,.477,z)*smooth(.801,.649,z)
  const tip=smooth(.442,.241,y)
  const chin=smooth(.254,.219,y+.019*smooth(.65,.87,z))*smooth(.62,.759,z)*smooth(.119,.164,y)
  const head=Math.max(ear,smooth(.086,.342,y+.46*(z-.477)))
  const foot=smooth(-.494,-.719,y)
  const leg=smooth(.006,.271,z)*smooth(-.041,-.528,y)
  const hips=smooth(-.076,-.653,y-.36*(.12-z))
  const neck=Math.max(ear,smooth(-.191,.247,y+.28*(z-.273)))
  const weights=new Array(13).fill(0)
  weights[0]=hips*(1-leg)*(1-neck)
  weights[1]=(1-hips)*(1-leg)*(1-neck)
  weights[2]=neck*(1-head)*(1-leg)
  const skull=neck*head*(1-leg)
  weights[3]=skull*(1-chin)*(1-ear)
  weights[4]=skull*chin
  weights[5+side]=skull*(1-chin)*ear*(1-tip)
  weights[11+side]=skull*(1-chin)*ear*tip
  // The upper legs share a patch of fleece at the brisket.
  const right=smooth(-.084,.084,u)
  weights[7]=leg*(1-foot)*(1-right)
  weights[8]=leg*(1-foot)*right
  weights[9]=leg*foot*(1-right)
  weights[10]=leg*foot*right
  // The tail tucks beside the haunch. The tips of the ears hang a
  // little lower to catch the air when the puppy climbs to the window.
  const tail=smooth(-.641,-.91,z)
  const px=.25*u*(1-.48*tail)+Math.sign(u)*ear*.008
  const py=.25*(y-.46)-.024*ear*tip+.031*tail
  const pz=.248*(.55-z)-.057*tail
  return [[px,py,pz],weights]
}

function bind(doc,prim,fit){
  const xyz=prim.getAttribute('POSITION'),norm=prim.getAttribute('NORMAL')
  const joints=new Uint8Array(xyz.getCount()*4),weights=new Uint8Array(joints.length)
  const p=[],n=[]
  for(let i=0;i<xyz.getCount();i++){
    const [v,w]=fit(...xyz.getElement(i,p))
    xyz.setElement(i,v.map(x=>Math.round(x*40000)/40000))
    norm.getElement(i,n)
    norm.setElement(i,[-n[0],n[1],-n[2]])
    const indices=w.map((_,i)=>i).sort((a,b)=>w[b]-w[a]).slice(0,4)
    const total=indices.reduce((t,j)=>t+w[j],0)
    let sum=0
    for(let k=indices.length-1;k>=0;k--){
      const j=indices[k],weight=k?Math.round(255*w[j]/total):255-sum
      joints[4*i+k]=weight?j:0
      weights[4*i+k]=weight
      sum+=weight
    }
  }
  for(const [name,data] of [['_BONE',joints],['_WEIGHT',weights]]){
    const attr=doc.createAccessor().setType('VEC4').setArray(data).setNormalized(true).setBuffer(xyz.getBuffer())
    prim.setAttribute(name,attr)
  }
}

async function prepare(file,name,fit){
  const doc=await io.read(source+'/'+file+'.glb')
  const root=doc.getRoot()
  const node=root.listNodes()[0],mesh=node.getMesh(),prim=mesh.listPrimitives()[0]
  node.setName(name)
  mesh.setName(name)
  bind(doc,prim,fit)
  const mat=prim.getMaterial()
  mat.setMetallicRoughnessTexture(null).setMetallicFactor(0).setRoughnessFactor(.74)
  mat.setOcclusionTexture(null)
  const albedo=mat.getBaseColorTexture(),normal=mat.getNormalTexture()
  for(const tex of [albedo,normal]){
    const size=tex===albedo?2048:1024
    const image=await sharp(tex.getImage()).resize(size,size).removeAlpha()
      .webp({quality:tex===albedo?91:83,effort:5,smartSubsample:true}).toBuffer()
    tex.setImage(image).setMimeType('image/webp')
  }
  doc.createExtension(EXTTextureWebP).setRequired(true)
  const high=prim.getIndices()
  const simplify=(count,err,flags)=>MeshoptSimplifier.simplify(
    new Uint32Array(high.getArray()),prim.getAttribute('POSITION').getArray(),3,count*3,err,flags)[0]
  high.setArray(simplify(73000,.00074,['Prune']))
  await doc.transform(prune(),reorder({encoder:MeshoptEncoder,target:'size'}),
    quantize({pattern:/^(NORMAL|TEXCOORD_0)$/,quantizeNormal:12,quantizeTexcoord:14}))
  doc.createExtension(KHRMeshQuantization).setRequired(true)
  const fine=prim.getIndices().getArray()
  // Preserve UV islands. A permissive collapse can join unrelated
  // texels on either side of a seam (e.g. the nose and muzzle).
  const low=MeshoptSimplifier.simplify(new Uint32Array(fine),prim.getAttribute('POSITION').getArray(),3,
    18000*3,.006,['Prune'])[0]
  // The sun always uses the prefix. The primary lens switches ranges
  // without swapping vertex buffers or changing any UVs or weights.
  const both=new fine.constructor(low.length+fine.length)
  both.set(low);both.set(fine,low.length)
  prim.getIndices().setArray(both)
  node.setExtras({coarse:low.length})
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
  const target='public/models/'+name+'.glb'
  await io.write(target,doc)
  console.log(target,prim.getAttribute('POSITION').getCount(),'vertices',
    fine.length/3,low.length/3,'triangles',Math.round((await stat(target)).size/1024)+' KiB')
}
await prepare('child','sofia',passenger)
await prepare('pup','labradoodle',puppy)
