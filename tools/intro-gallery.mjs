// Make review sheets only from frames of the game. Capture with
// tools/intro-reel.mjs and tools/coachwork/views.mjs first.
import sharp from 'sharp'
import path from 'node:path'
import {mkdir} from 'node:fs/promises'
import {boot,cabinSeconds,eras,glass,fps,pullback} from '../src/intro/timeline.js'

const {OUT='.cache/intro/film',VIEWS='.cache/coach/views',GALLERY=OUT}=process.env
const ink='#fffaf0',paper='#121818',brass='#ffe0aa'
const two=n=>String(n).padStart(2,'0')
const exposure=t=>Math.round(fps*t)
function stamp(t){
  const seconds=exposure(t)/fps
  return two(Math.floor(seconds/60))+':'+(seconds%60).toFixed(2).padStart(5,'0')
}
const frame=t=>path.join(OUT,'frames',String(exposure(t)).padStart(4,'0')+'.jpg')
const angle=name=>path.join(VIEWS,name+'.jpg')
await mkdir(GALLERY,{recursive:true})

async function sheet(name,title,width,height,groups){
  const gap=12,margin=40
  const cols=groups[0][1].length
  const w=margin*2+cols*(width+gap)-gap,parts=[],labels=[]
  function line(text,y,size,color=ink,tracking=0){
    labels.push(`<text x="${margin}" y="${y}" font-size="${size}" fill="${color}" letter-spacing="${tracking}">${text.replaceAll('&','&amp;').replaceAll('<','&lt;')}</text>`)
  }
  line('ENDLESS ROAD    /    '+name.toUpperCase(),54,19,brass,3)
  line(title,113,48)
  let y=139
  for(const [caption,files] of groups){
    line(caption,y+32,22,ink,.4)
    y+=50
    for(let i=0;i<cols;i++){
      const input=await sharp(files[i]).resize(width,height,{fit:'contain',background:paper}).png().toBuffer()
      parts.push({input,left:margin+i*(width+gap),top:y})
    }
    y+=height+gap
  }
  const h=y+margin-gap
  const overlay=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><g font-family="Helvetica Neue, Arial, sans-serif">${labels.join('')}</g></svg>`
  parts.push({input:Buffer.from(overlay),left:0,top:0})
  await sharp({create:{width:w,height:h,channels:3,background:paper}}).composite(parts)
    .jpeg({quality:89,chromaSubsampling:'4:4:4',mozjpeg:true}).toFile(path.join(GALLERY,name+'.jpg'))
}

function times(list,caption=''){
  return [list.map(stamp).join(' / ')+(caption?'  ·  '+caption:''),list.map(frame)]
}
const epoch=eras.map(e=>e.at+1.75)
const lens=glass.map(g=>g.at+.83)
await sheet('evolution','One bend through eight eras',736,414,[
  times([1.7,boot+.25,eras[1].at-.25],'From the disk prompt to white phosphor'),
  times([epoch[1],epoch[2],eras[3].at+.125],'Sprites, raster hills and the first wireframe'),
  times(epoch.slice(3,6),'Facets, texture mapping and filtering'),
  times([epoch[6],lens[0],lens[1]],'Lighting, materials and reflections'),
  times(lens.slice(2),'Shadows, atmosphere and film colour')
])
const pair=(a,b,caption)=>times([pullback+cabinSeconds(a),pullback+cabinSeconds(b)],caption)
await sheet('reveal','From the phone to the road',880,495,[
  pair(-.2,.47,'The chase fills the screen'),
  pair(1.92,3.48,'The phone drops to the lap'),
  pair(4.85,5.68,'The left hand reaches for the key'),
  pair(6.42,7.04,'Turning the key'),
  pair(8.25,9.38,'Warning lamps and the first sweep of the tachometer'),
  pair(11.78,14.875,'The head rises into the driving position')
])
if(!process.argv.includes('--opening'))await sheet('studio','The 1969 Targa shell',944,506,[
  ['Side and plan, orthographic',[angle('side'),angle('top')]],
  ['Front and rear, orthographic',[angle('front'),angle('rear')]],
  ['Front and rear three-quarter, 14.6° vertical field of view',[angle('nose'),angle('tail')]]
])
