// Bake the conifers and the hebe canopy from their actual near geometry.
// Store surface depth, needle intensity and light penetration separately.
import {thicketMesh} from '../src/scrub.js'
import {fir} from '../src/conifers.js'
import sharp from 'sharp'
import {clamp} from '../src/route.js'
const cards=await Promise.all(['sprays','scrub'].map(name=>sharp('public/textures/'+name+'.webp').ensureAlpha().raw().toBuffer({resolveWithObject:true})))
const N=1024
async function bake(i) {
  const low=i===2
  const input=cards[+low],atlas=input.info.width
  const g=low?thicketMesh():fir(i).geometry
  const {position:p,uv}=g.attributes
  const c=low?g.attributes.habit:g.attributes.canopy
  const faces=g.index.array,z=new Float32Array(N*N).fill(-100)
  const d=Buffer.alloc(N*N*4)
  const points=[]
  for(let k=0;k<p.count;k++){
    const x=low?.462*p.getX(k):p.getX(k)*1.71
    const y=low?.764*p.getY(k):p.getY(k)*.914
    points.push([(.5+x)*N,(.978-y)*N,p.getZ(k),uv.getX(k),uv.getY(k),c.getX(k),c.getY(k),c.getZ(k)])
  }
  for(let k=0;k<faces.length;k+=3){
    const [a,b,w]=[points[faces[k]],points[faces[k+1]],points[faces[k+2]]]
    const l=(b[1]-w[1])*(a[0]-w[0])+(w[0]-b[0])*(a[1]-w[1])
    if(Math.abs(l)<.00001)continue
    const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],w[0]))),y0=Math.max(0,Math.floor(Math.min(a[1],b[1],w[1])))
    const x1=Math.min(N,Math.ceil(Math.max(a[0],b[0],w[0]))),y1=Math.min(N,Math.ceil(Math.max(a[1],b[1],w[1])))
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const u=((b[1]-w[1])*(x-w[0])+(w[0]-b[0])*(y-w[1]))/l
      const v=((w[1]-a[1])*(x-w[0])+(a[0]-w[0])*(y-w[1]))/l
      if(Math.min(u,v,1-u-v)<0)continue
      const id=y*N+x
      const sample=j=>u*a[j]+v*b[j]+(1-u-v)*w[j]
      const depth=sample(2)
      if(depth<z[id])continue
      const q=4*(Math.floor(sample(3)*atlas)+atlas*Math.floor((1-sample(4))*atlas))
      if(input.data[q+3]<85)continue
      const bark=low?input.data[q]>66:sample(7)<.1
      z[id]=depth
      d[id*4]=bark?0:Math.max(5,Math.min(255,126+depth*(low?157:690)))
      d[id*4+1]=Math.min(255,input.data[q+1]*(bark?.75:1.16)*(.6+.56*sample(5)))
      d[id*4+2]=Math.min(255,low?(bark?31:input.data[q+2])*(.39+sample(7)):210*sample(5))
      d[id*4+3]=255
    }
  }
  // Small-scale occlusion evaluated against the visible crown in camera space.
  for(let y=12;y<N-16;y++)for(let x=12;x<N-16;x++){
    const k=x+y*N
    if(z[k]===-100)continue
    let cover=0
    for(let j=1;j<12;j++){
      const dir=j*2.39
      if(z[k+Math.round(Math.sin(dir)*j)+N*Math.round(Math.cos(dir)*j)]>z[k]+.007)cover++
    }
    d[k*4+2]*=1-.054*cover
    if(low){
      let shade=0
      for(let j=3;j<145;j+=9){
        const index=x+j+N*(y-Math.round(j*.531))
        if(x+j<N&&z[index]>z[k]+.00123*j)shade++
      }
      d[k*4+1]*=Math.max(.23,1-.041*cover-.048*shade)
      d[k*4+2]*=1.-.046*shade
    }
  }
  return sharp(d,{raw:{width:N,height:N,channels:4}}).resize(492,492).png().toBuffer()
}
const trees=await Promise.all([0,1,2,3].map(bake))
await sharp({create:{width:2048,height:1024,channels:4,background:'#00000000'}})
  .composite(trees.map((input,i)=>({input,left:10+i*512,top:522})))
  .webp({quality:97,alphaQuality:99}).toFile('public/textures/flora.webp')
