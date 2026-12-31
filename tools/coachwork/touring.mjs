// Bake the small, smooth console-era body from the exact same coachwork.
// Wheels, plates and luggage are built at the corresponding tessellation
// in the title renderer. Run this after rebuilding models/targa.glb.
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {MeshoptDecoder,MeshoptSimplifier} from 'meshoptimizer'
import {writeFileSync} from 'node:fs'
import {Vector3,Matrix4} from 'three'

const budgets={
  ivory:4800,black:840,shut:396,rubber:1460,chrome:3880,rim:156,
  grille:680,steel:391,windows:665,top:120,
  mirror:72,ruby:280,amber:200,reflector:150,prism:116,disc:90,headlamp:96
}
await Promise.all([MeshoptDecoder.ready,MeshoptSimplifier.ready])
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
const src=await io.read('public/models/targa.glb')
const out=[]
let triangles=0
for(const node of src.getRoot().listNodes()){
  if(!/^(shell|panel)_/.test(node.getName()))continue
  for(const part of node.getMesh()?.listPrimitives()||[]){
    const name=part.getMaterial().getName()
    if(!(name in budgets))continue
    const xyz=part.getAttribute('POSITION'),dir=part.getAttribute('NORMAL')
    const mat=new Matrix4().fromArray(node.getWorldMatrix()),v=new Vector3()
    const p=new Float32Array(xyz.getCount()*3),normal=new Float32Array(p.length)
    for(let i=0;i<xyz.getCount();i++){
      v.fromArray(xyz.getElement(i,[])).applyMatrix4(mat).toArray(p,i*3)
      v.fromArray(dir.getElement(i,[])).transformDirection(mat).toArray(normal,i*3)
    }
    const source=new Uint32Array(part.getIndices().getArray())
    // Keep the small cast letters as whole islands. Ordinary screen
    // error pruning removes random strokes across the rear decklid.
    const locks=name==='chrome'?Uint8Array.from({length:p.length/3},(_,i)=>{
      const x=Math.abs(p[i*3]),y=p[i*3+1],z=p[i*3+2]
      return +(x<.369&&y>.59&&z>1.893||x<.068&&z>1.742&&z<1.779)
    }):null
    const [indices]=MeshoptSimplifier.simplifyWithAttributes(source,p,3,normal,3,[.018,.018,.018],
      locks,Math.min(budgets[name]*3,source.length),.041,['Permissive','Prune'])
    if(!indices.length)continue
    const [remap,count]=MeshoptSimplifier.compactMesh(indices)
    if(count>=65535||indices.length>=65535)throw Error(name+' exceeds 16-bit range')
    const values=Buffer.alloc(20+10*count+indices.length*2)
    values.write(name,0,16,'ascii')
    values.writeUInt16LE(count,16)
    values.writeUInt16LE(indices.length,18)
    for(let i=0;i<remap.length;i++){
      if(remap[i]===0xffffffff)continue
      const start=20+10*remap[i]
      for(let k=0;k<3;k++){
        values.writeInt16LE(Math.round(14000*p[i*3+k]),start+2*k)
        values.writeInt8(Math.round(127*normal[i*3+k]),start+6+k)
      }
    }
    for(let i=0;i<indices.length;i++)values.writeUInt16LE(indices[i],20+count*10+i*2)
    triangles+=indices.length/3
    out.push(values)
  }
}
const bytes=Buffer.concat(out)
writeFileSync('src/intro/touring.bin',bytes)
console.log(triangles+' triangles, '+bytes.byteLength+' bytes')
