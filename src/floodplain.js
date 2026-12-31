import {BLOCK,U,V,UNITS,ridgeLines} from './mountain-grid.js'
import {LENGTH,TILE,mod,rng,smooth,noise,route} from './route.js'

const dx=21600/(3072*UNITS),dz=LENGTH/(6144*UNITS)
const x0=-10800,z0=-8100

export function atDelta(id){
  const d=mod(id*TILE,LENGTH)
  return d>=9180&&d<10620
}

// Only these few blocks can overlap the upper delta. Give the scenery
// worker the same survey the main camera sees, without a second download.
export function deltaBlocks(data){
  return surveyBlocks(data,1220,3150,9180,10620)
}
export function surveyBlocks(data,left,right,start,end){
  const rows=[]
  for(let i=0;i<data.length;i+=BLOCK){
    const x=x0+dx*data[i],z=z0+dz*data[i+1],step=data[i+2]
    if(x+step*U*dx>left&&x<right&&z+step*V*dz>start&&z<end)rows.push(i)
  }
  const buf=new Uint16Array(rows.length*BLOCK)
  for(let j=0;j<rows.length;j++)buf.set(data.subarray(rows[j],rows[j]+BLOCK),j*BLOCK)
  return buf
}

// The height of a triangulated bar differs from a bilinear height by
// up to metres on a cut bank. Index the quadtree by its smallest leaf.
export function deltaSurface(data){
  const cells=new Map(),split=ridgeLines(data)
  for(let i=0;i<data.length;i+=BLOCK){
    const x=data[i]/U,z=data[i+1]/V,step=data[i+2]
    for(let k=0;k<step;k++)for(let j=0;j<step;j++)cells.set(x+j+512*(z+k),i)
  }
  return function height(east,s){
    const x=(east-x0)/dx,z=(mod(s,LENGTH)-z0)/dz
    const i=cells.get(Math.floor(x/U)+512*Math.floor(z/V))
    if(i===undefined)return -Infinity
    const u=(x-data[i])/data[i+2],v=(z-data[i+1])/data[i+2],a=Math.floor(u),b=Math.floor(v)
    const join=data[i+3]
    // Skip the single row in which boundary triangles can collapse
    // onto their neighbours. Only the continuous road surface is safe.
    if((!a&&join&4)||(a===U-1&&join&8)||(!b&&join&1)||(b===V-1&&join&2))return -Infinity
    const k=i+4+a+b*(U+1)
    const A=data[k],B=data[k+1],C=data[k+U+1],D=data[k+U+2]
    const t=u-a,r=v-b
    let h
    if(split[i/BLOCK*V+b]&(1<<a)){
      h=t>r?A+(B-A)*t+(D-B)*r:A+(C-A)*r+(D-C)*t
    }else{
      h=t+r<1?A+(B-A)*t+(C-A)*r:D+(C-D)*(1-t)+(B-D)*(1-r)
    }
    return h/16.-128.
  }
}

// Old gravel bars carry patches of low scrub. Block fields and a few
// water-polished erratics mark the young, bare shoals between them.
// Both the roadside bank and the survey can reach above the lake here.
export function foreshore(id,base,footing,delta,blocks,scrub,shrubs,marks){
  if(!atDelta(id)||!delta)return
  const start=id*TILE,draw=rng(Math.imul(418541,id+128))
  for(let i=0;i<1264;i++){
    const s=start+draw()*TILE,r=route(s)
    const reach=smooth(9470.,9950.,r.d)
    const amount=smooth(9180.,9350.,r.d)*smooth(10620.,10416.,r.d)
    const a=16+(157+412*reach)*draw()**1.52
    const q=footing(s,a)
    const height=Math.max(q.y,delta(q.x,s))-4.1
    if(height<-.78||height>38.4)continue
    const line=noise(q.x*.0137+s*.0072,.0086*s)
    const zone=noise(.039*q.x-.0187*s,.0228*s+.037*q.x)
    const fold=noise(q.x*.0068+s*.0049,.028*s)
    const lush=.469*line+.269*zone+.262*fold
    const stable=smooth(.73,4.7,height)
    const field=smooth(.31,.68,lush)*stable
    const edge=smooth(-.61,.33,height)*smooth(5.3,1.47,height)
    const crown=draw()<.696*field+.195*stable
    if(draw()>amount*(crown?.897:.222+.262*zone+.365*edge)*(1.-.52*smooth(22.,38.,height)))continue
    const length=(1.1+draw()**1.3*9.)*(.86+.77*field)
    const angle=(zone-.48)*1.43-.36
    const size=crown?(.56+1.39*draw()**1.47)*(.756+field):.398+draw()**2.1*(2.44+.88*edge)
    const count=1+Math.floor(crown?length*(.87+field):draw()**1.63*(7.+3.*edge))
    for(let k=0;k<count;k++){
      const dist=k?(draw()+draw()-1)*length:0
      const t=s+dist,off=a+dist*angle+(draw()+draw()-1)*length*.532
      if(t<start||t>=start+TILE||off<13.9)continue
      const p=footing(t,off)
      const floor=Math.max(p.y,delta(p.x,t))
      const h=k?size*(.342+.821*draw()**1.74)*(1.-.536*Math.abs(dist)/length):size
      const w=1.047+draw()*.913,spin=draw()
      if(crown){
        if(floor<4.77)continue
        if(off<53&&h>.73){
          scrub.push(p.x,floor-.224*h,base-t,h,w,spin*6.283)
        }
        shrubs.push(p.x,floor-.301*h,base-t,h*w*1.764,h*1.38,6,spin,.454+.41*line)
      }else if(floor+h*.51>4.13&&h>.213){
        const shape=4+Math.floor(4*draw())
        const patina=(.243+.556*draw())*(.66+.34*stable)
        blocks.push(shape,p.x,floor-h*.42,base-t,w*h,h,(1.16+draw()*.94)*h,angle+spin*1.8,(draw()-.5)*.56,patina)
        if(off<42)marks.push(off,t-start,h*w*.78,.89)
      }
    }
  }
}
