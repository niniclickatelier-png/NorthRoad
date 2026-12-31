import {rng,TILE,LENGTH} from './route.js'

// Lines of exposed rock along the high shoulders of the road survey.
// Station, signed cross-road offset, length, strike, depth of the beds.
// The caps alternate with gaps where windblown snow fills the saddles.
const lines=[
  [11081,209,128,-.67,22],[11117,292,163,-.38,29],
  [12571,-274,154,.97,24],[12662,-244,106,1.17,17],
  [12792,-117,68,.64,9],[12833,-96,86,.88,12],
  [12858,-158,112,.53,18],[12932,-169,129,.72,16],
  [13613,247,137,-.48,19],[13684,327,149,-.58,26],
  [13786,-47,19,.82,3.4],[13807,-51,33,.43,4.8],
  [13839,42,29,-.22,4.9],[13942,94,78,.28,9.2],
  [14278,-338,112,-.3,23],[14313,-344,103,-.66,31],
  [14396,-315,156,.31,21],[14445,-285,192,.56,39],
  [14479,-310,168,.33,28],[14524,-220,106,1.13,24],
  [14787,252,168,.79,26],[14893,304,118,.02,37],
  [15135,-164,73,.67,12],[15172,-189,133,.39,16],
  [15208,-117,131,1.24,15],[15246,-76,67,.85,9],
  [15293,-132,119,.53,19],[15351,-167,129,.64,27],
  [15423,-89,59,-.25,12]
]

export function ledges({id,base},seat,place){
  const start=id*TILE
  const lap=Math.floor(start/LENGTH)*LENGTH
  const middle=start+.5*TILE-lap
  if(middle<10700||middle>15700)return
  for(const [centre,offset,length,strike,height] of lines){
    if(Math.abs(middle-centre)>.5*(TILE+length)+64)continue
    // Regenerate the entire line, even across tile boundaries. Use one
    // dip for the parent ledge and its spalls, independent of stream order.
    const random=rng(Math.imul(centre,1761641)),fall=rng(Math.imul(centre,83321))
    const u=Math.cos(strike),v=Math.sin(strike),dip=random()*.26-.19
    function stone(x,z,h,w,d,angle,tilt,darkness,burial,seed=random){
      const key='stone'+(h>11?12+Math.floor(3*seed()):4+Math.floor(4*seed()))
      const s=centre+lap+v*x-u*z,off=offset+u*x+v*z
      if(s<start||s>=start+TILE)return
      const root=seat(s,off)
      place(key,root.x,root.y-h*burial,base-s,w,h,d,angle,tilt,darkness)
    }
    const n=Math.ceil(length/(height*.56)),step=length/n
    for(let j=0;j<n;j++){
      const f=(j+.5)/n
      const x=(f-.5)*length+(random()-.5)*step*.71
      const z=(random()-.5)*height*.44+Math.sin(f*13.)*height*.18
      const h=height*(.51+.49*Math.sin(f*Math.PI))*(.69+.73*random())
      const w=step*(1.28+random()*1.36),d=h*(.684+random()*.868)
      const yaw=strike+(random()-.5)*.284
      const tilt=dip+.11*(random()-.5)
      stone(x,z,.937*h,w*1.09,d*.913,yaw,tilt,.664+.28*random(),.584+.164*random())
      // Step the apron towards the valley, breaking long cliff faces
      // into shorter, progressively smaller beds.
      const count=2+Math.floor(6*random())
      for(let k=0;k<count;k++){
        const size=h*(.13+.46*random()**2)
        const along=x+(random()-.5)*w*1.11-u*Math.sign(offset)*(.2+random())*h*.52
        const down=z-v*Math.sign(offset)*h*(.41+random()*.68)
        stone(along,down,size*.737,size*(1.46+1.12*random()),size*(.96+.64*random()),
          yaw+.458*(random()-.5),tilt+.211*(random()-.5),.48+.306*random(),.49+.247*random())
      }
      // A few isolated blocks roll farther. Recess the root in the
      // snow surface and use a second stream to leave the crest intact.
      if(fall()<.58){
        const count=2+Math.floor(fall()*11),dir=Math.sign(offset)
        const run=(.83+.91*fall())*height
        for(let k=0;k<count;k++){
          const travel=run*(.44+.78*fall()),span=w*(fall()-.5)*1.63
          const size=height*(.048+.157*fall()**2)
          stone(x+span-u*dir*travel,z-v*dir*travel,size,size*(.84+.687*fall()),size*(.69+.58*fall()),
            yaw+.987*(fall()-.5),tilt+.596*(fall()-.5),.49+.327*fall(),.491+.28*fall(),fall)
        }
      }
    }
  }
}
