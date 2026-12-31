// Local Loop subdivision for the gloves in the final driving pose. Share
// positions across UV and normal splits, while interpolating the islands
// independently. Split neighbouring triangles on their common edges too.
import {Vector3} from 'three'

export function refineHands(prim,close=false,contact){
  const attr=k=>prim.getAttribute(k)
  const points=attr('POSITION'),normals=attr('NORMAL')
  const uv=attr('TEXCOORD_0'),weights=attr('_ARM')
  const ix=prim.getIndices(),src=ix.getArray()
  const XYZ=(a,i)=>new Vector3().fromArray(a.getElement(i,[]))
  const seams=new Map(),count=points.getCount()
  const group=Array.from({length:count},(_,i)=>{
    const p=XYZ(points,i),key=p.toArray().map(v=>Math.round(v*1e6)).join()
    if(!seams.has(key)){
      const [,,t,side]=weights.getElement(i,[])
      const w=close?(side>.5?0:Math.min(1,Math.max(0,(t-.88)*12))):
        Math.min(1,Math.max(0,(t-.22)*2.6))
      seams.set(key,{p,w,neighbours:new Set(),edges:new Map()})
    }
    return seams.get(key)
  })
  function edge(a,b,c){
    a.neighbours.add(b);b.neighbours.add(a)
    if(a.w+b.w===0)return
    if(!a.edges.has(b)){
      const record={opposite:[]}
      a.edges.set(b,record);b.edges.set(a,record)
    }
    a.edges.get(b).opposite.push(c.p)
  }
  function faces(visit){
    for(let i=0;i<src.length;i+=3){
      const a=src[i],b=src[i+1],c=src[i+2]
      visit(a,b,c)
    }
  }
  faces((a,b,c)=>{
    edge(group[a],group[b],group[c])
    edge(group[b],group[c],group[a])
    edge(group[c],group[a],group[b])
  })
  const vertices=[],texture=[],bones=[],tri=[],n=[],original=[]
  const add=(p,st,w,normal,f)=>{
    vertices.push(contact&&w[2]>.94&&!w[3]?contact(p):p)
    texture.push(...st)
    bones.push(...w)
    n.push(new Vector3())
    original.push({normal,f})
    return vertices.length-1
  }
  for(let i=0;i<count;i++){
    const {p,w,neighbours}=group[i]
    const q=p.clone()
    if(w>0&&neighbours.size>=3){
      const beta=(neighbours.size===3?3/16:3/(8*neighbours.size))*.82*w
      q.multiplyScalar(1-beta*neighbours.size)
      for(const v of neighbours)q.addScaledVector(v.p,beta)
    }
    add(q,uv.getElement(i,[]),weights.getElement(i,[]),XYZ(normals,i),w)
  }
  const inserted=new Map()
  function mid(i,j){
    const a=group[i],b=group[j],e=a.edges.get(b)
    if(!e)return -1
    const key=Math.min(i,j)*count+Math.max(i,j)
    if(!inserted.has(key)){
      const p=a.p.clone().lerp(b.p,.5)
      const w=(a.w+b.w)*.5
      if(e.opposite.length===2){
        const centre=e.opposite[0].clone().lerp(e.opposite[1],.5)
        p.lerp(centre,.25*w)
      }
      const avg=attribute=>{
        const v=attribute.getElement(j,[])
        return attribute.getElement(i,[]).map((x,k)=>(x+v[k])*.5)
      }
      const normal=XYZ(normals,i).add(XYZ(normals,j)).normalize()
      inserted.set(key,add(p,avg(uv),avg(weights),normal,w))
    }
    return inserted.get(key)
  }
  function split(a,b,c,x,y,z){
    if(y<0&&z<0)tri.push(a,x,c,x,b,c)
    else if(y<0)tri.push(a,x,z,x,b,c,x,c,z)
    else if(z<0)tri.push(x,b,y,a,x,c,x,y,c)
    else tri.push(a,x,z,x,b,y,y,c,z,x,y,z)
  }
  faces((a,b,c)=>{
    const x=mid(a,b),y=mid(b,c),z=mid(c,a)
    if(x>=0)split(a,b,c,x,y,z)
    else if(y>=0)split(b,c,a,y,z,x)
    else if(z>=0)split(c,a,b,z,x,y)
    else tri.push(a,b,c)
  })
  const smooth=new Map()
  for(let i=0;i<tri.length;i+=3){
    const a=tri[i],b=tri[i+1],c=tri[i+2]
    if(!original[a].f&&!original[b].f&&!original[c].f)continue
    const face=vertices[b].clone().sub(vertices[a]).cross(vertices[c].clone().sub(vertices[a]))
    for(let k of [a,b,c]){
      const key=vertices[k].toArray().map(v=>Math.round(v*1e6)).join()
      if(!smooth.has(key))smooth.set(key,n[k])
      n[k]=smooth.get(key).add(face)
    }
  }
  const N=original.map(({normal,f},i)=>normal.lerp(n[i].clone().normalize(),f*.86).normalize())
  const packed=new Uint8Array(bones.length)
  for(let i=0;i<packed.length;i+=4){
    const total=Math.round(255*(bones[i]+bones[i+1]+bones[i+2]))
    packed[i+2]=Math.round(255*bones[i+2])
    packed[i+1]=Math.min(total-packed[i+2],Math.round(255*bones[i+1]))
    packed[i]=total-packed[i+1]-packed[i+2]
    packed[i+3]=Math.round(255*bones[i+3])
  }
  const array=vertices=>new Float32Array(vertices.flatMap(v=>v.toArray()))
  points.setArray(array(vertices))
  normals.setArray(array(N))
  uv.setArray(new Float32Array(texture))
  weights.setArray(packed)
  ix.setArray(new Uint32Array(tri))
}

// Estimate the light lost between fingers and where the gloves wrap
// the rim. Integrate small facing patches once in the fitted rest pose.
// Axial wheel rotation preserves both contacts.
export function gloveLight(prim,hub,axis){
  const points=prim.getAttribute('POSITION'),normals=prim.getAttribute('NORMAL')
  const weights=prim.getAttribute('_ARM')
  const ix=prim.getIndices().getArray(),discs=[]
  const p=i=>new Vector3().fromArray(points.getElement(i,[]))
  const wrist=i=>weights.getElement(i,[])[2]
  for(let i=0;i<ix.length;i+=3){
    const a=ix[i],b=ix[i+1],c=ix[i+2]
    if(!wrist(a)&&!wrist(b)&&!wrist(c))continue
    const x=p(a),y=p(b),z=p(c)
    const centre=x.clone().add(y).add(z).divideScalar(3)
    const n=y.sub(x).cross(z.sub(x))
    const area=n.length()/(2*Math.PI)
    if(area>1e-11)discs.push({centre,n:n.normalize(),area})
  }
  const delta=new Vector3(),light=new Uint8Array(points.getCount()).fill(255)
  for(let i=0;i<points.getCount();i++){
    const w=wrist(i)
    if(!w)continue
    const q=p(i),n=new Vector3().fromArray(normals.getElement(i,[]))
    const r=q.clone().sub(hub)
    const ring=r.addScaledVector(axis,-r.dot(axis)).setLength(.188).add(hub)
    delta.subVectors(ring,q)
    const depth=delta.length()
    let occlusion=.77*Math.max(0,n.dot(delta.normalize()))*Math.min(1,(.014/depth)**2)
    for(const d of discs){
      const v=delta.subVectors(d.centre,q),r2=v.lengthSq()
      if(r2> .038**2||r2<1e-11)continue
      const front=n.dot(v),back=-d.n.dot(v)
      if(front<=0||back<=0)continue
      occlusion+=front*back/r2*d.area/(r2+d.area)*(1-r2/.038**2)
    }
    light[i]=Math.round(255*(1-Math.min(1,w*3)*Math.min(.9,occlusion)))
  }
  return light
}
