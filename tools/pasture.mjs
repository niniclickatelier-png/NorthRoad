// Seamless wind-combed undergrowth. Bake coverage, green fraction and
// blade highlights from individual curved strokes over roughly 9 m.
import sharp from 'sharp'
import {forestFloor} from './woodland.mjs'
import {rng,clamp,noise} from '../src/route.js'
const N=2048, rand=rng(77892)
const rgb=new Uint8Array(N*N*3)
const shade=(x,y,alpha,r,g,b)=>{
  const k=((x&(N-1))+N*(y&(N-1)))*3
  rgb[k]+=(r-rgb[k])*alpha
  rgb[k+1]+=(g-rgb[k+1])*alpha
  rgb[k+2]+=(b-rgb[k+2])*alpha
}
for(let i=0;i<N*N;i++){
  const v=rand()*72
  rgb[i*3]=29+v
  rgb[i*3+1]=37+v
  rgb[i*3+2]=68+v
}
const point=(x,y,w,alpha,r,g,b)=>{
  const lim=w+.53
  const firstY=Math.ceil(y-lim),lastY=y+lim,firstX=Math.ceil(x-lim),lastX=x+lim
  for(let iy=firstY;iy<=lastY;iy++)for(let ix=firstX;ix<=lastX;ix++){
    const dist=(ix-x)**2+(iy-y)**2
    if(dist<lim*lim)shade(ix,iy,alpha*Math.min(1,lim-Math.sqrt(dist)),r,g,b)
  }
}
for(let i=0;i<15483;i++){
  const x=N*rand(),y=N*rand()
  const wind=.99*Math.sin(.007*Math.PI*y)+.93*noise(x*.02,y*.02)
  const hue=rand()*.42+.58*noise(x*.008,y*.008)
  const size=rand()*1.14+.38
  for(let j=0;j<16;j++){
    const b=wind+(rand()-.5)*(2.53+j*.19)
    const dx=Math.sin(b),dy=Math.cos(b)
    const curl=rand()-.37
    const length=(7+rand()*19)*size
    const sx=x+rand()*13,sy=y+rand()*13
    const width=(.38+1.01*rand())*(.91+.33*size)
    const lum=(.7+rand()*.35)*(.78+.22*Math.cos(b))
    const glint=rand()>.88
    for(let a=0;a<length;a++){
      const t=a/length
      const xx=sx+dx*a+dy*curl*t*a, yy=sy+dy*a-dx*curl*t*a
      const c=(.18+.82*t)*lum
      point(xx,yy,(1.21-t*.91)*width,.99,251*c,194*hue+52*rand(),glint?250*c:71+66*c)
    }
  }
}
const rgbAtScale=await sharp(rgb,{raw:{width:N,height:N,channels:3}}).resize(1280,1280).raw().toBuffer()
const litter=await forestFloor(1280)
await sharp(rgbAtScale,{raw:{width:1280,height:1280,channels:3}})
  .joinChannel(litter,{raw:{width:1280,height:1280,channels:1}})
  .webp({quality:94}).toFile('public/textures/pasture.webp')
