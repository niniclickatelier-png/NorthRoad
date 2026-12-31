// All ground strips use one of three regular grids. Preserve exact tile
// perimeter vertices at every resolution. On the first and final rows a
// fan stitches the dense edge to the decimated interior.
import * as T from 'three/webgpu'
import {TILE} from './route.js'
import {primeGeometry} from './gpu.js'
const layouts=new Map()

export function setBounds(geo,values){
  if(!values)return
  const box=new T.Box3(new T.Vector3().fromArray(values),new T.Vector3().fromArray(values,3))
  geo.boundingBox=box
  geo.boundingSphere=new T.Sphere(box.getCenter(new T.Vector3()),values[6])
}

export function levels({p,idx,uv}){
  if(layouts.has(p.length))return layouts.get(p.length)
  let cols=1
  while(uv[2*cols+1]===uv[1])cols++
  const last=p.length/(3*cols)-1
  const lod=[{start:0,count:idx.length,rows:last,perRow:(cols-1)*6}]
  const extra=[]
  for(const [pitch,across] of [[1.85,.582],[4.32,1.19],[8.25,2.39]]){
    const step=Math.max(1,Math.round(pitch*last/TILE))
    const start=extra.length
    const xs=[0]
    for(let j=1;j<cols-1;j++){
      const at=uv[2*j],dist=at-uv[2*xs[xs.length-1]]
      if(Math.abs(at)<6||dist>=across||Math.abs(at)>33&&dist>=across*.67)xs.push(j)
    }
    xs.push(cols-1)
    for(let row=0;row<last;row+=step){
      const next=Math.min(last,row+step)
      for(let col=1;col<xs.length;col++){
        const x=xs[col-1],y=xs[col]
        const a=row*cols+x,b=row*cols+y,c=next*cols+x,d=next*cols+y
        if(row===0){
          for(let j=a;j<b;j++)extra.push(j,j+1,c)
        }else extra.push(a,b,c)
        if(next===last){
          for(let j=c;j<d;j++)extra.push(b,j+1,j)
        }else extra.push(b,d,c)
      }
    }
    lod.push({start:idx.length+start,count:extra.length-start})
  }
  const index=new Uint16Array(idx.length+extra.length)
  index.set(idx)
  index.set(extra,idx.length)
  const layout={lod,index}
  layouts.set(p.length,layout)
  return layout
}

export function terrainLayer(mesh,buf){
  const layout=levels(buf)
  const {lod,index}=layout
  const geo=mesh.geometry
  // A tile owns its culled GPU output, but all tiles of this shape
  // start from exactly the same read-only CPU topology.
  geo.userData.shadowIndices=index.subarray(0,lod[0].count)
  geo.userData.cells=buf.cells
  geo.setIndex(new T.StorageBufferAttribute(layout.initial??=new Uint32Array(index),1))
  mesh.name='Valley floor'
  geo.userData.lod=lod
  if(!geo.boundingBox)geo.computeBoundingBox()
  return mesh
}

// At cruise the leading strip spends about nine seconds outside the
// draw range. Upload one attribute per exposure during that interval.
// A seek or a late worker reply can still use the usual first draw path.
export function stageTerrain(renderer,grids){
  function* upload({ground,road}){
    yield* primeGeometry(renderer,ground.geometry,false)
    grids.prepare(ground)
    yield
    yield* primeGeometry(renderer,road.geometry)
  }
  let current,steps
  return (next,complete=false)=>{
    if(next!==current){
      current=next
      steps=next?upload(next):null
    }
    while(steps){
      if(steps.next().done)steps=null
      if(!complete)break
    }
  }
}

export function groundView(corridor){
  const vp=new T.Matrix4(),frustum=new T.Frustum(),eye=new T.Vector3(),box=new T.Box3()
  return function clip(camera,target,grids,work){
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(vp,T.WebGPUCoordinateSystem,true)
    camera.getWorldPosition(eye)
    const secondary=target?.isCubeRenderTarget||target?.isPlanar
    for(const {ground,group} of corridor.values()){
      if(!group.visible)continue
      const geo=ground.geometry
      box.copy(geo.boundingBox).translate(group.position)
      ground.visible=frustum.intersectsBox(box)
      if(!ground.visible)continue
      const distance=Math.abs(group.position.z-TILE*.5-eye.z)-TILE*.5
      const tier=secondary?(distance<14?1:distance<168?2:3):(distance<530-115*work?0:distance<906-125*work?1:distance<1410-137*work?2:3)
      grids.submit(ground,group.position.z,tier)
    }
  }
}

// The raw CSM path shares the full ground index buffer with the primary
// lens. Consecutive rows are longitudinal, so clipping against the light
// volume retains every potentially contributing triangle, including at
// either end of the tile. No decimation is needed for the close shadow.
export function lightRange(fine,highZ,bounds){
  const scale=fine.rows/TILE
  const first=Math.max(0,Math.floor((highZ-bounds.max.z)*scale)-1)
  const last=Math.min(fine.rows,Math.ceil((highZ-bounds.min.z)*scale)+1)
  return {start:first*fine.perRow,count:Math.max(0,last-first)*fine.perRow}
}
