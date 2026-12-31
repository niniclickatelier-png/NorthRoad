import {route,section,noise,smooth} from './route.js'
import {normals} from './normals.js'
import {extent} from './extent.js'

// The height and normals of up to 63,000 posts belong on the terrain
// worker. Only the arch, fixtures and materials need the scene graph.
export function boreRoof(s0,s1){
  // The land closes over the arch and returns below the surrounding terrain
  // behind the wing walls. A second surface leaves space to drive underneath.
  const rows=2*(s1-s0),columns=207
  const roof={p:[],uv:[],idx:[],state:[],ao:[]}
  for(let j=0;j<=rows;j++){
    const s=s0+.063+j*(s1-s0-.126)/rows,r=route(s)
    const depth=Math.min(s-s0,s1-s)
    const face=s<.5*(s0+s1)?1:-1
    const land=r.coast>.3?1:-1
    for(let i=0;i<columns;i++){
      const u=i-(columns-1)/2
      const x=u*(.311+.0032*Math.abs(u)),a=Math.abs(x),k=roof.p.length/3
      const cut=section(r,x)
      const flake=noise(.31*x+.081*s,.35*s-.17*x)
      const ridge=noise(.053*s-.103*x,.083*x)
      const coarse=noise(x*.037,s*.031)
      const dip=land*x
      const rise=smooth(.34,10.5+coarse*8+ridge*9-dip*.125,depth)
      const toe=7.42-.683*Math.max(0,a-5.08)
      // Rise into the hillside beyond both wings. The centre of a saddle
      // is lower than the neighbouring strata, never a cone over the bore.
      const head=9.66+12*coarse+6*ridge+2.24*flake+a*.373+dip*.352
      const notch=3.7*(noise(s*.16,x*.21)-.51)
      const bench=3.8*smooth(.38,.63,ridge+flake*.19)
      const apron=smooth(9.93,13.76,a)
      const mound=toe*(1.-apron)+(cut.y-r.h-4.92)*apron
      const cover=mound*(1.-rise)+rise*(head+notch+bench)
      const outer=smooth(34,64.6,a)
      const y=r.h+cover*(1-outer)+(cut.y-r.h-8.7)*outer
      // Offset the exposed shelves along the tunnel axis. Keep the first
      // metre flush with the coping and tuck the sides into the abutments.
      const ridgeZ=noise((x+.14*cover)*.451,.334*cover+.2*x)
      const joint=noise(x*.19+s*.029,.61*cover)
      const shove=smooth(1.,7.,depth)*smooth(29,15,depth)*(1-outer)
      const shift=shove*(1.8*(flake-.5)+3.5*(ridge-.5)+1.14*(ridgeZ-.5)+1.28*(joint-.5))
      roof.p.push(r.x+x+shift*.41,y,-s+face*shift)
      roof.uv.push(14+a,s)
      roof.state.push(1,0,r.snow,0)
      roof.ao.push(.63+.37*ridgeZ)
      if(i&&j)roof.idx.push(k-columns-1,k-columns,k-1,k-1,k-columns,k)
    }
  }
  for(let key in roof)roof[key]=key==='idx'?new Uint16Array(roof[key]):new Float32Array(roof[key])
  roof.veil=new Uint8Array(4*roof.ao.length)
  roof.n=normals(roof)
  roof.bounds=extent(roof.p)
  return roof
}
