import {rng,TAU} from './route.js'

// One small mesh per habit. Heights are normalised, then independently
// scaled and rotated at the stand. Cones, branch fans and the hook of
// each tip are geometry, individual needles live in the foliage atlas.
export function pineModel(type) {
  const r=rng(71+type*35945)
  const pine=type===1, old=type===3
  const pos=[],tex=[],index=[],shade=[],far=[],chord=[],finish=[],target=[]
  function vert(x,y,z,u,v,light,tip,kind){
    chord.push(0,0,0,0);finish.push(0,0);target.push(pos.length/3)
    pos.push(x,y,z);tex.push(u,v);shade.push(light,tip,kind)
    return pos.length/3-1
  }
  // Collapse whole edges onto retained vertices. Moving the texture
  // coordinates along with them preserves the outline of each spray.
  function join(k,to){
    target[k]=to
    for(let i=0;i<3;i++)chord[4*k+i]=pos[3*to+i]-pos[3*k+i]
    const axis=shade[k*3+2]>0?1:0
    chord[4*k+3]=tex[2*to+axis]-tex[2*k+axis]
    for(let i=0;i<2;i++)finish[2*k+i]=shade[3*to+i]-shade[3*k+i]
  }
  const lean=pine?.023:old?-.042:.011
  function spine(t){return [lean*(t*t+.081*Math.sin(t*10)),t,.01*Math.sin((t+.47)*7)*t]}
  // Keep the bark at roughly its scanned aspect. Duplicate each course
  // across the seam in the atlas, taper toward the leader and flare the
  // trunk into the main roots. The cross-section has shallow lengthwise ribs.
  const rings=[-.085,-.012,.014,.052,.128,.207,.289,.369,.448,.536,.627,.734,.852,.989]
  const n=12
  const size=old?.0158:pine?.0108:.0121
  for(let j=0;j<rings.length-1;j++){
    for(let q=0;q<=1;q++){
      const t=rings[j+q]
      const [x,y,z]=spine(Math.max(0,t))
      for(let i=0;i<=n;i++){
        const a=TAU*i/n
        const furrows=.061*Math.cos(3*a+t*5.1+type)+.037*Math.sin(5*a-t*4.1)
        const flare=Math.exp(-Math.max(0,t-.002)*37)*(.315+.273*Math.sin(5*a-.137*type))
        const rad=size*(1.-.964*t)*(1.+furrows+flare)
        const k=vert(x+Math.cos(a)*rad,t,z+Math.sin(a)*rad,
          .506+.486*i/n,.009+.48*q,.286+.68*t,0,0)
        if(i&&i%3===0){
          join(k-2,k-3)
          join(k-1,k)
        }
        if(!q||!i)continue
        index.push(k,k-n-2,k-1,k,k-n-1,k-n-2)
        if(i%3===0)far.push(k,k-n-4,k-3,k,k-n-1,k-n-4)
      }
    }
  }
  // Share the exact trunk and bough tips across both distances. At
  // small screen sizes the internal sections and bare twigs disappear.
  // The lower limbs die back in the interior of the forest.
  const start=pine?.19:old?.16:type===0?.15:.17
  const whorls=pine?16:old?18:19
  const width=pine?.206:old?.228:type===0?.214:.22
  const turn=r()*TAU
  const broken=pine?10:old?8:4
  // Snags and the bare joints below the live crown. A short remnant may
  // still carry a fork, with the end bending down under the snow load.
  const dry=rng(771+type*947)
  function spur(a,b,c,thickness,angle,age){
    const nx=Math.sin(angle)*.54,nz=-Math.cos(angle)*.54
    let i=0
    for(const point of [a,b,c]){
      const w=thickness*[1,.576,.094][i]
      for(const sign of [-1,1]){
        const [x,y,z]=point
        const k=vert(x+sign*nx*w,y+sign*w,z+sign*nz*w,.64+sign*.024,.013+i*.102,.358+.65*age+.107*i,0,-.65)
        if(sign===1)join(k,k-1)
        if(i&&sign===1)index.push(k,k-1,k-2,k-2,k-1,k-3)
      }
      i++
    }
  }
  for(let l=-broken;l<=whorls;l++){
    const gap=l<0
    const count=gap?2+Math.floor(r()*3):Math.floor(r()*3.1+5.3)
    const s=l/whorls
    const age=r()
    const loss=(old?.166:pine?.206:.123)+.121*(1-s)*age
    const radial=.771+.417*r()
    for(let j=0;j<count;j++){
      if(!gap&&l<whorls&&r()<loss)continue
      const t=gap?start*(1.+(l+r())/broken):start+(.977-start)*(s+1.28*(r()-.5)/whorls)
      if(t<.042)continue
      const [x,y,z]=spine(t)
      const tr=turn+TAU*j/count+l*2.43+.68*(r()-.5)
      const dx=Math.cos(tr),dz=Math.sin(tr)
      // A single side loses a few adjacent boughs instead of thinning
      // each successive ring by exactly the same fraction.
      const lee=Math.cos(tr-turn+2.1*s)
      const scar=lee>.41&&Math.abs(s-.27)<.149
      if(gap||scar){
        const size=(.008+.094*dry()**2.26)*Math.min(1.,.43+2*t)
        const fork=.36+.325*dry(),sway=dry()-.5
        const pitch=.319-.83*dry()
        const limb=(u,d,b)=>[x+size*(dx*u-dz*d),y+size*b,z+size*(dz*u+dx*d)]
        const joint=limb(fork,0,pitch*fork)
        const end=limb(1.,sway*.39,pitch+.274*(dry()-.5))
        spur([x,t,z],joint,end,.0009+.018*size,tr,t)
        if(size>.031){
          const by=limb(.74,.16,pitch*.76-.19)
          spur(joint,by,limb(.98,.14+dry()*.42,pitch-.36-.26*dry()),.00077,tr+.73,t)
        }
        continue
      }
      const reach=radial*(.72+.57*r())*(1.+.161*Math.sin(tr+type*3.13))
      // Give the Alborz stands a rounded deciduous crown rather than a
      // narrow triangular alpine-conifer silhouette.
      const crown=Math.pow(Math.max(.015,1.-Math.pow((s-.55)/.56,2)),.62)
      const extent=width*reach*crown+.011
      const lift=pine?-.309+.445*r()+.266*s:-.432+.446*s+.477*r()
      const sag=(.058+r()*.171)*extent
      const length=extent*(.87+r()*.32)
      const hang=r()*.78-.39
      const sun=.66+r()*.43
      const species=pine?1:old?(r()>.291?2:1):type===0&&r()<.69?2:0
      const pack=[species%2*.5,species<2?1:.5]
      function branch(Q,side,bank,scale,relief){
        const drop=Q*(Q-1)*3.57*sag+Q*lift*extent
        const breadth=side*scale*length
        const wd=Math.cos(bank)*breadth
        const along=Q*length
        return [x+dx*along-dz*wd,y+drop+Math.sin(bank)*breadth+relief,z+dz*along+dx*wd]
      }
      // Bare central branch is visible up through the needle clusters.
      if(l<=whorls*.69){
        for(let i=0;i<3;i++){
          const progress=i*.35
          for(const side of [-1,1]){
            const v=branch(progress,side,1.33,.016*(1.-progress*.857),0)
            const k=vert(...v,.74+side*.073,.017+i*.217,.18+.39*t+.214*progress,0,0)
            if(side===1)join(k,k-1)
            if(i>0&&side===1)index.push(k,k-1,k-2,k-2,k-1,k-3)
          }
        }
      }
      // Two curved surfaces per bough, rolled in opposing directions. The
      // crown is porous between whorls even against a bright sky.
      const yaw=.717*dry()-.31
      const droop=s>.71?.182*dry():.114-.629*dry()
      for(let side=0;side<2;side++){
        const bank=hang+(side?.581+1.183*age:0)
        const spread=(side?.281:.369)+.197*r()
        const offset=(side?.167:.02)+.148*age
        for(let v=0;v<=3;v++){
          const h=v/3
          for(const edge of [-1,1]){
            const q=h*(1.-offset-side*.078)+offset
            // Alternate a drooping skirt and a shorter upward shoot.
            // Avoid paired flat fans in the silhouette.
            const bend=bank+.468*h*side
            const vs=branch(q,edge,bend,spread,droop*h*h*side*length)
            vs[0]-=dz*yaw*side*h*length
            vs[2]+=dx*yaw*side*h*length
            const u=pack[0]+.25+edge*.244
            const vv=pack[1]-.005-.49*h
            const light=(.17+.71*q+.24*t)*sun
            const k=vert(...vs,u,vv,light,v===3?1:q,pine?2:old?3:1)
            if(v&&edge===1)index.push(k,k-1,k-2,k-2,k-1,k-3)
            if(v===3){
              join(k-4,k-6)
              join(k-2,k)
              if(edge===1)far.push(k,k-1,k-6,k-6,k-1,k-7)
            }
          }
        }
      }
    }
  }
  return {pos,tex,index,shade,far,chord,finish,target}
}
