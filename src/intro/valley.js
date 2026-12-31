import {Batch,stride,surface as M,cross,normalize,sub} from './mesh.js'
import {alpine,foothill,spur,roll,dice,unproject,road,roadside} from './bend.js'

export const waterHeight=-18.416
const {sin,cos,PI,round}=Math
const palettes={
  3:[0x3e77bb,0x2b599c,0x3f5d72,0x80c14c,0x00836c,0x9294ab,0x18d2d7],
  4:[0x91a5b4,0x78809a,0x957b72,0xbdae71,0x43735c,0x8c8792,0x1ba4bc],
  5:[0x677f9c,0x485c72,0x856d5f,0xb2a15e,0x37593a,0x848087,0x31959a],
  6:[0x617697,0x465267,0x6d685e,0xae955e,0x324431,0x928d87,0x79aca6]
}
function tint(color,f){
  const c=k=>Math.min(255,round(f*((color>>k)&255)))
  return c(16)*65536+c(8)*256+c(0)
}

// Draw each ridge through measured image-space summits, then fold the
// lower rows towards the water to give it a three-dimensional relief.
function crags(b,points,layer,epoch){
  const snow=layer===0,near=layer===2
  const density=epoch<=4?1:epoch===5?3:6
  const dist=[1360,834,391][layer],colour=palettes[epoch][layer]
  const rock=layer===2?M.stone:M.rock
  const crags=[]
  for(let i=0;i<points.length-1;i++){
    const [x,y]=points[i],[X,Y]=points[i+1]
    for(let j=0;j<density;j++){
      const r=j/density
      crags.push([x+(X-x)*r,y+(Y-y)*r+(j?dice(i*19+j)-.5:0)*.017])
    }
  }
  crags.push(points[points.length-1])
  let previous
  for(const [i,[x,y]] of crags.entries()){
    const z=dice(i+164*layer)
    const d=dist*(.943+.095*z)
    const cap=Math.min(.413,Math.max(y+.005,.248+(z-.5)*.089))
    const bank=near?.465:.425
    const shelf=snow?cap:y+(bank-y)*.21
    const rows=[unproject(x,y,d)]
    const folds=density+1
    const incline=near?-.105:-.078+.077*Math.cos(21*x)+.03*Math.sin(43*x)
    for(let j=0;j<folds;j++){
      const f=j/folds
      const height=shelf+(bank-shelf)*f
      const shift=(height-y)*(incline*2.18+.033*(z-.5)+.14*Math.sin(x*69+f))
      const uneven=.036*(dice(i+j*18)-.5)+.026*Math.sin(5*f+26*x)
      const depth=d*(.93-.47*f+uneven)
      rows.push(unproject(x+shift,height+uneven*.34,depth))
    }
    const bottom=unproject(x+incline*(bank-y),bank,d*.53)
    rows.push([bottom[0],waterHeight-24,bottom[2]])
    if(previous){
      for(let j=0;j<rows.length-1;j++){
        const k=i*179+j*7
        const ice=snow&&j===0&&Math.min(y,crags[i-1][1])<.217
        const tone=ice?0xf8faff:colour
        const mat=ice?M.snow:rock
        const variation=epoch===3?.083:.132
        const wash=seed=>tint(tone,1+variation*(dice(seed)-.49))
        b.tri(wash(k),mat,previous[j+1],rows[j+1],previous[j])
        b.tri(wash(k+1),mat,rows[j+1],rows[j],previous[j])
      }
    }
    previous=rows
  }
}

function* survey(b,atlas,epoch){
  const data=new DataView(atlas)
  let base=0
  if(epoch===6)base=8+12*data.getUint32(0,true)+2*data.getUint32(4,true)
  const count=data.getUint32(base,true),indices=data.getUint32(base+4,true)
  const offset=base+8+count*12
  for(let i=0;i<indices;i++){
    if(i&&i%6144===0)yield
    const j=base+8+12*data.getUint16(offset+2*i,true)
    const d=Math.exp(data.getUint16(j+4,true)/(128000*.046))
    const p=[data.getInt16(j,true)*d/18900,data.getInt16(j+2,true)*d/18900,-d]
    const n=[data.getInt8(j+6)/127,data.getInt8(j+7)/127,data.getInt8(j+8)/127]
    b.vertex(p,n,data.getUint8(j+11)*0x010101,M.range,[data.getUint8(j+9)/255,data.getUint8(j+10)/255])
  }
}
// Keep the moving trunks, tussock and stones rooted in the same
// shoulder as it rolls up into the moraine. Also used on the lake side.
const lip=4.188
function slope(s,x){
  const d=Math.max(0,Math.abs(x)-lip)
  if(x>0)return -d*(.092+.0061*d+.00076*d*d)
  const wave=.044*sin(s*.48+d*.61)+.062*cos(s*.127-d*.18)+.1*cos(.093*s)
  return d*(.127+.963*(1-Math.exp(-d*.024))+.051*cos(.057*s))+
    Math.min(17,d)*wave*Math.min(d*.167,1)
}
const verge=(s,x)=>road(s,x,slope(s,x))
const cuts=[-104,-87,-76,-66,-56,-48,-42,-36,-31,-27,-23,-20,-17,-15,-13,-11.8,-10.6,
  -9.4,-8.4,-7.5,-6.7,-5.9,-5.25,-4.8,-lip,lip,4.9,5.9,7.4,8.5,10,11.7,13.2,15,17,20,23,26,31]
function moraine(b,s,last){
  const next=cuts.map(x=>{
    const du=sub(verge(s,x+.1),verge(s,x-.1))
    const dv=sub(verge(s+.2,x),verge(s-.2,x))
    const n=normalize(cross(du,dv))
    const k=Math.abs(x)-lip
    const col=x<0?.68+.19*cos(s*.09+.37*k)+.11*cos(s*.37-.5*k):.75
    return [verge(s,x),n,tint(0xffffff,col),M.bank,[x,s]]
  })
  if(last)for(let i=1;i<next.length;i++){
    if(cuts[i]===lip)continue
    const a=last[i-1],c=last[i],d=next[i],e=next[i-1]
    b.vertex(...a);b.vertex(...c);b.vertex(...d)
    b.vertex(...a);b.vertex(...d);b.vertex(...e)
  }
  return next
}
export function* landscape(epoch,atlas){
  const b=new Batch()
  const [,,stone,grass,,seal,lake]=palettes[epoch]
  if(epoch>=5&&atlas)yield* survey(b,atlas,epoch)
  else{
    crags(b,alpine,0,epoch)
    crags(b,foothill,1,epoch)
    crags(b,spur,2,epoch)
  }
  b.quad(lake,M.water,[-550,waterHeight,43],[4140,waterHeight,43],[4140,waterHeight,-4030],[-550,waterHeight,-4030])
  // The same horizontal survey sections as the final road. Seal, paint
  // and gravel stay separate strips even on the untextured machine.
  const bands=[
    [-4.188,0xc9ba98,M.verge],[-3.5,seal,M.road],[-3.349,0xffffff,M.line],[-3.199,seal,M.road],
    [0,seal,M.road],[3.199,0xffffff,M.line],[3.349,seal,M.road],[3.5,0xc9ba98,M.verge],[4.188]
  ]
  let prior,bank,rows=0
  for(let s=-16;s<440;s+=s<60?(epoch===6?1:epoch===5?2:4):epoch>=5&&s<180?3:8){
    if(epoch>=5){
      if(rows++%12===0)yield
      bank=moraine(b,s,bank)
    }
    const offset=(x,y=0)=>road(s,x,y)
    const r=bands.map(([u])=>offset(u))
    const i=s+56
    const terrain=[
      offset(-77-dice(i)*19,46+18*dice(i*3)),
      offset(-32+8*dice(i*2),11+9*dice(i+4)),
      offset(-16-6*dice(i),3.8+dice(i+2)*5),
      offset(-10,1+dice(i+6)*.66),
      r[0],r[r.length-1],offset(7+dice(i+15),-.29),offset(14,-4-dice(i)*2),offset(26,-25)]
    if(prior){
      for(let k=0;k<bands.length-1;k++){
        b.quad(bands[k][1],bands[k][2],prior.r[k],prior.r[k+1],r[k+1],r[k])
      }
      if(epoch<5)for(let j=0;j<terrain.length-1;j++){
        if(j===4)continue
        const rock=j<2||j>=6
        const rough=rock?stone:grass,mat=rock?M.stone:M.grass
        const span=epoch===3?.095:.176
        b.tri(tint(rough,1-span*dice(i*43+j)),mat,prior.terrain[j],prior.terrain[j+1],terrain[j])
        b.tri(tint(rough,1-span*dice(i*43+j+9)),mat,terrain[j],prior.terrain[j+1],terrain[j+1])
      }
    }
    prior={r,terrain}
  }
  return b
}

// Each spray is a sloping fan. A pine uses several whorls with
// independent lengths and azimuths. The cutouts also write to the HD
// shadow map, down to the holes between the needles.
function fan(b,kind,col,p,turn,lean,w,h,tile,bank=0){
  const x=cos(turn),z=sin(turn)
  function corner(side,tip){
    const f=tip?lean:0,width=side*w*.5
    return [p[0]+x*f-z*width,p[1]+tip*h+side*bank,p[2]+z*f+x*width]
  }
  const u0=(tile%2)*.5+.003,v0=Math.floor(tile/2)*.5+.003
  const u1=u0+.494,v1=v0+.494
  b.quad(col,kind,corner(-1,0),corner(1,0),corner(1,1),corner(-1,1),[u0,v1],[u1,v1],[u1,v0],[u0,v0])
}
function pine(b,epoch,[x,y,z],h,id){
  const hd=epoch===6,tiers=hd?11:9
  const col=tint(hd?0x41502a:0x416336,.83+dice(id+498)*.39)
  const width=h*(.182+.061*dice(id*91))
  b.box(0x533727,M.wood,x,y+.412*h,z,.029*h,.886*h,.027*h,true)
  for(let k=0;k<tiers;k++){
    const t=k/tiers,n=hd?8:6,low=.14+.798*t
    for(let i=0;i<n;i++){
      const j=id*13+k*97+i*3
      const len=width*(1.11-.868*t)*(.67+.59*dice(j))
      const turn=.882*k+2*PI*(i+dice(j+8)*.37)/n
      const height=h*(low+.042*(dice(j-5)-.5))
      const lit=.74+t*.37+.41*dice(j-27)
      const tip=h*(.081+.094*t-.071*dice(j+4))
      const wide=len*(.884+.58*dice(j+181))
      fan(b,M.spray,tint(col,lit),[x,y+height,z],turn,len,wide,tip,i%2,len*(dice(j+45)-.5)*.54)
      if(k>0&&(hd||i%2===0)){
        const v=[x+cos(turn)*len*.061,y+height-.033*h,z+sin(turn)*len*.061]
        fan(b,M.spray,tint(col,lit*.84),v,turn+.23,len*.87,wide*.96,tip+.128*h,(i+1)%2,len*.31)
      }
    }
  }
  for(let i=0;i<4;i++)fan(b,M.spray,col,[x,y+.535*h,z],i*1.31,.023*h,.241*h,h*.46,i%2)
}
function alpineBush(b,p,r,id){
  const colour=tint(0x5a612a,.74+.45*dice(id*71))
  for(let i=0;i<9;i++){
    const k=id*29+i*117
    const turn=2.4*i+dice(k)*.71
    const d=r*(i<5?.882:.36)*(.7+.52*dice(k-13))
    const h=r*(i<5?.58:1)*(.73+.48*dice(k+16))
    fan(b,M.leaf,tint(colour,.77+.55*dice(k+14)),p,turn,d,r*1.31,h,2,r*(dice(k-5)-.5)*.44)
  }
}
function grass(b,p,r,id){
  const col=tint(0xcfb76e,.64+.57*dice(id*47))
  for(let i=0;i<3;i++){
    const angle=1.15*i+dice(id)*3.14
    fan(b,M.tuft,col,p,angle,r*.12,r*1.76,r*(.78+.46*dice(id-i)),3)
  }
}
function conifer(b,epoch,p,h,id){
  const [x,y,z]=p
  const sides=epoch<5?5:8,layers=epoch===3?1:epoch===4?3:epoch===5?6:10
  const green=tint(palettes[epoch][4],.75+dice(id+913)*.55)
  const trunk=h*.036
  b.box(0x64422b,M.wood,x,y+.21*h,z,trunk,h*.51,trunk,true)
  for(let i=0;i<layers;i++){
    const r=i/layers
    const radius=h*(.221-.175*r)
    function branch(j){
      const a=(j/sides+r*.5)*2*PI
      const bend=epoch===6?dice(j%sides*83+i*533+id):.5
      const size=radius*(.66+.68*bend)
      return [x+cos(a)*size,y+h*(.19+.718*r)+radius*(.42-bend)*.38,z+sin(a)*size]
    }
    const top=[x,y+h*(1-(1-r)*(1-1/layers)*.54),z]
    for(let j=0;j<sides;j++){
      const a=branch(j),d=branch(j+1)
      b.tri(tint(green,1+r*.52),M.fir,a,d,top)
      if(epoch===6){
        const k=i*7+id*611+j*3
        // A lower tier of irregular drooping sprays. No crossed tree
        // cards, the same triangles write to the HD sun map.
        const tip=[a[0]*1.24-x*.24,a[1]-.37*radius*dice(k),a[2]*1.24-z*.24]
        const twig=[(a[0]+x)*.5,top[1],(a[2]+z)*.5]
        b.tri(tint(green,1+dice(k)*.67),M.fir,tip,d,twig)
      }
    }
  }
}
function scree(b,p,r,seed,mat){
  const [x,y,z]=p
  const n=5
  const col=tint(0x70685e,.63+.63*dice(seed+4))
  const h=.31+dice(seed)*.44
  const top=[x+.16*r,y+h*r,z+r*.14]
  function point(j,edge){
    const a=2*PI*j/n
    const scale=r*(1-.35*edge)*(.66+.54*dice(seed+j%n+2))
    return [x+cos(a)*scale,y+r*(edge?(h*.85-.27*dice(seed+j%n+4)):-.53),z+sin(a)*scale*.83]
  }
  for(let j=0;j<n;j++){
    const a=point(j,true),c=point(j+1,true)
    b.tri(col,mat,a,c,top)
    b.quad(col,mat,point(j,false),point(j+1,false),c,a)
  }
}

// Moving objects use road station rather than elapsed world Z so the
// road remains registered across the transition from line-scroll to 3D.
export function passing(epoch,motion,foliage=true,b=new Batch(),anchor){
  b.reset()
  const reach=epoch>=5?218:146
  for(let i=0;i<24;i++){
    const z=roll(i*12-motion,288)-8
    // The two ends follow the bend independently (quad = ABC ACD).
    anchor?.(z,0,false,true)
    b.quad(0xfff9e9,M.line,road(z,-.073,.013),road(z,.073,.013),road(z+3.55,.073,.013),road(z+3.55,-.073,.013))
  }
  for(const {s,x,kind,h,id} of roadside(motion,reach)){
    anchor?.(s,x,kind==='pine'&&epoch>=5)
    const p=road(s,x)
    if(kind==='pine'){
      p[1]+=epoch>=5?slope(s,x)-.095:x>0?-.21:-.03
      if(epoch>=5&&foliage)pine(b,epoch,p,h,id)
      else conifer(b,epoch,p,h,id)
    }else{
      const [a,y,z]=p
      b.box(0xedeedc,M.line,a,y+.44,z,.11,1.02,.092,true)
      b.box(0xd94326,M.tail,a,y+.733,z,.114,.192,.097,true)
    }
  }
  if(epoch>=4){
    const n=epoch===6?220:epoch===5?96:34
    const step=133/n
    for(let j=0;j<n;j++){
      const id=j+Math.floor((motion-8)/step)
      const s=id*step-motion
      const sign=dice(id*31)<.69?-1:1
      const x=sign*(4.55+dice(id*17)*3.56)
      anchor?.(s,x,epoch>=5)
      const p=road(s,x)
      const r=.09+Math.pow(dice(id+14),3)*(sign<0?1.46:.64)
      p[1]+=epoch>=5?slope(s,x)-r*.126:sign<0?(Math.abs(x)-4.18)*.23:-(x-4.18)*.12
      if(foliage&&epoch===6&&dice(id*43)>.36)alpineBush(b,p,r,id)
      else scree(b,p,r,id,epoch>=5?M.boulder:M.stone)
    }
  }
  if(epoch===6&&foliage){
    const step=.171
    for(let j=0;j<465;j++){
      const id=j+Math.floor((motion-11)/step)
      const s=id*step-motion,sign=dice(id+53)<.72?-1:1
      const x=sign*(4.39+Math.pow(dice(id-613),1.46)*(sign<0?10:4.47))
      anchor?.(s,x,true)
      const p=verge(s,x)
      const r=.108+Math.pow(dice(id+91),1.44)*.54
      p[1]-=r*.081
      if(sign<0&&x< -8&&dice(id+73)>.65)alpineBush(b,p,r*1.645,id)
      else grass(b,p,r,id)
    }
  }
  return b
}

// Keep the roadside in GPU memory for a stretch of road. Even with a
// reused JS array, sending all the HD triangles across WebKit's process
// boundary cost ~50 MiB/s. Between renewals only the anchors move.
export function movingVerge(){
  const mesh=new Batch(),shifts=new Float32Array(1024*4)
  const anchors=[]
  let start,era,leaves,ids
  function anchor(s,x,onSlope,dash){
    const first=mesh.triangles*3
    const project=onSlope?verge:road
    anchors.push({s,x,project,p:project(s,x),first})
    if(dash)anchors.push({s:s+3.55,x,project,p:project(s+3.55,x),first:first+2,dash:true})
  }
  return {shifts,update(epoch,motion,foliage,upload){
    if(era!==epoch||leaves!==foliage||motion<start||motion-start>=16){
      era=epoch
      leaves=foliage
      start=motion
      anchors.length=0
      passing(epoch,start,foliage,mesh,anchor)
      if(anchors.length>=shifts.length/4)throw Error('Too many roadside anchors')
      const count=mesh.triangles*3
      if(!ids||ids.length<count)ids=new Uint16Array(mesh.data.length/stride)
      // Index zero is reserved for the static terrain and car.
      anchors.forEach(({first,dash},i)=>{
        ids.fill(i+1,first,anchors[i+1]?.first??count)
        if(dash)ids[first+1]=i
      })
      upload(mesh,ids.subarray(0,count))
    }
    const delta=motion-start
    for(let i=0;i<anchors.length;i++){
      const {s,x,project,p}=anchors[i]
      const next=project(s-delta,x)
      const offset=4*(i+1)
      for(let j=0;j<3;j++)shifts[offset+j]=next[j]-p[j]
    }
  }}
}
