import * as T from 'three/webgpu'
import {texture} from 'three/tsl'
import {artwork,turned} from './trim.js'
import {piece,block} from './automobile.js'
import {basketweave} from './switches.js'

// The radio glass sits proud of its silk-screened scale and the AM/FM
// buttons carry their own tiny plated letters.
function dial(light){
  const scale=artwork(1024,320,g=>{
    const bed=g.createLinearGradient(0,0,0,320)
    bed.addColorStop(0,'#100f0c')
    bed.addColorStop(.6,'#3b3125')
    bed.addColorStop(1,'#15110f')
    g.fillStyle=bed;g.fillRect(0,0,1024,320)
    g.fillStyle='#f3eac9';g.textAlign='center'
    for(const [i,band] of ['L','M','K','U'].entries()){
      const y=61+i*67
      g.font='600 48px Arial'
      for(const x of [44,980])g.fillText(band,x,y)
      g.font='bold 33px Arial'
      const marks=[[16,18,20,22,24,26],[55,65,80,100,130,160],
        [49,41,31,25,19,16],[104,101,98,95,92,89]][i]
      for(let j=0;j<=50;j++){
        const x=109+j*16.1
        if(j%10===0)g.fillText(String(marks[j/10]),x,y-7)
        g.fillRect(x-1,y-1,2,j%10===0?25:j%5===0?16:10)
      }
      g.fillRect(80,y-2,863,2)
    }
  })
  const glass=new T.MeshBasicNodeMaterial()
  glass.colorNode=texture(scale).rgb.mul(.261).add(light.polish(2.6,.061,.13))
  return glass
}

function radio(dash,{metal,satin,bakelite,pad,diamond},light){
  const x=.046
  // Return the chrome edge around the dial and its push-button well.
  block(dash,bakelite,x,.655,-.291,.112,.054,.009,.004)
  block(dash,metal,x,.655,-.285,.109,.052,.009,.004)
  block(dash,satin,x,.655,-.281,.105,.048,.004,.002)
  block(dash,bakelite,x,.655,-.279,.101,.044,.003,.00143)
  piece(dash,new T.PlaneGeometry(.098,.029),dial(light),x,.662,-.2773)
  const needle=block(dash,diamond,x+.011,.662,-.277,.0011,.029,.00044,.0002)
  for(const s of [-1,1]){
    const dx=x+s*.074
    turned(dash,bakelite,dx,.656,-.294,[[0,-2],[17,0],[17,2],[14,5],[6,6],[6,16],[0,16]])
    turned(dash,metal,dx,.656,-.294,[[10,3],[13,5],[13,6],[10,7],[0,7]])
    turned(dash,pad,dx,.656,-.294,[[0,9],[13,9],[15,10],[15.4,12],[15.6,19],
      [15.1,21],[14,22],[10,22.9],[0,23.5]])
  }
  const caps='LMKUU'
  const mark=artwork(960,96,g=>{
    const alloy=g.createLinearGradient(0,0,0,96)
    for(const [v,col] of [[0,'#645343'],[.17,'#a69c89'],[.7,'#817b6c'],[1,'#5d5951']])alloy.addColorStop(v,col)
    g.fillStyle=alloy;g.fillRect(0,0,960,96)
    g.fillStyle='#0b1016'
    g.font='600 89px Arial';g.textAlign='center'
    for(let j=0;j<5;j++)g.fillText(caps[j],96+j*192,82)
  })
  const lettering=new T.MeshBasicNodeMaterial()
  lettering.colorNode=texture(mark).rgb.mul(.201).add(light.polish(2.36,.013,.052))
  for(let i=0;i<5;i++){
    const dx=x+(i-2)*.019
    const z=i===3?-.2701:-.2658
    block(dash,metal,dx,.64,z-.008,.0182,.0117,.018,.00147)
    block(dash,bakelite,dx,.64,z+.00153,.0174,.0104,.0029,.001)
    const face=new T.PlaneGeometry(.0157,.0083),uv=face.attributes.uv
    for(let j=0;j<4;j++)uv.setX(j,(i+uv.getX(j))/5)
    piece(dash,face,lettering,dx,.64,z+.00331)
  }
  // Auxiliary controls flank the plated cigar lighter above the radio.
  for(const [i,dx] of [[-1,.014],[0,.057],[1,.1]]){
    const z=-.291
    turned(dash,metal,dx,.726,z,[[0,-2],[i?9:13,0],[i?9:12,2],[6,4],[6,12],[0,12]])
    turned(dash,bakelite,dx,.726,z,[[0,7],[8,7],[10,8],[10,15],[9,16],[6,16.7],[0,16.8]])
    if(i)turned(dash,satin,dx,.726,z,[[1,16.8],[2,16.8],[2,17.5],[1,17.6],[1,16.8]],16)
  }
  return needle
}

function air(dash,{bakelite,satin,metal,pad,diamond}){
  const x=-.124
  block(dash,metal,x,.661,-.292,.142,.046,.01,.005)
  block(dash,bakelite,x,.661,-.287,.139,.043,.004,.002)
  block(dash,satin,x,.661,-.285,.134,.039,.002,.001)
  for(let i=-1;i<=1;i++){
    const y=.661+i*.012,dx=x+[.012,-.036,-.018][i+1]
    block(dash,bakelite,x,y,-.283,.126,.0086,.0025,.00122)
    block(dash,metal,dx,y,-.276,.015,.003,.019,.001)
    block(dash,i===-1?diamond:pad,dx,y,-.265,.021,.0087,.011,.003)
    for(let j=-4;j<=4;j++)block(dash,bakelite,dx+j*.00191,y,-.2596,.0006,.0057,.00058,.00028)
  }
  for(let j=0;j<3;j++)block(dash,metal,x+.041+.003*j,.674,-.2815,.00084,.0026+.0015*j,.00075,.000365)
}

// Separate raised, bevelled numerals on the glovebox. Use the same
// squat, squared-off style as the small script on the engine lid.
function emblem(group,metal,bakelite){
  const digits=[
    [[0,0],[19,0],[21,2],[21,11],[19,13],[2,13],[0,11],[0,7],[2,5],[17,5],[17,3],[0,3]],
    [[24,10],[27,10],[27,0],[31,0],[31,13],[24,13]],
    [[34,10],[51,10],[51,8],[36,8],[34,6],[34,0],[55,0],[55,3],[38,3],[38,5],[53,5],[55,7],[55,11],[53,13],[34,13]]
  ]
  const polygon=points=>new T.Shape(points.map(([x,y])=>new T.Vector2(.001*x,.001*y)))
  for(const [i,path] of digits.entries()){
    const shape=polygon(path)
    if(!i)shape.holes.push(polygon([[4,8],[4,10],[17,10],[17,8]]))
    for(const [m,d,z] of [[bakelite,.00067,-.2903],[metal,.00032,-.2894]]){
      const g=new T.ExtrudeGeometry(shape,{depth:.00078,bevelSize:d,bevelThickness:d,bevelSegments:2})
      piece(group,g,m,.502,.624,z)
    }
  }
}

export function fascia(dash,materials,light){
  const {pad,metal,bakelite}=materials
  const cloth=basketweave(light)
  const disc=(m,x,y,z,r,d)=>{
    const o=piece(dash,new T.CylinderGeometry(r,r,d,32),m,x,y,z)
    o.rotation.x=Math.PI/2
  }
  block(dash,bakelite,0,.699,-.378,1.316,.21,.089,.016)
  block(dash,cloth,0,.658,-.31,1.302,.091,.032,.009)
  block(dash,pad,0,.575,-.305,1.315,.077,.103,.032)
  block(dash,pad,0,.729,-.318,1.301,.057,.054,.009)
  block(dash,pad,.317,.802,-.37,.654,.124,.108,.032)
  block(dash,bakelite,.317,.76,-.314,.636,.005,.008,.0025)
  for(const y of [.612,.704]){
    block(dash,bakelite,0,y,-.294,1.296,.008,.005,.002)
    block(dash,metal,0,y,-.291,1.291,.0045,.004,.0019)
  }
  block(dash,bakelite,.365,.658,-.293,.451,.088,.0031,.002)
  block(dash,cloth,.365,.658,-.2915,.446,.085,.0034,.0012)
  disc(metal,.358,.726,-.289,.0094,.007)
  disc(bakelite,.358,.726,-.284,.007,.003)
  block(dash,metal,.358,.726,-.282,.0105,.0014,.0009,.0003)
  emblem(dash,metal,bakelite)

  air(dash,materials)
  return radio(dash,materials,light)
}
