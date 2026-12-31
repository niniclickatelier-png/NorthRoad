// Small, rigid parts for articulated visitors. Build one indexed surface
// per joint, including its colour variation, instead of a draw per curl,
// feather, eyelid or finger. All dimensions are in metres.
import * as T from 'three/webgpu'
import {TAU} from '../route.js'

export const group=(parent,x=0,y=0,z=0)=>{
  const g=new T.Group()
  g.position.set(x,y,z)
  parent?.add(g)
  return g
}

export function mesh(parent,geometry,material,x=0,y=0,z=0){
  const m=new T.Mesh(geometry,material)
  m.castShadow=m.receiveShadow=true
  m.position.set(x,y,z)
  parent.add(m)
  return m
}

const colors=new Map()
export function color(rgb){
  if(rgb.isColor)return rgb
  if(!colors.has(rgb))colors.set(rgb,new T.Color(rgb))
  return colors.get(rgb)
}
export function tint(a,b,t){
  return color(a).clone().lerp(color(b),t)
}
export const matte=(roughness=.77)=>new T.MeshStandardMaterial({vertexColors:true,roughness,side:T.DoubleSide})

const {sin,cos,PI,max,min,floor}=Math
function section(rows,t){
  const i=min(rows.length-2,floor(t)),p=t-i,s=p*p
  const a=rows[max(0,i-1)],b=rows[i],c=rows[i+1],d=rows[min(i+2,rows.length-1)]
  return b.map((v,j)=>v+.5*p*((c[j]-a[j])+p*(2*a[j]-5*v+4*c[j]-d[j])+s*(3*(v-c[j])+d[j]-a[j])))
}
export class Shape{
  p=[]
  indices=[]
  c=[]
  // Return [x,y,z,colour,brightness,optional UV] from sample(u,v).
  patch(cols,rows,loop,sample,reverse=false){
    const start=this.p.length/3,stride=cols+Number(!loop)
    for(let i=0;i<=rows;i++){
      for(let j=0;j<stride;j++){
        const [x,y,z,hue,light=1,st]=sample(j/cols,i/rows)
        const {r,g,b}=color(hue)
        if(st&&!this.st)this.st=new Array(this.p.length/3*2).fill(0)
        if(this.st)this.st.push(st?.[0]??0,st?.[1]??0)
        this.p.push(x,y,z)
        this.c.push(r*light,g*light,b*light)
        if(j>=cols||i===rows)continue
        const a=start+i*stride+j,b0=j+1===stride?a+1-stride:a+1
        const u=reverse?b0:a,v=reverse?a:b0
        this.indices.push(u,v,u+stride,v,v+stride,u+stride)
      }
    }
    return this
  }
  oval(pos,radii,hue,rot=null,cols=14,rows=9){
    const q=rot?new T.Quaternion().setFromEuler(new T.Euler(...rot)):null
    const p=new T.Vector3()
    this.patch(cols,rows,true,(u,v)=>{
      const s=PI*(v-.5),k=cos(s)
      p.set(sin(s)*radii[0],k*cos(TAU*u)*radii[1],k*sin(TAU*u)*radii[2])
      if(q)p.applyQuaternion(q)
      return [p.x+pos[0],p.y+pos[1],p.z+pos[2],hue]
    })
    return this
  }
  // Section rows along X are [x,y,z,ry,rz]. For Y use
  // [y,z,x,rz,rx], and for Z [z,x,y,rx,ry]. Increase the first
  // coordinate from row to row for outward-facing normals.
  loft(axis,rows,hue,cols=18,steps=3,modify){
    const m=rows.length-1,table=Array.from({length:m*steps+1},(_,j)=>section(rows,j/steps))
    return this.patch(cols,steps*m,true,(u,v)=>{
      const [a,b,c,r,s]=table[Math.round(v*m*steps)]
      const y=b+max(.00004,r)*cos(u*TAU),z=c+max(.00004,s)*sin(u*TAU)
      const p=axis==='x'?[a,y,z]:axis==='y'?[z,a,y]:[y,z,a]
      p.push(hue,1)
      if(modify)modify(p,u,v)
      return p
    },rows[0][0]>rows[m][0])
  }
  // A tapered tube along a series of [x,y,z,radius] rings. Transport
  // the first tangent along the path to avoid twists around sharp bends.
  tube(rows,hue,cols=8,steps=2){
    const n=(rows.length-1)*steps
    const path=Array.from({length:n+1},(_,i)=>section(rows,i/steps))
    const u=new T.Vector3(),v=new T.Vector3(),dir=new T.Vector3()
    const frames=path.map((p,i)=>{
      const a=path[max(i-1,0)],b=path[min(i+1,n)]
      dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize()
      if(!i)u.set(Math.abs(dir.y)>.9?1:0,Math.abs(dir.y)>.9?0:1,0)
      v.crossVectors(dir,u).normalize()
      u.crossVectors(v,dir).normalize()
      return [p,u.clone(),v.clone()]
    })
    return this.patch(cols,n,true,(s,t)=>{
      const [[x,y,z,r],a,b]=frames[Math.round(n*t)]
      const c=cos(s*TAU)*r,d=sin(s*TAU)*r
      return [x+c*a.x+d*b.x,y+c*a.y+d*b.y,z+c*a.z+d*b.z,hue]
    })
  }
  geometry(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3))
    if(this.st)g.setAttribute('uv',new T.Float32BufferAttribute(this.st,2))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
  add(parent,material,x,y,z){
    return mesh(parent,this.geometry(),material,x,y,z)
  }
}
