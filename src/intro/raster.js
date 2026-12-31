import {inks} from './inks.js'
import {alpine,spur,foothill,roll,dice,roadside} from './bend.js'
import {framing} from './phosphor.js'
import {bitmap,sprite,pen} from './sprite.js'

// The small machine has a three-colour background palette per tile.
// The later raster board has a dedicated gradient DAC and two scrolling
// mountain planes. Build these at their actual pixel resolutions.
const dusk=['#462280','#7a2b91','#bd428d','#f66c78','#ff9a72','#ffc572','#ffe292']
function ramp(a,b,t){
  const r=parseInt(a.slice(1),16),s=parseInt(b.slice(1),16)
  const chan=n=>Math.round(((r>>n)&255)*(1-t)+((s>>n)&255)*t)
  return 'rgb('+chan(16)+','+chan(8)+','+chan(0)+')'
}
function scenery(w,h,eight){
  const extra=32,sky=bitmap(w+2*extra,h)
  const c=sky.getContext('2d'),{scale,u,v}=framing(w+2*extra,h)
  const ink=pen(c)
  const X=a=>Math.round(u(a)),Y=b=>Math.round(v(b))
  const unit=scale/288
  if(eight){
    ink.rect(inks.sky,0,0,w+extra*2,h)
    ink.rect(inks.air,0,Y(.25),w+2*extra,h)
    ink.rect(inks.ice,0,Y(.33),w+2*extra,h)
    for(const [s,t,r] of [[.48,.08,6],[.74,.085,10],[.88,.125,7],[.265,.08,5],[.978,.02,6]]){
      for(let i=0;i<7;i++){
        const y=Math.round((1-Math.abs(i-3)*.26)*r)
        ink.rect(inks.paper,X(s)+i*4,Y(t)-y,7,y)
      }
      ink.rect(inks.ice,X(s)+4,Y(t),20,2)
    }
  }else{
    for(let j=0;j<h;j++){
      const z=Math.max(0,Math.min(5.999,((j-h*.5)/scale+.625)*11.5))
      const band=Math.floor(z)
      ink.rect(ramp(dusk[band],dusk[band+1],z-band),0,j,w+2*extra,1)
    }
    // Bright clipped bands move behind the summit, like palette cycling.
    const r=scale*.121
    for(let j=-Math.floor(r);j<=r;j++){
      const l=Math.round(Math.sqrt(r*r-j*j))
      if(j>-.12*r&&j<.72*r&&roll(j,Math.max(5,7*unit))<1+(j/r+1)*unit)continue
      ink.rect(ramp('#fffdd0','#ff653f',.5+.5*j/r),X(.654)-l,Y(.153)+j,2*l,1)
    }
    for(let i=0;i<38;i++){
      const x=dice(i*8+2),y=dice(i*3)*.27
      if(x>.51&&x<.748)continue
      ink.rect(i%2?'#ffd28e':'#ff9779',X(x),Y(y),5+24*dice(i),1+2*unit*dice(i+7))
    }
  }
  const peak=(points,colors,snow,seed)=>{
    const a=points.map(([s,t])=>[X(s),Y(t)])
    ink.poly(colors[0],[a[0][0],h,...a.flat(),a[a.length-1][0],h])
    for(let j=0;j<a.length-1;j++){
      const [x,y]=a[j],[nx,ny]=a[j+1]
      const base=Y(.49)
      const w=nx-x
      const d=dice(seed+j)
      const lit=y<ny
      const dx=Math.round((.1+d)*w)
      const p1=lit?x:nx,p2=lit?y:ny
      const mid=(y+ny)*.5+scale*.044*d
      ink.poly(colors[lit?1:2],[x,y,nx,ny,nx-dx*.67,mid+scale*.063,x-dx*1.15,base,x-dx,base,x+w*.18-dx*.65,mid])
      if(!eight){
        ink.poly(d>.45?colors[3]:colors[0],[p1,p2,p1-w*.55,mid,p1+w*.24,mid+6,p1-w*.05,base-3,p1-dx*.9,mid+9])
        for(let i=0;i<11;i++){
          const t=dice(j*13+i),h1=mid+(base-mid)*t
          ink.rect(colors[i%3],x+roll(i*j,Math.max(1,w))-dx*t,h1,2+dice(i)*8,1)
        }
      }
      if(snow&&Math.min(y,ny)<Y(.235)){
        const reach=Math.max(3,(Y(.238)-Math.min(y,ny))*(.42+d*.39))
        const top=(x+nx)*.5
        ink.poly(lit?snow[0]:snow[1],[x,y,nx,ny,nx-.1*w,ny+reach*.33,top+1,Math.min(y,ny)+reach*.51,top-2,Math.max(y,ny)+reach,x+.12*w,y+.36*reach,x-w*.28,y+.48*reach])
        if(!eight)ink.poly(snow[2],[p1,p2,p1+w*.43,p2+reach*.26,p1-w*.2,p2+reach*.46,p1-w*.06,p2+reach*.19])
      }
    }
  }
  const snow=eight?[inks.paper,inks.ice]:['#fff4c9','#f4bfdf','#fffaec']
  peak(alpine,eight?[inks.peak,inks.air,'#305094']:['#9562b3','#e6779c','#663f9a','#fda6ad'],snow,41)
  peak(foothill,eight?[inks.ridge,inks.moraine,inks.shade]:['#633584','#a8539a','#482d80','#884899'],null,14)
  const slope=bitmap(w+extra*2,h)
  Object.assign(ink,pen(slope.getContext('2d')))
  peak(spur,eight?[inks.near,'#4058a4','#283878']:['#2a2058','#60418b','#3f296b','#93518a'],null,32)
  // Broken bands of trees make a distinct nearer silhouette in parallax.
  for(let i=0;i<128;i++){
    const a=.518-i*.0054,foot=Y(.469)-i*.14*unit
    const height=unit*(.9+9*dice(i))*(1+i*.008)
    const x=X(a)
    ink.poly(eight?'#105c64':'#241939',[x-height*.55,foot+2,x,foot-height,x+height*.55,foot+2])
    ink.rect(eight?'#105c64':'#241939',x,foot+2,Math.ceil(unit*4),h-foot)
  }
  return {sky,slope,extra}
}

function pine(eight,id){
  const a=bitmap(48,86),ink=pen(a.getContext('2d'))
  const shade=eight?inks.deep:'#201843',green=eight?inks.pine:'#265073',mint=eight?inks.sprig:'#46ba94'
  ink.rect(eight?'#482814':'#381333',21,42,7,44)
  ink.rect(eight?'#b66830':'#fb835c',26,42,2,42)
  const levels=eight?5:8
  for(let i=levels;i>=1;i--){
    const z=(i-1)/levels,y=3+z*56,w=8+z*17
    ink.poly(shade,[24,y,24+w,y+22,24-w,y+22])
    ink.poly(green,[24,y,24+w*.78,y+18,19,y+18])
    ink.poly(mint,[24,y,24+w*.64,y+15,24+w*.28,y+12,24+w*.1,y+16])
    if(eight)continue
    for(let k=0;k<21;k++){
      const s=k*3+i+id
      const x=24+(dice(s)-.5)*2*w
      const bottom=y+13+Math.abs(x-24)/w*6+dice(k*21+i)*6
      const light=x>24+3*dice(s*3)
      ink.poly(light?dice(s*11)>.65?'#edbe8c':mint:dice(s*12)>.55?green:shade,
        [x,bottom-6,x+4,bottom-3,x+7,bottom,x+1,bottom-1,x,bottom+2,x-2,bottom-1])
    }
  }
  return a
}

export function raster(w,h,eight){
  const {point,u,v,scale}=framing(w,h)
  const X=a=>Math.round(u(a)),Y=b=>Math.round(v(b))
  const {sky,slope,extra}=scenery(w,h,eight)
  const car=sprite(eight),trees=[0,1,2].map(i=>pine(eight,i))
  const {sin,round,max,floor}=Math
  const post=bitmap(8,43),sign=pen(post.getContext('2d'))
  sign.rect(eight?inks.near:'#312047',0,0,8,43)
  sign.rect('#faf3dc',0,0,6,40)
  sign.rect(eight?inks.case:'#ff453a',0,5,7,8)
  const grass=eight?[inks.grass,inks.field]:['#8c405f','#9e465f','#b3515e','#c95c60']
  const track=eight?[inks.tar,inks.tar]:['#483c68','#55496f']
  const stone=eight?[inks.stone,inks.ochre]:['#be7180','#cf8394']
  const strip=eight?inks.paper:'#ffe9c7'
  const lake=eight?inks.lake:'#0ec8d5'
  const line=[]
  const roadY=s=>point(s,0)[1]
  // Build the perspective table only once. One sprite row or texture
  // sample per output line, like an arcade board's line-scroll RAM.
  for(let j=max(0,round(roadY(260)));j<h;j++){
    let a=-7.19,b=260
    for(let i=0;i<18;i++) {
      const m=(a+b)*.5
      if(roadY(m)>j)a=m
      else b=m
    }
    const left=point(a,-3.25)[0],right=point(a,3.25)[0],mid=point(a,0)[0]
    const width=(right-left)/6.5
    const x=eight?round(mid*.5)*2:round(mid)
    const r=eight?round(width*1.62)*2:round(width*3.25)
    line.push({j,x,width,r,s:a})
  }
  return (c,t,motion)=>{
    c.imageSmoothingEnabled=false
    const {rect}=pen(c)
    const sweep=sin(t*.56)
    c.drawImage(sky,-extra+round(scale*.007*sweep),0)
    c.drawImage(slope,-extra+round(scale*.022*sweep),0)
    const level=Y(.408)
    rect(lake,X(.498),level,w,h)
    for(let i=0;i<105;i++){
      const x=roll(dice(i)*.69-motion*(.00025+.0016*dice(i)),.69)
      const y=dice(i*17)*.29
      if(x<.053-y)continue
      rect(i%4?eight?'#74dcfc':'#59ece3':strip,X(.506+x),level+y*scale,scale*(.002+(.041+y*.29)*dice(i+9)),1+y*scale*.024)
    }
    if(!eight){
      for(let k=0;k<27;k++){
        const z=dice(k*33),y=level+round((.011+z*z*.159)*scale)
        rect(k%3?'#81ffeb':'#ffefbc',X(.67+.16*roll(z+t*.012,1)),y,scale*(.01+.053*z),1)
      }
    }
    const objects=roadside(motion)
    const points=objects.filter(o=>o.kind==='pine'&&o.x>0).map(({s,x})=>point(s,x))
    for(const {x,j,r,s,width} of line){
      const z=s+motion,band=roll(z,8)<4?1:0
      let side=x+r+width*(1.59+sin(.13*z)*.39+.22*sin(.44*z))
      for(const [px,py,d] of points){
        if(d<1)continue
        const dist=Math.abs(py-j)/(scale/d)
        side=Math.max(side,(px+width*1.28)/(1+dist*dist))
      }
      rect(grass[eight?band:floor(roll(z,16)/4)],0,j,side,1)
      rect(stone[band],x-r-width*.56,j,2*r+1.1*width,1)
      rect(track[band],x-r,j,r*2,1)
      const edge=max(1,round(width*(eight?.125:.099)))
      const white=roll(z,12)<3.65
      if(white)rect(strip,x-edge*.5,j,edge,1)
      if(!eight){
        for(const n of [1.18,2.31]){
          rect(band?'#51456d':'#453862',x-n*width,j,.244*width,1)
          rect(band?'#51456d':'#453862',x+n*width,j,.244*width,1)
        }
      }
      for(const sign of [-1,1]){
        const edgeX=x+r*sign
        rect(strip,edgeX-(sign>0?edge:0),j,edge,1)
        rect(band?(eight?'#d82800':'#fb3945'):strip,edgeX-(sign<0?edge*2:0),j,edge*2,1)
      }
      if(band===1&&roll(z*3,6)<2&&width>3)rect(eight?inks.stone:'#ffab70',x-r-width*2.9,j,width,.03*width)
    }
    for(const obj of objects){
      const {kind,s,x,h,id}=obj
      const [px,py,d]=point(s,x),top=point(s,x,h)[1]
      if(d<.5)continue
      const img=kind==='pine'?trees[roll(id,3)]:post
      const h0=max(2,eight?round((py-top)*.25)*4:round(py-top))
      const w0=max(1,round(img.width*h0/img.height))
      if(px-w0>w||px+w0<0||py<0)continue
      const n=round(px-w0*.5),y=round(py)
      if(kind==='pine'){
        const span=.68*w0
        rect(eight?'#247438':'#713158',px-span,y-h0*.018,span*1.33,h0*.025)
        if(!eight)rect('#562452',px-span*.55,y-h0*.02,span*.7,h0*.019)
      }
      c.drawImage(img,n,y-h0,w0,h0)
    }
    const width=round(scale*.349),height=round(width*car.height/car.width)
    const left=X(.333),top=Y(.55)+round((eight?.63:1.08)*sin(motion*1.5))
    const dark=eight?'#1e2044':'#272147'
    pen(c).poly(dark,[left,top+height*.82,left+width*.29,top+height*.58,left+width,top+height*.61,left+width*.86,top+height*.98,left+width*.66,top+height*1.05,left,top+height*.996])
    c.drawImage(car,left,top,width,height)
    // A two-pixel glint travelling across the bumper and the luggage rail.
    if(!eight){
      const g=roll(t*.51,1)
      if(g<.76){
        const x=left+width*(.055+g),y=top+height*.843
        rect('#ffffff',x-2,y,5,1);rect('#ffffff',x,y-2,1,5)
      }
    }
  }
}
