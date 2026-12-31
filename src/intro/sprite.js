import {inks} from './inks.js'
// Key lines of the three-quarter rear view, on a 104 x 98 pixel grid.
// Both sprite resolutions and the phosphor plotter use this drawing.
const rear=[2,72,6,60,12,51,20,46,87,46,96,37,100,34,103,35,104,40,103,62,99,67,93,70,89,80,86,88,81,92,9,92,2,89,0,84]
const bumper=[0,83,5,84,80,84,86,81,93,73,92,79,87,86,81,89,4,89,0,86]
const hoop=[19,47,24,31,27,26,35,20,72,20,82,15,89,20,98,35,88,48]
const glass=[20,46,24,32,28,27,33,25,77,25,82,27,86,34,90,45,87,47,23,47]
const window=[86,26,91,23,97,36,92,43]
const engine=[14,73,18,57,22,49,25,47,76,47,78,51,72,73]
const intake=[19,58,21,51,24,49,72,49,71,57,69,58]
const largeCase=[32,17,33,10,39,7,79,7,82,10,81,16,77,18,34,18]
const smallCase=[39,10,39,3,44,0,76,0,78,2,78,8,74,10]
const rack=[28,20,31,16,85,16,80,20]
const panel=[16,73,70,73,70,90,16,90]
const lamp=[2,71,7,73,16,73,16,81,6,80,2,78]
const lens=[69,73,82,72,89,70,89,77,84,80,69,81]
const tyre=[71,88,89,79,94,65,94,79,92,93,89,97,74,97,71,95]
const plate=[31,78,54,78,54,87,31,87]
const linework=[tyre,[6,86,21,88,19,96,9,96,7,94],[99,47,104,43,103,67,97,74],rear,bumper,hoop,glass,window,engine,intake,largeCase,smallCase,rack,panel,lamp,lens,plate]

export function outline(c,startX,startY,width,fraction){
  const scale=width/104
  for(let i=0;i<linework.length;i++){
    const amount=Math.min(1,fraction*2-i/linework.length)
    if(amount<=0)continue
    const p=linework[i]
    c.beginPath()
    c.moveTo(startX+p[0]*scale,startY+p[1]*scale)
    for(let j=2;j<=p.length;j+=2){
      const t=Math.min(1,amount*p.length*.5-j*.5+1)
      if(t<=0)break
      const x=p[j-2]*(1-t)+p[j%p.length]*t,y=p[j-1]*(1-t)+p[(j+1)%p.length]*t
      c.lineTo(startX+x*scale,startY+y*scale)
    }
    c.stroke()
  }
}

// No antialiasing at either resolution, including diagonal outlines.
// Intersect each scanline with the polygon, then fill adjacent pairs.
export function pen(c,scale=1){
  const {round,ceil,min,max}=Math
  function rect(col,x,y,w,h){
    c.fillStyle=col
    c.fillRect(round(x*scale),round(y*scale),max(1,round((x+w)*scale)-round(x*scale)),max(1,round((y+h)*scale)-round(y*scale)))
  }
  function poly(col,p){
    let lo=Infinity,hi=-Infinity
    for(let i=1;i<p.length;i+=2){lo=min(lo,p[i]);hi=max(hi,p[i])}
    c.fillStyle=col
    const cuts=[]
    for(let j=max(0,round(lo*scale));j<min(c.canvas.height,round(hi*scale));j++){
      const y=(j+.5)/scale
      cuts.length=0
      for(let a=p.length-2,b=0;b<p.length;a=b,b+=2){
        const y1=p[a+1],y2=p[b+1]
        if((y1<=y)===(y2<=y))continue
        cuts.push(p[a]+(y-y1)*(p[b]-p[a])/(y2-y1))
      }
      if(cuts.length>2)cuts.sort((a,b)=>a-b)
      else if(cuts[0]>cuts[1])cuts.reverse()
      for(let k=0;k+1<cuts.length;k+=2){
        const x=ceil(cuts[k]*scale-.5)
        c.fillRect(x,j,ceil(cuts[k+1]*scale-.5)-x,1)
      }
    }
  }
  return {rect,poly}
}

export function bitmap(w,h){
  if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h)
  return Object.assign(document.createElement('canvas'),{width:w,height:h})
}
export function sprite(eight=false){
  const size=eight?.5:1
  const canvas=bitmap(106*size,98*size),c=canvas.getContext('2d')
  const {rect:r,poly:p}=pen(c,size)
  const black=inks.night,navy=inks.navy,steel=eight?inks.steel:'#5c6582',chrome=inks.chrome
  const ivory=inks.ivory,white=inks.white,light=eight?ivory:'#ffe5bb',shade=eight?inks.chrome:'#d5c6c0'
  const tan=eight?inks.case:'#94302b',red=inks.red,orange=inks.orange,gold=inks.gold
  const leather=eight?black:'#4c2028'
  // Tyres, belly and sunlit passenger flank.
  p(black,[5,82,99,47,105,39,104,69,96,77,92,94,89,98,71,98,68,95,18,95,16,98,7,98,5,94])
  p(black,tyre)
  p(black,rear)
  p(shade,[2,74,6,61,15,51,22,46,83,45,87,70,91,73,87,83,82,89,8,90,2,86])
  p(ivory,[3,71,9,57,19,49,28,46,86,44,99,34,103,36,101,61,94,72,83,76,12,75])
  p(light,[4,70,12,56,22,51,76,50,69,72,12,73])
  p(white,[19,48,27,44,89,44,100,35,102,36,94,61,88,71,75,60,78,49])
  p(black,[88,79,91,61,94,56,96,62,95,78,91,92,90,91])
  p(black,[99,70,101,44,103,41,104,58,102,68])
  p(steel,[89,82,93,65,93,82,90,89])
  p(chrome,[91,77,93,69,92,82,91,83])
  p(steel,[95,68,101,59,100,63,95,71])
  p(black,[95,45,99,43,98,46,95,48])
  if(!eight){
    p('#f6cd98',[77,55,86,44,97,38,87,50,80,61])
    p(white,[78,50,92,39,81,54,76,64])
    p(shade,[72,70,75,61,84,66,86,72])
    p('#a8817e',[93,69,95,55,98,53,96,58,95,67])
    p(steel,[97,43,99,41,99,44,97,45])
    r(white,96,44,2,1)
    p(white,[101,36,103,36,103,42,101,45])
    p(chrome,[101,51,102,46,102,57,101,61])
  }
  // Polished Targa hoop and the distinctive wraparound backlight.
  p(black,hoop)
  p(steel,[21,45,29,27,36,21,80,17,87,20,97,35,89,46])
  p(chrome,[25,34,30,25,77,23,83,17,89,21,96,35,90,45])
  p(white,[78,24,83,17,87,19,89,23,86,26,92,41,88,35])
  p(black,window)
  p(steel,[90,27,92,26,96,36,93,38])
  p(black,glass)
  p(navy,[22,45,26,32,30,28,37,26,76,26,81,28,88,45])
  p(steel,[24,43,28,30,32,28,80,28,86,40,80,36,35,36])
  p(chrome,[27,33,32,27,58,27,49,31,34,31])
  p(black,[25,43,30,38,40,37,42,34,43,30,54,30,57,34,56,37,68,37,70,32,79,32,82,37,84,44])
  if(!eight){
    p('#90afce',[54,36,62,28,68,28,59,36])
    r(chrome,29,26,52,1)
    p(steel,[19,48,22,43,32,45,84,44,88,47,65,46])
    r(white,43,25,28,1)
    r(white,83,24,3,1)
    p('#373754',[22,43,34,32,29,41])
  }
  // Leather cases and chromed roof rack.
  p(navy,rack)
  r(black,32,19,2,5);r(black,77,18,2,5)
  r(white,28,20,52,1)
  for(const [i,shape] of [largeCase,smallCase].entries()){
    p(leather,shape)
    const x=i?40:34,y=i?3:11,w=i?34:43
    r(tan,x,y,w,5)
    r(orange,x,y,w,1)
    if(!eight){
      r('#c1512b',x,y+1,w,2)
      r('#f08c42',x+1,y,w-4,1)
      r('#f3a057',x+2,y-1,w-4,1)
      r(leather,x+2,y+3,w-2,1)
      r(gold,x+w*.5-3,y+3,6,1)
      p('#963423',[x+w,y,x+w+3,y-2,x+w+3,y+4,x+w,y+6])
    }
    for(const u of [x+6,x+w-6]){
      r(leather,u-1,y-1,3,7)
      r(gold,u,y+2,1,2)
    }
  }
  r(chrome,30,17,53,1)
  // Engine grille, recessed plate and chrome bumper overriders.
  p(steel,[11,69,18,53,21,51,16,59])
  p(navy,intake)
  for(let i=0;i<(eight?2:4);i++)r(steel,23-i*.6,50+i*(eight?4:2),47,1)
  if(!eight){
    r(white,26,48,42,1);r(white,20,58,48,1)
    p(shade,[16,70,19,58,23,48,20,58,18,70])
    p('#b4948f',[70,72,74,50,76,47,73,65])
  }
  for(let i=0;i<7;i++)r(steel,23+6*i,68,eight?2:3,1)
  p(steel,panel);r(shade,17,75,53,12)
  r(black,5,73,80,2)
  p(black,lamp);p(black,lens)
  for(const x of [4,71]){
    r(red,x,75,13,4);r(orange,x<10?x:x+10,75,5,4)
    if(!eight)r('#ffd597',x+1,75,10,1)
    r(tan,x+3,85,8,3)
  }
  p(navy,bumper)
  r(chrome,1,82,84,2)
  r(white,3,82,25,1);r(white,65,82,18,1)
  p(chrome,[82,82,89,79,92,76,89,82,82,85])
  r(shade,17,78,51,9);r(steel,17,87,51,4)
  for(const x of [14,67]){
    r(navy,x,74,6,17);r(chrome,x,74,4,14);r(white,x,75,3,9)
  }
  r(navy,30,77,25,11);p(black,plate)
  if(!eight){
    for(const [i,rows] of [[7,5,7,1,7],[2,6,2,2,7],[7,1,7,4,7]].entries()){
      for(let j=0;j<5;j++)for(let k=0;k<3;k++)if(rows[j]&(4>>k))r(ivory,35+i*6+k,j+80,1,1)
    }
    r(white,39,76,7,1);r(white,0,85,8,1)
  }else{
    r(chrome,34,80,12,2);r(chrome,48,80,4,2)
  }
  r(steel,4,90,6,5);r(black,4,92,4,3)
  return canvas
}
