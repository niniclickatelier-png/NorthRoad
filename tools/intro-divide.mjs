// Reduce the actual glacial survey in angular screen space for the
// console and HD renderers. This keeps the high snowy silhouette without
// having to ship the full atlas a second time to a different GPU API.
import fs from 'node:fs'
import sharp from 'sharp'
import {MeshoptSimplifier} from 'meshoptimizer'
import {U,V,COUNT,BLOCK,mountainGrid,ridgeLines} from '../src/mountain-grid.js'
import {frame,LANE,smooth,clamp} from '../src/route.js'
import {station} from '../src/intro/bend.js'

await MeshoptSimplifier.ready
const h=new Uint16Array(fs.readFileSync('public/terrain/massif.bin').buffer)
const {xyz,boxes}=mountainGrid(h,false),splits=ridgeLines(h)
const image=name=>sharp('public/terrain/'+name+'.jpg').removeAlpha().raw().toBuffer()
const [ice,normal,firn]=await Promise.all([image('ice'),image('slopes'),image('firn')])
const origin=frame(station)
const {round,sin,cos,sqrt,log,max,min,abs}=Math
const c=cos(origin.yaw),s=sin(origin.yaw)
// Store a compact, camera-relative material survey for the HD card.
// R/B are the two horizontal components of the measured normal, G is
// ice coverage (including the two classified orthophoto windows).
// Angular columns and sqrt-distance rows spend the resolution on the
// valley head. Lighting and accumulation on the slopes happen in GLSL.
const width=1920,height=1408,raw={width,height,channels:3}
const relief=Buffer.alloc(width*height*3)
const byte=x=>round(255*clamp(x))
const lerp=(a,b,t)=>a+(b-a)*t
function channel(map,stride,k,u,v){
  const x=Math.floor(u),y=Math.floor(v)
  const i=3*(x+y*stride)+k,j=i+3*stride
  return lerp(lerp(map[i],map[i+3],u-x),lerp(map[j],map[j+3],u-x),v-y)/255
}
for(let row=0;row<height;row++){
  const depth=(7+101*(row+.5)/height)**2
  for(let col=0;col<width;col++){
    const px=depth*Math.tan(2*(col+.5)/width-1)
    const x=px*c-s*depth+origin.x+LANE,z=station+c*depth+s*px
    const u=clamp((x/21600+.5)*3072,0,3070),v=clamp((z+8100)/32400*6144,0,6142)
    const dx=channel(normal,3072,0,u,v)*2-1,dz=channel(normal,3072,1,u,v)*2-1
    const up=sqrt(max(.002,1-dx*dx-dz*dz))
    const far=x>2100
    const a=far?3072+(x-2304)/4:(x+4224)/2,b=far?(z-12832)/4:(z-5040)/2
    let cover=channel(ice,3072,1,u,v)
    if(a>(far?3072:0)&&a<(far?4095:3071)&&b>0&&b<4095){
      const measured=channel(firn,4096,0,a,b)
      const breaks=channel(firn,4096,1,a,b)
      const weight=channel(firn,4096,2,a,b)
      const perched=measured*(.46+.54*smooth(.21,.66,up))+.35*(breaks-.5)
      cover=lerp(cover,max(perched,cover*.54),weight*.94)
    }
    const i=3*(row*width+col)
    relief[i]=byte(.5+.5*(c*dx-s*dz))
    relief[i+1]=byte(cover)
    relief[i+2]=byte(.5+.5*(s*dx+c*dz))
  }
}
await sharp(relief,{raw}).jpeg({quality:86,chromaSubsampling:'4:4:4',mozjpeg:true}).toFile('src/intro/firn.jpg')
const seen=new Map(),angular=[],attrs=[],indices=[],occlusion=[]
function vertex(i){
  const e=xyz[3*i],z=-xyz[3*i+2]
  const a=e-origin.x-LANE,b=z-station
  const x=c*a+s*b,d=c*b-s*a
  if(d<52||x/d< -1.64||x/d>1.64||d>18250)return -1
  const key=e*256*1e7+z*256
  if(seen.has(key))return seen.get(key)
  let y=xyz[3*i+1]-origin.h
  // Allow the simplified roadside embankment to meet this mesh.
  if(b<520){
    const dist=abs(e-frame(z).x)
    y-=32*(1-smooth(10,47,dist))*(1-smooth(390,520,b))
  }
  const id=angular.length/3
  seen.set(key,id)
  angular.push(x/d,y/d,log(d)*.046)
  const u=round((e/21600+.5)*3072),v=round((z+8100)/32400*6144)
  const t=3*(min(6143,v)*3072+min(3071,u))
  const nx=normal[t]/127.5-1,nz=normal[t+1]/127.5-1
  const ny=sqrt(max(.001,1-nx*nx-nz*nz))
  const hanging=ice[t+1]/255
  const height=smooth(928,1920,y)
  const snow=smooth(.41,.74,ny*.23+height*.61+hanging*.71)
  const scrub=(1-smooth(160,718,y))*smooth(.42,.9,ny)
  attrs.push(nx*c-nz*s,ny,nx*s+nz*c,snow,scrub)
  occlusion.push(normal[t+2])
  return id
}
for(let i=0;i<h.length/BLOCK;i++){
  const x=boxes[i*8]-origin.x-LANE,z=-boxes[i*8+2]-station
  const span=boxes[i*8+4]+boxes[i*8+6]
  if(c*z-s*x+span<52||abs(c*x+s*z)>1.65*(c*z-s*x+span)+span)continue
  const mask=h[i*BLOCK+3]
  const grid=new Int32Array(COUNT)
  for(let y=0;y<=V;y++)for(let x=0;x<=U;x++){
    const u=((y===0&&mask&1)||(y===V&&mask&2))?x&~1:x
    const v=((x===0&&mask&4)||(x===U&&mask&8))?y&~1:y
    grid[x+y*(U+1)]=vertex(i*COUNT+u+v*(U+1))
  }
  for(let y=0;y<V;y++)for(let x=0;x<U;x++){
    const j=x+y*(U+1)
    const a=grid[j],b=grid[j+1],c=grid[j+U+1],d=grid[j+U+2]
    if(min(a,b,c,d)<0)continue
    if(splits[i*V+y]&(1<<x))indices.push(a,b,d,a,d,c)
    else indices.push(a,b,c,c,b,d)
  }
}

const vertices=new Float32Array(angular),source=new Uint32Array(indices)
const layers=[]
for(const tris of [3700,31400]){
  const [reduced]=MeshoptSimplifier.simplifyWithAttributes(source,vertices,3,new Float32Array(attrs),
    5,[.0007,.0007,.0007,.002,.001],null,tris*3,.02,['Prune','Permissive'])
  const [remap,count]=MeshoptSimplifier.compactMesh(reduced)
  if(count>65535)throw Error('Terrain index overflow')
  const buffer=Buffer.alloc(8+count*12+reduced.length*2)
  buffer.writeUInt32LE(count,0)
  buffer.writeUInt32LE(reduced.length,4)
  for(let i=0;i<remap.length;i++){
    if(remap[i]===0xffffffff)continue
    const j=8+remap[i]*12
    const q=n=>max(-32767,min(32767,round(n*18900)))
    buffer.writeInt16LE(q(vertices[i*3]),j)
    buffer.writeInt16LE(q(vertices[i*3+1]),j+2)
    buffer.writeUInt16LE(round(vertices[i*3+2]*128000),j+4)
    for(let k=0;k<3;k++)buffer.writeInt8(round(clamp(attrs[i*5+k],-1,1)*127),j+6+k)
    buffer.writeUInt8(occlusion[i],j+11)
    for(let k=3;k<5;k++)buffer.writeUInt8(round(clamp(attrs[i*5+k])*255),j+6+k)
  }
  for(let i=0;i<reduced.length;i++)buffer.writeUInt16LE(reduced[i],8+12*count+2*i)
  layers.push(buffer)
  console.log(count,'vertices',reduced.length/3,'triangles')
}
fs.writeFileSync('src/intro/divide.bin',Buffer.concat(layers))
