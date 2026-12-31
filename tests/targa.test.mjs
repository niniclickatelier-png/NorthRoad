import {test} from 'node:test'
import {readFile} from 'node:fs/promises'
import {webGLCar} from '../tools/compact-model.mjs'
import assert from 'node:assert/strict'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer'
import {Box3,Euler,Matrix4,Vector3,Ray} from 'three'
import {rear,wing} from '../src/rearview.js'
import dimensions from '../src/coachwork.json' with {type:'json'}
import {across,up as lampUp,scale as lampScale} from '../src/headlamp.js'
import {gripLimit,wheelAngle} from '../src/steering.js'

await MeshoptDecoder.ready
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
const model=(await io.read('public/models/targa.glb')).getRoot()
const node=name=>model.listNodes().find(n=>n.getName()===name)
function vertices(name){
  const part=node(name)
  const basis=new Matrix4().fromArray(part.getWorldMatrix())
  const primitive=part.getMesh().listPrimitives()[0]
  const xyz=primitive.getAttribute('POSITION'),st=primitive.getAttribute('TEXCOORD_0')
  return Array.from({length:xyz.getCount()},(_,i)=>({
    p:new Vector3().fromArray(xyz.getElement(i,[])).applyMatrix4(basis),
    uv:st.getElement(i,[])
  }))
}
const bounds=name=>new Box3().setFromPoints(vertices(name).map(v=>v.p))

function verifyFaces(model){
  // Meshopt can round both sides of a tiny feature to the same point.
  // Run on the decoded file and include trim, gasket ends and glass.
  const u=new Vector3(),v=new Vector3(),sum=new Vector3()
  for(const part of model.listNodes()){
    if(!part.getMesh())continue
    const matrix=new Matrix4().fromArray(part.getWorldMatrix())
    for(const mesh of part.getMesh().listPrimitives()){
      const position=mesh.getAttribute('POSITION'),normal=mesh.getAttribute('NORMAL')
      const index=mesh.getIndices().getArray()
      const p=[],n=[]
      for(let i=0;i<position.getCount();i++){
        const direction=new Vector3().fromArray(normal.getElement(i,[]))
        assert.ok(direction.length()>.995)
        p.push(new Vector3().fromArray(position.getElement(i,[])).applyMatrix4(matrix).multiplyScalar(1000))
        n.push(direction.transformDirection(matrix))
      }
      for(let i=0;i<index.length;i+=3){
        const a=index[i],b=index[i+1],c=index[i+2]
        const face=u.subVectors(p[b],p[a]).cross(v.subVectors(p[c],p[a]))
        if(!(face.lengthSq()>1e-20&&face.dot(sum.addVectors(n[a],n[b]).add(n[c]))>0)){
          assert.fail('Empty or folded face '+i/3+' on '+part.getName()+' near '+p[a].toArray()+' mm')
        }
      }
    }
  }
}
test('Packing preserves the winding and area of every face, including the small castings',()=>verifyFaces(model))

test('WebGL trim preserves named moving parts, pivots and triangle winding in a smaller body',async()=>{
  const bytes=await webGLCar(await readFile('public/models/targa.glb'))
  const compact=(await io.readBinary(bytes)).getRoot()
  assert.ok(bytes.byteLength<2_000_000)
  const parts=root=>root.listNodes().map(n=>[n.getName(),n.getTranslation()]).sort()
  assert.deepEqual(parts(compact),parts(model))
  const triangles=compact.listMeshes().flatMap(m=>m.listPrimitives())
    .reduce((sum,part)=>sum+part.getIndices().getCount()/3,0)
  assert.ok(triangles>80000&&triangles<140000)
  verifyFaces(compact)
})

test('The bonnet emblem reads upright to an observer in front of the car',()=>{
  const badge=vertices('shell_badge')
  const corner=(x,y)=>badge.find(v=>Math.abs(v.uv[0]-x)<.001&&Math.abs(v.uv[1]-y)<.001).p
  // flipY is off on the horn and bonnet textures.
  assert.ok(corner(0,0).x>corner(1,0).x)
  assert.ok(corner(0,0).y>corner(0,1).y)
  assert.ok(corner(0,0).z>corner(0,1).z)
})
test('The reflection plane clears the curved windscreen and sits ahead of its camera',()=>{
  const frame=bounds('mirrorGlass_mirror')
  const points=vertices('shell_windows').map(v=>v.p).filter(p=>p.z<-.1&&
    p.x>=frame.min.x-.02&&p.x<=frame.max.x+.02&&p.y>=frame.min.y-.013&&p.y<=frame.max.y+.013)
  assert.ok(points.length>20)
  assert.ok(Math.max(...points.map(p=>p.z))<frame.min.z-.014)
  assert.ok(frame.max.z<rear.eye[2])
})
test('Wheel hubs and tyres retain their registration with the four suspension pivots',()=>{
  for(const side of [-1,1])for(const axle of [-1,1]){
    const tyre=bounds('wheel'+(side<0?'L':'R')+(axle<0?'F':'B')+'_tread')
    const hub=tyre.getCenter(new Vector3())
    assert.ok(hub.distanceTo(new Vector3(side*(axle<0?.687:.6775),.320,axle*1.134))<.001)
    assert.ok(tyre.min.y<.001&&tyre.min.y>-.008)
    assert.ok(Math.abs(tyre.max.x-tyre.min.x-.196)<.004)
  }
})
test('All four stamped sidewalls face outwards and have an unobstructed view of the sky',()=>{
  for(const corner of ['LF','LB','RF','RB']){
    const side=corner[0]==='L'?-1:1
    const part=node('wheel'+corner+'_sidewall')
    const prim=part.getMesh().listPrimitives()[0]
    const normal=prim.getAttribute('NORMAL'),baked=prim.getAttribute('COLOR_0')
    const basis=new Matrix4().fromArray(part.getWorldMatrix())
    const n=new Vector3()
    let sky=0
    for(let i=0;i<normal.getCount();i++){
      n.fromArray(normal.getElement(i,[])).transformDirection(basis)
      assert.ok(n.x*side>.95,'inverted bead at '+corner)
      sky+=baked.getElement(i,[])[0]
    }
    assert.ok(sky/normal.getCount()>.75,'dark sidewall at '+corner)
  }
})

test('The five recessed nuts on each wheel lie on the 130 mm bolt circle',()=>{
  for(const corner of ['LF','LB','RF','RB']){
    const name='wheel'+corner
    const hub=bounds(name+'_tread').getCenter(new Vector3())
    const side=corner[0]==='L'?-1:1
    // The centres are the frontmost tips of the caps. The cast
    // disc and the shallow embossing closer to the hub are separate.
    const caps=vertices(name+'_disc').map(v=>v.p.sub(hub))
      .filter(p=>p.x*side>.0655&&Math.hypot(p.y,p.z)>.045)
    const tips=caps.filter(p=>Math.abs(Math.hypot(p.y,p.z)-.065)<.0003)
    const angles=[]
    for(const p of tips){
      const angle=Math.atan2(p.z,p.y)
      if(angles.every(a=>Math.cos(a-angle)<.999))angles.push(angle)
    }
    assert.equal(angles.length,5,corner)
    angles.sort((a,b)=>a-b)
    for(let i=1;i<5;i++)assert.ok(Math.abs(angles[i]-angles[i-1]-2*Math.PI/5)<.008)
  }
})

test('The rear window seal clears the shoulder on both sides from the steel hoop aft',()=>{
  const deck=probe('shell_ivory'),rubber=probe('shell_rubber')
  const down=new Vector3(0,-1,0)
  const windows=vertices('shell_windows')
  // Sample just inside the connecting strip so the first hit is the
  // painted deck itself. The gasket must bridge it all the way round.
  const rim=windows.filter(({p,uv})=>uv[1]>.999&&p.z>.748)
  assert.ok(rim.length>=80)
  for(const {p} of rim){
    const eye=new Vector3(p.x,p.y+.05,p.z-.002)
    const gap=deck(eye,down)-.05
    assert.ok(gap>.003&&gap<.014,'Rear window seat at '+p.x+', '+p.z)
    assert.ok(rubber(eye,down)<.043,'Missing seal at '+p.x+', '+p.z)
  }
  const pane=windows.map(v=>v.p)
  for(const side of [-1,1]){
    const glass=pane.filter(p=>p.x*side>.65&&p.z>.748&&p.z<1.075)
    assert.ok(glass.length>50)
    for(const p of glass){
      // Lower bound along the crown measured at the rear glass spline.
      const minimum=.86+Math.max(0,p.z-.76)*.08
      assert.ok(p.y>minimum,'buried glass at '+p.z)
    }
  }
})

test('Each brake caliper lies inside its rim on an independent upright',()=>{
  for(const s of [-1,1])for(const d of [-1,1]){
    const corner=(s<0?'L':'R')+(d<0?'F':'B')
    const hub=bounds('wheel'+corner+'_tread').getCenter(new Vector3())
    const carrier='upright'+corner
    const caliper=carrier+'_disc'
    assert.equal(node(caliper).getParentNode(),node(carrier))
    assert.notEqual(node(carrier).getParentNode(),node('wheel'+corner))
    for(const {p} of vertices(caliper)){
      const v=p.sub(hub)
      assert.ok(Math.abs(v.x)<.041)
      assert.ok(Math.hypot(v.y,v.z)<.167)
      assert.ok(v.z>.074)
    }
  }
})
test('The pressed wings clear the lower bumper returns',()=>{
  const panel=vertices('shell_ivory')
  for(const s of [-1,1])for(const d of [-1,1]){
    const wing=panel.filter(({p})=>p.x*s>.685&&p.z*d>1.503&&p.z*d<1.677)
    assert.ok(wing.length>60)
    assert.ok(Math.min(...wing.map(({p})=>p.y))>.243)
  }
})

// Trace the finished, quantised shell. A small gap behind an arch can
// admit an ivory highlight without changing any part's outer bounds.
function probe(name){
  const points=vertices(name).map(v=>v.p)
  const idx=node(name).getMesh().listPrimitives()[0].getIndices().getArray()
  const ray=new Ray(),hit=new Vector3()
  return (eye,dir)=>{
    ray.set(eye,dir)
    let distance=Infinity
    for(let k=0;k<idx.length;k+=3){
      if(!ray.intersectTriangle(points[idx[k]],points[idx[k+1]],points[idx[k+2]],false,hit))continue
      distance=Math.min(distance,eye.distanceTo(hit))
    }
    return distance
  }
}

test('The 1969 long body and its chrome guards retain their dimensions',()=>{
  const body=bounds('shell_ivory'),guards=bounds('shell_chrome')
  // The door mirror, cabin hardware and rack are outside these datums.
  assert.ok(Math.abs(body.max.x-.805)<.0003&&Math.abs(body.min.x+.805)<.0003)
  assert.ok(Math.abs(guards.max.z-guards.min.z-4.163)<.0004)
  const {wheelbase}=dimensions
  assert.equal(wheelbase,2.268)
  assert.ok(Math.abs(-guards.min.z-wheelbase/2-.898)<.0003)
  assert.ok(Math.abs(guards.max.z-wheelbase/2-.997)<.0003)
})

test('The wing crowns, arch lips and deck follow the long-hood sections',()=>{
  const body=probe('shell_ivory')
  const down=new Vector3(0,-1,0),up=new Vector3(0,1,0)
  for(const [x,z,y] of [[0,-1.8,.598],[0,-1.36,.787],[0,-.88,.866],
      [.622,-1.61,.789],[.637,-1.3,.816],[.68,.433,.855],
      [.642,1.172,.873],[0,1.42,.972],[0,1.831,.772],[0,2.035,.632]]){
    const h=1.5-body(new Vector3(x,1.5,z),down)
    assert.ok(Math.abs(y-h)<.006,'Section height '+h+' at '+x+', '+z)
  }
  // Look along the lamp crown. A dip here breaks the long reflection
  // even if the crest and lamp register correctly at their endpoints.
  for(const side of [-1,1]){
    let previous=.780
    for(let i=0;i<=11;i++){
      const origin=new Vector3(side*.621,1.5,-1.677+i*.01)
      const y=origin.y-body(origin,down)
      assert.ok(y>previous&&y<.795,'Reversed crown at '+origin.z)
      previous=y
    }
  }
  for(const side of [-1,1])for(const [x,z] of [[.793,-1.134],[.801,1.134]]){
    const h=body(new Vector3(side*x,0,z),up)
    assert.ok(Math.abs(h-.660)<.004,'Arch crown at '+z)
  }
})

test('Rake and wrap survive packing, including the shoulders of the backlight',()=>{
  const glass=probe('shell_windows')
  for(const [x,y,front,rear] of [[0,1.136,-.341,1.087],[0,1.025,-.501,1.324],
                                [.576,1.035,-.312,.994],[.622,.940,-.393,.942]]){
    for(const s of [-1,1]){
      const a=glass(new Vector3(x*s,y,-3),new Vector3(0,0,1))-3
      const b=3-glass(new Vector3(x*s,y,3),new Vector3(0,0,-1))
      assert.ok(Math.abs(a-front)<.005&&Math.abs(b-rear)<.007,'Glass at '+x+', '+y)
    }
  }
  // Check the actual leading edge of the hoop against the panel, not
  // just elevations. The old grids disagreed laterally between samples.
  const band=vertices('shell_steel')
  for(const s of [-1,1]){
    const front=new Vector3(s*.678,.862,.550)
    const rear=new Vector3(s*.673,.865,.756)
    for(const foot of [front,rear]){
      assert.ok(band.some(({p})=>p.distanceTo(foot)<.00015),'Hoop foot at '+foot.z)
    }
  }
  const hoop=band.filter(({p})=>p.y>1.205&&p.z>.60&&p.z<.65)
  const edge=vertices('panel_top').filter(({p,uv})=>p.z>.6&&uv[1]>.999&&p.y>1.21)
  assert.ok(edge.length>=61)
  for(const {p} of edge)assert.ok(hoop.some(t=>t.p.distanceTo(p)<.00015),'Roof joint '+p.x)
})

test('All four rubber rack feet bear on the fixed windscreen or hoop with the top off',()=>{
  const down=new Vector3(0,-1,0)
  const metal=probe('shell_steel'),frame=probe('shell_ivory')
  assert.equal(dimensions.rackFeet.length,2)
  for(const side of [-1,1])for(const {x,y,z} of dimensions.rackFeet){
    const support=z<0?frame:metal
    const gap=support(new Vector3(side*x,y+.05,z),down)-.05
    assert.ok(gap>0&&gap<.0125,'Rack mount off its support at '+z)
  }
})

test('Both quarterlights are flat and meet the door windows on straight dividers',()=>{
  const windows=vertices('shell_windows')
  for(const sign of [-1,1]){
    const foot=new Vector3(sign*.690,.863,-.092)
    const axis=new Vector3(-sign*.125,.346,.110)
    const depth=new Vector3(sign*.0025,0,.316)
    const normal=axis.clone().cross(depth).normalize()
    const pane=windows.filter(({p})=>p.x*sign>.55&&p.z>-.41&&p.y>=.862&&
      p.z<=-.092+(p.y-.863)*.110/.346+.0001&&Math.abs(normal.dot(p.clone().sub(foot)))<.0002)
    assert.ok(pane.length>=104,'Incomplete planar quarterlight')
    for(let i=0;i<=20;i++){
      const target=foot.clone().addScaledVector(axis,i/20)
      assert.ok(pane.some(({p})=>target.distanceTo(p)<.0001),'Bent divider at '+i)
    }
  }
})

test('The driver sees the entire door mirror through the quarterlight',()=>{
  const eye=new Vector3(-.322,1.126,.257)
  const road=new Vector3(...wing.aim).sub(new Vector3(...wing.eye)).normalize()
  const incident=wing.face.clone().sub(eye).normalize()
  assert.ok(incident.clone().reflect(wing.normal).angleTo(road)<.018)
  const u=new Vector3(0,1,0).cross(wing.normal).normalize(),v=wing.normal.clone().cross(u)
  const glass=probe('shell_windows')
  const opaque=['ivory','rubber','chrome','steel','rim','leather'].map(n=>probe('shell_'+n))
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8
    const point=wing.face.clone().addScaledVector(u,.048*Math.cos(a)).addScaledVector(v,.048*Math.sin(a))
    const ray=point.clone().sub(eye).normalize()
    assert.ok(glass(eye,ray)<eye.distanceTo(point))
    for(const hit of opaque)assert.ok(hit(eye,ray)>eye.distanceTo(point)-.0002,'Obstructed mirror at '+i)
  }
})

// Enclose the rotating tread in a stack of circular frusta. For each
// triangle at least one tangent plane must separate it from that volume.
// Testing individual vertices misses large triangles crossing the wheel.
test('Both wheelhouses clear the swept tyre at the steering limits under compression',()=>{
  const shell=['ivory','black'].map(name=>{
    name='shell_'+name
    const primitive=node(name).getMesh().listPrimitives()[0]
    return {name,points:vertices(name).map(v=>v.p),index:primitive.getIndices().getArray()}
  })
  for(const side of [-1,1])for(const end of [-1,1]){
    const part='wheel'+(side<0?'L':'R')+(end<0?'F':'B')+'_tread'
    const hub=bounds(part).getCenter(new Vector3())
    const tyre=vertices(part).map(({p})=>p.sub(hub))
    const support=[0,.08,.18,.42,.92,1.8,4.5,10].map(k=>({
      k,limit:Math.max(...tyre.map(p=>Math.hypot(p.y,p.z)+k*Math.abs(p.x)))+.001*Math.hypot(1,k)
    }))
    const halfWidth=Math.max(...tyre.map(p=>Math.abs(p.x)))+.001
    for(const {name,points,index} of shell){
      const triangles=[]
      for(let i=0;i<index.length;i+=3){
        const a=points[index[i]],b=points[index[i+1]],c=points[index[i+2]]
        if(Math.min(a.y,b.y,c.y)>.79||Math.max(side*a.x,side*b.x,side*c.x)<.48)continue
        if(Math.min(a.z,b.z,c.z)>hub.z+.46||Math.max(a.z,b.z,c.z)<hub.z-.46)continue
        triangles.push(index[i],index[i+1],index[i+2])
      }
      // Combine the suspension target limits with 18 mm of upward travel.
      for(const [steer,roll,dive] of [[0,0,0],[-1,.032,end<0?.023:.014],[1,.032,end<0?.023:.014],[0,0,end<0?.023:.014]]){
        const attitude=new Euler(end*dive,0,-side*roll)
        const turn=new Euler(0,end<0?-wheelAngle(steer*gripLimit,hub.x):0,0)
        const origin=hub.clone()
        if(roll)origin.y+=.018
        const q=[]
        for(const idx of triangles)q[idx]??=points[idx].clone().applyEuler(attitude).sub(origin).applyEuler(turn)
        for(let i=0;i<triangles.length;i+=3){
          const a=q[triangles[i]],b=q[triangles[i+1]],c=q[triangles[i+2]]
          const x=Math.max(0,Math.min(a.x,b.x,c.x),-Math.max(a.x,b.x,c.x))
          if(x>halfWidth)continue
          const y=a.y+b.y+c.y,z=a.z+b.z+c.z
          const length=Math.hypot(y,z) || 1
          const ha=(y*a.y+z*a.z)/length,hb=(y*b.y+z*b.z)/length,hc=(y*c.y+z*c.z)/length
          if(!support.some(({k,limit})=>
            Math.min(ha+k*a.x,hb+k*b.x,hc+k*c.x)>limit||
            Math.min(ha-k*a.x,hb-k*b.x,hc-k*c.x)>limit)){
            assert.fail(part+' and '+name+' near '+a.toArray()+' lock '+steer+' roll '+roll+' dive '+dive)
          }
        }
      }
    }
  }
})

test('The ribbed sump and exhaust stay below the valance and clear of the road',()=>{
  const metal=probe('shell_disc'),up=new Vector3(0,1,0)
  for(const x of [-.485,-.231,0,.231,.485]){
    const h=metal(new Vector3(x,0,1.762),up)
    assert.ok(h>.253&&h<.264,'Missing or misplaced silencer at '+x)
  }
  for(const x of [-.105,.105]){
    const h=metal(new Vector3(x,0,1.583),up)
    assert.ok(h>.14&&h<.17,'The cooling fins should show below the exhaust')
  }
  for(const {p} of vertices('shell_disc')){
    if(p.z>1.32)assert.ok(p.y>.135)
  }
})

test('The deck lid line rounds both shoulders without a break',()=>{
  const points=vertices('shell_shut')
  const triangles=node('shell_shut').getMesh().listPrimitives()[0].getIndices().getArray()
  const neighbours=new Map()
  for(let i=0;i<triangles.length;i+=3){
    for(let t=0;t<3;t++){
      const a=triangles[i+t],b=triangles[i+(t+1)%3]
      if(!neighbours.has(a))neighbours.set(a,[])
      neighbours.get(a).push(b)
    }
  }
  const start=points.findIndex(({p})=>Math.abs(p.x)<.012&&p.z>1.476&&p.z<1.482&&p.y>.94)
  assert.ok(start>=0)
  const reached=new Set([start])
  for(const i of reached)for(const j of neighbours.get(i))reached.add(j)
  for(const side of [-1,1]){
    assert.ok([...reached].some(i=>{
      const {p}=points[i]
      return p.z>2.013&&Math.abs(p.x*side-.456)<.002&&p.y<.604
    }))
  }
})

test('The lower windscreen sits in its seal across both outer corners of the cowl',()=>{
  const deck=probe('shell_ivory'),rubber=probe('shell_rubber')
  const down=new Vector3(0,-1,0)
  const feet=vertices('shell_windows').filter(({p,uv})=>
    uv[1]<.001&&p.z<-.54&&p.y>.84&&Math.abs(p.x)<.652)
  assert.ok(feet.length>=45)
  for(const {p} of feet){
    const eye=new Vector3(p.x,p.y+.05,p.z)
    const gap=deck(eye,down)-.05
    assert.ok(gap>.003&&gap<.011,'Scuttle out of register at '+p.x)
    assert.ok(rubber(eye,down)<.046,'Unsealed glass at '+p.x)
  }
})

test('The painted scuttle stays below the speaker backing and both demister outlets',()=>{
  const metal=probe('shell_ivory'),down=new Vector3(0,-1,0)
  const clearance=(x,y,z)=>{
    const gap=metal(new Vector3(x,y+.05,z),down)-.05
    assert.ok(gap>.001,'Scuttle clearance '+gap+' at '+x+', '+z)
  }
  for(let i=0;i<=8;i++)for(let j=0;j<=6;j++){
    clearance(.099+.031*(i-4),.905,-.529+.022*(j-3))
  }
  for(const side of [-1,1])for(let i=0;i<=6;i++)for(let j=-1;j<=1;j++){
    clearance(side*(.409+.036*(i-3)),.902,-.553+.018*j)
  }
})

test('The engine grille preserves the louvre pitch, camber and five support flags',()=>{
  const supports=new Set(),bars=new Set(),ends=new Set()
  const {centre,pitch,height:h,camber:b}=dimensions.grille
  assert.equal(pitch,.016)
  for(const {p:{x,y,z},uv} of vertices('shell_grilleSilver')){
    if(z<1.44)continue
    const dz=z-centre
    if(uv[1]===1){
      const side=Math.round(x/.2)
      assert.ok(Math.abs(x-.2*side)<.0031,'support registration')
      supports.add(side)
    }else{
      const row=Math.round(dz/pitch)
      const top=h[0]+dz*(h[1]+dz*(h[2]+h[3]*dz))-(b[0]+dz*(b[1]+b[2]*dz))*x*x
      assert.equal(uv[1],0)
      assert.ok(Math.abs(dz-row*pitch)<.0024,'16 mm pitch')
      if(Math.abs(x)<.44){
        assert.ok(Math.abs(y-top)<.0032,'slat lies off the engine lid')
      }else{
        assert.ok(y<top+.0032&&y>top-.012,'invalid return on the slat')
        if(y<top-.006)ends.add(Math.sign(x)*(row+7))
      }
      bars.add(row)
    }
  }
  assert.equal(ends.size,26)
  assert.equal(supports.size,5)
  assert.deepEqual([...bars].sort((a,b)=>a-b),Array.from({length:13},(_,i)=>i-6))
})

test('The rolled lip joins the wheelhouse with no daylight behind either axle',()=>{
  const liner=probe('shell_black')
  for(const s of [-1,1])for(const axle of [-1.134,1.134]){
    // From within the wheelhouse, look just past the back edge of its
    // liner at the former gap between the arch and the inboard wall.
    for(const z of [-.175,-.126,-.06,0.,.073,.128,.176]){
      const upper=.343+.36*Math.sqrt(1-(z/.356)**2)
      for(const height of [upper-.003,upper-.022]){
        const eye=new Vector3(s*.626,height,axle+z)
        const d=liner(eye,new Vector3(-s,0,0))
        assert.ok(d<.117,'Unsealed arch at '+(z+axle))
      }
    }
  }
})

test('The fuel flap shut line stays exposed as the left wing turns down',()=>{
  const wing=probe('shell_ivory'),line=probe('shell_shut')
  const down=new Vector3(0,-1,0)
  // Clockwise stations in plan, mm. The outboard edge used to vanish
  // inside the skin even though the top half remained clearly visible.
  for(const [x,z] of [[703,722],[724,727],[740,744],[748,772],[751,809],[748,846],[740,874],[724,891],
    [703,896],[682,891],[666,874],[658,846],[655,809],[658,772],[666,744],[682,727]]){
    const eye=new Vector3(-x/1000,1,-z/1000)
    const edge=wing(eye,down)-line(eye,down)
    assert.ok(edge>.0005&&edge<.005,'Fuel flap gap '+edge+' at '+x+', '+z)
  }
})

test('The driver mirror rests on a gasket compressed into the door skin',()=>{
  const door=probe('shell_ivory')
  const inward=new Vector3(1,0,0)
  const sections=Array.from({length:8},()=>[])
  for(const {p} of vertices('shell_rubber')){
    if(p.x>-.706||p.z<-.508||p.z>-.38||p.y<.8||p.y>.851)continue
    const eye=new Vector3(-.877,p.y,p.z)
    const edge=door(eye,inward)-eye.distanceTo(p)
    const angle=Math.atan2((p.z+.445)/.058,(p.y-.829)/.016)
    sections[Math.floor(4*angle/Math.PI+8)%8].push(edge)
  }
  for(const gaps of sections){
    assert.ok(gaps.length>5)
    assert.ok(Math.min(...gaps)<-.001,'Rubber skirt floats above the door')
    assert.ok(Math.max(...gaps)>.002&&Math.max(...gaps)<.011,'Incorrect gasket depth')
  }
})
test('The headlamp pressing and rear lens return share edges and normals with the wings',()=>{
  const panel=node('shell_ivory'),mesh=panel.getMesh().listPrimitives()[0]
  const position=mesh.getAttribute('POSITION'),normal=mesh.getAttribute('NORMAL')
  const basis=new Matrix4().fromArray(panel.getWorldMatrix())
  const idx=mesh.getIndices().getArray()
  // A UV split can duplicate a vertex. Identify it by its other attributes
  // so a gap or a change of tangent fails even after mesh optimisation.
  const seams=Array.from({length:4},()=>new Map())
  const marked=new Map(),p=new Vector3()
  for(let i=0;i<position.getCount();i++){
    const raw=position.getElement(i,[])
    p.fromArray(raw).applyMatrix4(basis)
    const x=Math.abs(p.x)
    const nose=Math.abs(p.z+1.565)<.00012&&x>.455&&x<.765&&p.y>.547&&p.y<.800
    const tail=Math.abs(p.z-2.062+.049*(x/.468)**2)<.00012&&x>.458&&x<.507&&p.y>.594&&p.y<.609
    if(!nose&&!tail)continue
    const seam=seams[(tail?2:0)+(p.x>0?1:0)]
    marked.set(i,{seam,key:[...raw,...normal.getElement(i,[])].join()})
  }
  for(let i=0;i<idx.length;i+=3)for(let k=0;k<3;k++){
    const a=marked.get(idx[i+k]),b=marked.get(idx[i+(k+1)%3])
    if(!a||!b||a.seam!==b.seam||a.key===b.key)continue
    const pair=[a.key,b.key].sort().join(' ')
    a.seam.set(pair,(a.seam.get(pair)||0)+(a.key<b.key?1:-1))
  }
  for(const seam of seams){
    assert.ok(seam.size>=12)
    for(const winding of seam.values())assert.equal(winding,0)
  }
})
test('Lens and bowl share the bucket projection for both headlights',()=>{
  const {centre,radii}=dimensions.headlamp
  assert.deepEqual(radii,[.122,.135])
  assert.equal(centre[0]*2,1.233)
  for(const name of ['shell_headlamp','shell_bowl']){
    const points=vertices(name)
    for(const side of [-1,1]){
      const reflect=p=>new Vector3(p[0]*side,p[1],p[2])
      const seat=reflect(centre),right=reflect(across),up=reflect(lampUp)
      let error=0,reach=0
      for(const {p,uv} of points){
        if(p.x*side<0)continue
        const offset=p.clone().sub(seat)
        const u=offset.dot(right)/lampScale[0],v=offset.dot(up)/lampScale[1]
        reach=Math.max(reach,Math.hypot(u,v))
        error=Math.max(error,Math.hypot(u-(uv[0]-.5)*.212,v-(uv[1]-.5)*.212))
      }
      assert.ok(reach>.105)
      assert.ok(error<.0001,`${name} projection off by ${error*1000} mm`)
    }
  }
})
test('The curved shield follows the bonnet without being buried in it',()=>{
  const panel=probe('shell_ivory')
  const normal=new Vector3(0,1,-.58).normalize()
  const inward=normal.clone().negate()
  for(const {p} of vertices('shell_badge')){
    const gap=panel(p.clone().addScaledVector(normal,.012),inward)-.012
    assert.ok(gap>.0008&&gap<.004,'Badge offset '+gap)
  }
})

test('The steel return reaches the forward edge of both rear indicators',()=>{
  const panel=probe('shell_ivory')
  const edge=vertices('shell_amber').filter(({p,uv})=>p.z>1.7&&uv[0]>.999)
  assert.equal(edge.length,26)
  for(const {p} of edge){
    const side=Math.sign(p.x)
    // Probe just inside the rubber bead and across the former triangular
    // gap. The first return behind the lens itself is 16 mm inboard.
    for(const dz of [.004,.014]){
      const eye=new Vector3(side,p.y,p.z-dz)
      const x=1-panel(eye,new Vector3(-side,0,0))
      assert.ok(x>Math.abs(p.x)-.003&&x<Math.abs(p.x)+.013,'Rear lens at '+p.toArray())
    }
  }
})

test('The wings meet the bezels all around two open lamp buckets',()=>{
  const sheet=probe('shell_ivory')
  for(const side of [-1,1]){
    const orient=([x,y,z])=>new Vector3(side*x,y,z)
    const c=orient(dimensions.headlamp.centre)
    const axis=orient(dimensions.headlamp.axis).normalize()
    const inward=axis.clone().negate()
    for(let i=0;i<72;i++){
      const t=i*Math.PI/36
      const arm=orient(across).multiplyScalar(lampScale[0]*Math.cos(t))
        .addScaledVector(orient(lampUp),lampScale[1]*Math.sin(t))
      const depth=r=>.15-sheet(c.clone().addScaledVector(axis,.15).addScaledVector(arm,r),inward)
      assert.ok(depth(.109)<-.052,'Paint in reflector at '+i)
      const land=depth(.1305)
      assert.ok(land>-.043&&land<.015,'Open or proud lamp lip at '+i+' by '+land)
    }
  }
})

test('Slim quarter returns and upright horn grilles clear the bumper',()=>{
  for(const [part,height] of [['chrome',40.8],['rubber',17.6]]){
    const all=vertices('shell_'+part)
    for(const side of [-1,1])for(const end of [-1,1]){
      const points=all.map(v=>v.p).filter(p=>p.x*side>.744&&p.z*end>1.55&&p.z*end<1.61&&Math.abs(p.y-(end<0?.368:.443))<.025)
      const box=new Box3().setFromPoints(points)
      const dy=box.getSize(new Vector3()).y*1000
      assert.ok(Math.abs(dy-height)<1.6,`${part} band is ${dy.toFixed(1)} mm`)
    }
  }
  const grille=vertices('shell_grille')
  for(const side of [-1,1]){
    const corners=grille.map(v=>v.p).filter(p=>p.z<-1.93&&p.x*side>.37&&p.x*side<.396)
    const box=new Box3().setFromPoints(corners)
    assert.ok(box.min.y>.426&&box.max.y>.492&&box.max.y-box.min.y>.064)
  }
})
test('The removable panel is separate from the hoop, glass and luggage mounts',()=>{
  assert.ok(node('panel').listChildren().every(n=>!/(windows|steel|mirror)/.test(n.getName())))
  const roof=bounds('panel_top')
  assert.ok(Math.abs(roof.max.y-1.32)<.0003&&Math.abs(roof.min.y-1.184)<.001)
  assert.ok(node('shell_windows').getParentNode()===node('shell'))
  // The quarterlight stays on the door. There must be no permanent
  // frame across the top of the winding glass with the roof off.
  const rubber=vertices('shell_rubber'),channel=vertices('panel_rubber'),glass=vertices('shell_windows')
  for(const s of [-1,1]){
    const overDoor=({p})=>p.x*s>.53&&p.y>1.17&&p.z>.054&&p.z<.56
    assert.equal(rubber.filter(overDoor).length,0)
    const top=glass.filter(overDoor)
    const seal=channel.filter(overDoor)
    assert.ok(top.length>50&&seal.length>90)
    for(const {p} of top)assert.ok(seal.some(q=>q.p.distanceTo(p)<.035),'Unseated door glass')
    assert.ok(rubber.some(({p})=>p.x*s>.54&&p.y>1.2&&Math.abs(p.z)<.012),'Missing vent frame')
  }
})

test('The open Targa carrier rests on paint, clears the engine grille and leaves the horizon visible in the mirror',async()=>{
  const {deckCarrier,deckFeet}=await import('../src/deck.js')
  const {MeshStandardMaterial,PerspectiveCamera}=await import('three')
  const rail=new MeshStandardMaterial(),brass=new MeshStandardMaterial()
  const deck=deckCarrier({rail,brass})
  deck.updateMatrixWorld()
  const paint=probe('shell_ivory'),toRack=deck.matrixWorld.clone().invert()
  assert.equal(deckFeet.length,4)
  for(const {centre,normal} of deckFeet){
    const n=new Vector3(...normal).normalize()
    const start=new Vector3(...centre).addScaledVector(n,.03)
    assert.ok(Math.abs(paint(start,n.negate())-.03)<.0006)
  }
  const grille=new Box3()
  for(const {p} of vertices('shell_grilleSilver'))if(p.z>1.44)grille.expandByPoint(p.applyMatrix4(toRack))
  assert.ok(grille.max.y<-.04)
  const mirror=new PerspectiveCamera(rear.fov,rear.w/rear.h,rear.near,50)
  mirror.position.fromArray(rear.eye)
  mirror.lookAt(...rear.aim)
  mirror.updateMatrixWorld()
  const point=new Vector3(),profile=new Box3(),straps=new Set(),materials=new Set()
  const supports=new Set()
  let top=-Infinity,triangles=0
  deck.traverse(o=>{
    if(!o.isMesh)return
    materials.add(o.material)
    const p=o.geometry.attributes.position
    triangles+=(o.geometry.index?.count??p.count)/3
    for(let i=0;i<p.count;i++){
      point.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld)
      top=Math.max(top,point.clone().project(mirror).y)
      point.applyMatrix4(toRack)
      profile.expandByPoint(point)
      // Each leg must enter the straight side of the perimeter rail
      // before its rounded return, including the two rearward feet.
      const x=Math.abs(point.x),z=Math.abs(point.z-.014)
      if(o.material===rail&&point.y<-.011&&point.y>-.024&&Math.abs(x-.464)<.011&&z>.14&&z<.19){
        supports.add(Math.sign(point.x)+'/'+Math.sign(point.z))
      }
      if(Math.abs(point.x)<.45)assert.ok(point.y>grille.max.y+.019)
      if(o.material.name==='Saddle leather'&&point.y>.144){
        if(Math.abs(point.x)<.2)straps.add('cross')
        if(Math.abs(point.z)>.1)straps.add(Math.sign(point.x))
      }
    }
  })
  assert.equal(supports.size,4,'disconnected rack foot')
  assert.ok(top<-.055,'case obstructs rearward view')
  assert.deepEqual(straps,new Set([-1,1,'cross']))
  assert.ok(profile.max.y>.145&&profile.max.y<.17)
  assert.ok(profile.max.x<.54&&profile.min.x>-.54)
  assert.ok(materials.has(rail)&&materials.has(brass))
  assert.ok(materials.size<=7&&triangles<50000)
})
