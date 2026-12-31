import {diskCue,limit} from './timeline.js'

// Five-bit rows keep the boot ROM independent of web fonts, including
// OffscreenCanvas workers with no font service. The first four cells and
// the cursor match the prompt in the initial HTML response.
const glyphs={
  A:[14,17,17,31,17,17,17],D:[30,17,17,17,17,17,30],
  E:[31,16,16,30,16,16,31],G:[14,17,16,23,17,17,15],
  I:[14,4,4,4,4,4,14],L:[16,16,16,16,16,16,31],
  N:[17,25,25,21,19,19,17],O:[14,17,17,17,17,17,14],
  R:[30,17,17,30,20,18,17],S:[15,16,16,14,1,1,30],
  T:[31,4,4,4,4,4,4],X:[17,17,10,4,10,17,17],
  1:[4,12,4,4,4,4,14],9:[14,17,17,15,1,2,12],
  7:[31,1,2,4,8,8,8],6:[6,8,16,30,17,17,14],
  ':':[0,12,12,0,12,12,0],'\\':[16,16,8,4,2,1,1],
  '>':[16,8,4,2,4,8,16],'.':[0,0,0,0,0,12,12]
}
const command='ROAD.EXE'
export function disk(t){
  const {enter,read,ready}=diskCue
  const typed=limit(Math.floor((t-.1)*14),0,command.length)
  return {prompt:'A:\\>'+command.slice(0,typed),cursor:t<enter&&Math.floor(t*5)%2===0,
    title:t>=enter,loading:t>=read,blocks:Math.floor(7*limit((t-read)/(ready-read)))}
}

export function terminal(c,t){
  const {width:w,height:h}=c.canvas
  const cell=Math.min(w,h)/180
  const x=i=>Math.round(w/2+cell*(i-72)),y=j=>Math.round(h/2+cell*(j-26))
  const {prompt,cursor,title,loading,blocks}=disk(t)
  c.fillStyle='#010604'
  c.fillRect(0,0,w,h)
  const light=c.createRadialGradient(w/2,h/2,0,w/2,h/2,cell*116)
  light.addColorStop(0,'#092216')
  light.addColorStop(1,'#010604')
  c.fillStyle=light
  c.fillRect(0,0,w,h)
  function rect(i,j,a,b){
    c.rect(x(i),y(j),x(i+a)-x(i),y(j+b)-y(j))
  }
  function line(text,top,size=1){
    for(let n=0;n<text.length;n++){
      const rows=glyphs[text[n]]
      if(!rows)continue
      for(let j=0;j<7;j++)for(let i=0;i<5;i++){
        if(rows[j]&(16>>i))rect((6*n+i)*size,top+j*size,size,size)
      }
    }
  }
  c.save()
  c.fillStyle='#90ffb7'
  c.shadowColor='#3eff87b0'
  c.shadowBlur=cell*1.5
  c.beginPath()
  line(prompt,0)
  if(cursor)rect(prompt.length*6,0,5,8)
  if(title)line('ENDLESS ROAD',17,2)
  if(loading){
    line('LOADING 1976.DAT',42)
    for(let i=0;i<blocks;i++)rect(102+i*6,42,5,7)
  }
  c.fill()
  c.restore()
  if(loading){
    c.fillStyle='#449968'
    c.beginPath()
    for(let i=blocks;i<7;i++)for(let j=0;j<7;j+=2)rect(102+i*6,42+j,5,1)
    c.fill()
  }
  // Physical raster lines, independent of the character grid.
  c.fillStyle='rgba(0,12,6,.23)'
  for(let j=0;j<h;j+=Math.max(2,Math.round(cell/2)))c.fillRect(0,j,w,1)
}
