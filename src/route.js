import {lastMatch} from './platform.js'
import {capes,strand,inlet} from './littoral.js'
import {smooth,clamp,mod,band,mix,noise,hash} from './math.js'
export * from './math.js'
import {layers} from './strata.js'
/** Coordinates are metres. Route station increases towards -Z. */
export const LENGTH = 32400, CRUISE = 18, TILE = 180, LANE = 1.63
// Influence of the maritime climate on the forest, shingle and tideline.
export const coastDrop=d=>band(18420,21180,29030,31900,d)
// These profiles also run in the vertex shader so exposed bedrock and
// the ground underneath it use the same snow line on every lap.
export const snowCover=(d,envelope=band)=>envelope(10390,11890,14430,16090,d)
export const waterfallMist=(d,envelope=band,maximum=Math.max)=>maximum(
  envelope(6760,6900,7080,7280,d),envelope(12840,12980,13160,13370,d),
  envelope(18160,18300,18480,18680,d))
export const coastal=(d,envelope=band)=>envelope(19600,22200,29800,32350,d)
export const forestCover=(d,envelope=band)=>envelope(14300,16900,19800,22700,d)
export const broadleafCover=(d,envelope=band)=>Math.max(
  envelope(1750,2850,5200,6650,d),
  envelope(6900,8250,10300,11900,d),
  envelope(22200,23800,27800,29400,d))
export const mountainForestCover=(d,envelope=band)=>Math.max(
  envelope(9000,10500,15100,16600,d),
  envelope(16800,18100,21100,22600,d))
export const lakeside=(d,envelope=band)=>envelope(3650,5150,9370,10870,d)
// Stations of the bridge abutments, channel waterline and flow direction.
export const crossings = [
  {from:2744,to:2872,water:2.2,span:480,flow:1,outwash:true},
  {from:8176,to:8304,water:4.1,span:380,flow:1},
  {from:17684,to:17828,water:87,span:428,flow:-1,gorge:true},
  {from:25208,to:25368,water:-.6,span:435,flow:-1,estuary:true}
]
export const cataracts=[
  {s:6970,height:85,width:8.34,bend:-1.26},
  {s:13054,height:104,width:6.83,bend:2.63},
  {s:18408,height:66,width:10.4,bend:-2.19}
]
export const tunnels=[[12084,12235],[18882,18986],[28215,28322]]
// Reserve tangent run-ins on both sides of each fixed civil structure.
// The road can take a different line between landmarks on every lap.
const fixed=[
  ...tunnels,
  ...cataracts.map(c=>[c.s-112,c.s+112]),
  ...crossings.map(c=>[c.from-165,c.to+165])
]
function freedom(d) {
  let weight=1
  for(const [a,b] of fixed){
    if(d<a-876||d>b+876)continue
    weight=Math.min(weight,smooth(163,864,Math.max(a-d,d-b)))
  }
  return weight
}
export const originAt=s=>Math.floor((s+900)/1800)*1800
export const chapters = [
  {name:'Karaj',start:0,altitude:1290,landmark:'Karaj city departure'},
  {name:'Karaj Dam',start:2300,altitude:1540,landmark:'Amir Kabir Dam and reservoir'},
  {name:'Asara',start:4700,altitude:1450,landmark:'Asara valley'},
  {name:'Gachsar',start:7100,altitude:1700,landmark:'Gachsar mountain village'},
  {name:'Dizin',start:9500,altitude:2050,landmark:'Dizin high mountain turnoff'},
  {name:'Kandovan Tunnel',start:11900,altitude:2100,landmark:'Kandovan tunnel approach'},
  {name:'Siah Bisheh',start:14500,altitude:1850,landmark:'Siah Bisheh highlands'},
  {name:'Hezar Cham',start:17100,altitude:1500,landmark:'Hezar Cham bends'},
  {name:'Hoseinabad',start:19700,altitude:1200,landmark:'Hoseinabad roadside settlement'},
  {name:'Valiabad',start:22200,altitude:950,landmark:'Valiabad descent'},
  {name:'Marzanabad',start:24900,altitude:450,landmark:'Marzanabad plain'},
  {name:'Chalus',start:28200,altitude:20,landmark:'Chalus city and Caspian coast approach'},
  {name:'Caspian Sea',start:31200,altitude:4,landmark:'End of the northbound drive at the Caspian Sea shoreline',destination:true}
]
export const riverCorridor=d=>Math.max(
  band(1850,2600,4200,5050,d),
  band(6100,6900,9100,10100,d),
  band(11900,12700,15100,16000,d),
  band(17400,18300,21100,22000,d),
  band(23800,24700,27700,28600,d))
export const humidForest=d=>Math.max(
  band(2800,4100,8200,9800,d),
  band(10500,12400,17100,19000,d),
  band(19300,21600,26900,29100,d))
export const chapterAt=s=>lastMatch(chapters,c=>mod(s,LENGTH)>=c.start)
export const TAU=2*Math.PI
// Nine kilometres is both a whole number of 1.8 km rebases and
// an integer repeat for all scales specified in cycles per km.
export const UV_SPAN=9000
export const surveyOrigin=origin=>mod(origin+UV_SPAN/2,UV_SPAN)-UV_SPAN/2
export const phaseRate=k=>TAU*Math.round(k*UV_SPAN/TAU)/UV_SPAN
const {sin,cos,abs,floor}=Math
// Long bends and fine steering corrections are different scales. The envelope
// goes to zero at the join, so a new traverse has a continuous tangent.
export function route(s) {
  const d=mod(s,LENGTH), lap=floor(s/LENGTH), p=d/LENGTH*TAU
  const coast=coastal(d)
  const lake=lakeside(d)
  const alpine=band(8900,11040,14750,16800,d)
  const broadleaf=broadleafCover(d)
  const mountainForest=mountainForestCover(d)
  const wood=Math.max(forestCover(d),humidForest(d)*.82,broadleaf*.94,mountainForest*.88)
  const river=riverCorridor(d)
  const v=hash(lap)*8*band(850,3500,29800,32200,d)
  const cape=coast>0?capes(d):null
  const beach=cape?.beach||0
  const turns=.12+.52*lake+alpine+wood*.79+river*.19+coast*(.62-.28*beach)
  const free=v?freedom(d):0
  const line=angle=>28*sin(36*p-.48+angle)+11*cos(61*p+.33*angle)+2.2*sin(113*p+angle)
  const x=3150*band(4600,13800,15200,23400,d)+6*sin(p*11-.82)+5*cos(p*16)+turns*mix(line(0),line(v),free)+(cape?.x||0)
  // A pair of moraine terraces, then the lower ribbon of alluvial land
  // near the inflow. Keep the abutments and the waterfall at water level.
  const terrace=lake>0?band(4040,5410,5860,6800,d)*26+
    band(7120,7540,7660,8110,d)*11+band(8590,9480,9630,10450,d)*21:0
  const hill=10+terrace+band(8930,14300,15700,20700,d)*144+river*5.5+coast*13+
    (1-lake*.76)*(1.8*sin(p*33)+1.1*cos(p*44)+.27*sin(p*94)+.085*sin(p*142))+
    (alpine+wood+coast)*4.8*mix(cos(p*18),cos(p*18+.33*v),free)
  const h=cape?mix(hill+cape.crest,6.95+.221*(hill-23.),cape.low):hill
  let crossing=null,bridge=0
  for(const c of crossings){
    if(d<c.from-228||d>c.to+228)continue
    crossing=c
    bridge=band(c.from,c.from+13,c.to-13,c.to,d)
  }
  let tunnel=0,lamps=0,notch=0
  for(const [a,b] of tunnels){
    if(d<a-150||d>b+140)continue
    notch=band(a-150,a+13,b-11,b+140,d)
    tunnel=band(a,a+7,b-7,b,d)
    lamps=band(a-65,a-16,b+7,b+58,d)
  }
  const falls=waterfallMist(d)
  const snow=snowCover(d)
  // Alternate tightly cut notches and the open floors of hanging valleys.
  // The same exposure controls earthworks, bare rock and the scree fans.
  const opening=alpine===0?0:Math.max(
    band(10510,10955,11227,11630,d),
    band(12224,12432,12685,12970,d),
    band(13160,13480,14992,15387,d))
  const escarpment=alpine*(1-opening)
  const outcrop=alpine*Math.max(.045,1.-.964*opening)
  const pasture=lake>0?Math.max(band(3700,4190,4720,5060,d),
    band(5140,5510,6250,6740,d),band(7250,7420,7450,7520,d)*.26,
    band(7560,7880,8510,8850,d),band(8720,9120,9580,10150,d)):0
  const bluff=lake*(1.-pasture*.93)
  const fans=lake>0?Math.max(band(3800,4190,4550,5010,d)*166,
    band(5170,5720,5940,6320,d)*81,band(5970,6270,6410,6800,d)*52,
    band(7070,7420,7540,7700,d)*5,band(7640,7920,7950,8130,d)*54,
    band(8304,8490,8640,8950,d)*113,band(8920,9370,9790,10340,d)*117):0
  const shore=(cape?.shore||0)+fans*(.723+.534*noise(d*.0067,68.2)+.103*sin(d*.033))
  const left=Math.max(.84*outcrop,bluff*.61,falls,(.87-coast*.59)*notch,wood*.16)
  const estuary=band(24880,25127,25450,25705,d)
  const right=(1.-.831*estuary)*Math.max(alpine*(.098+.17*opening+.32*band(14451,14680,14807,15111,d)),.85*notch,wood*.16,coast*(.79-.695*beach)*(.713+.367*noise(.0034*d,13.52)))
  const cataract=falls>0?cataracts.find(c=>abs(c.s-d)<94):null
  return {s,x,h,coast,lake,alpine,wood,broadleaf,mountainForest,snow,d,bridge,crossing,tunnel,lamps,falls,cataract,v,opening,escarpment,left,right,notch,pasture,bluff,shore,beach}
}
export function frame(s) {
  const a=route(s-.5), b=route(s+.5)
  return {...route(s),yaw:-Math.atan(b.x-a.x),pitch:Math.atan2(b.h-a.h,Math.hypot(b.x-a.x,1))}
}
export function bend(distance,seed) {
  const original=.242*distance+Math.sin(distance*.019+seed)*smooth(0,142,abs(distance))*36+
    6.22*sin(distance*.083)+2.09*sin(distance*.131)
  // Below the forest bridge the reach turns back on itself behind a
  // granite spur. Water, standing waves and both banks follow this bend.
  if(seed===crossings[3].from&&distance<0){
    // The feeder disappears behind its inner point, well before the
    // river mesh meets the valley wall.
    const a=-distance
    const inlet=132*smooth(39,216,a)-267*smooth(210,422,a)-11*sin(.057*a)
    return mix(original,inlet,smooth(47,163,a))
  }
  if(seed!==crossings[2].from)return original
  const a=abs(distance)
  const bend=89*smooth(86,218,a)-188*smooth(206,334,a)+12*sin(.067*a)
  return mix(original,Math.sign(distance)*bend,smooth(111,209,a))
}
// Gravel shoulders broaden at informal pull-offs on old terraces.
// Fade to the kerb at abutments. One survey determines the grading,
// aggregate margin, post positions and the limit of new plant growth.
export function verge(r,side){
  const d=r.d
  if(r.bridge||r.lamps>.89)return 3.86
  const coast=(side<0&&r.coast>.21&&r.beach<.55)||(side>0&&r.lake>.52&&r.shore<45)
  const wide=(1.-r.snow)*(1.-r.notch)*smooth(0,78,r.crossing?Math.max(r.crossing.from-d,d-r.crossing.to):90)
  const limit=coast?.063:(1.-(side<0?r.left:r.right))*.84
  const lane=noise(r.s*.0046,side*31.76)
  const area=side<0?Math.max(band(198,253,334,389,d),band(2320,2367,2450,2505,d),band(5223,5286,5389,5499,d),
    band(16772,16839,16901,16958,d),
    band(23100,23183,23218,23296,d),band(27168,27216,27326,27403,d),
    band(28878,28945,29001,29065,d)):
    Math.max(band(941,992,1067,1104,d),band(3610,3660,3736,3811,d),band(5476,5542,5685,5764,d),band(7876,7922,7978,8041,d))
  const turnoff=area*(3.09+lane*.84)
  return 4.14+wide*(.136+limit*(turnoff+lane*.879+.207*noise(r.s*.152,side*3.4)))
}
// Two saddles break the short granite shoulder above the forest road.
// Both stem placement and the exposed rock use the same longitudinal
// profile so a trunk cannot stand on the vertical face of the cut.
export function graniteCut(d){
  if(d<=19565||d>=19901)return 0
  const gap=.72*band(19686,19713,19719,19739,d)+.52*band(19791,19801,19807,19822,d)
  return band(19565,19674,19831,19901,d)*(1.-gap)
}
export function graniteFoot(s){
  return 6.47+1.74*noise(.037*s,3.62)+.4*noise(.119*s,1.)
}
// Water surface and land are cut from the very same cross-section.
export function section(r,off){
  const a=abs(off), s=r.s
  const rim=smooth(3.58,5.28,a)
  const x=off+r.x
  const fresh=off>0&&r.lake>0
  const fan=fresh?r.shore:0
  const wet=fresh?r.lake*smooth(fan*.41,fan*.942+4.,a):
    r.coast*(off<0)*(1-r.notch*smooth(126,44,a))
  const rock=off<0?r.left:r.right
  const n0=noise(x*.0028,s*.0027)
  const n1=noise(x*.019,s*.013)
  const n2=noise(x*.084,s*.092)
  const n3=noise(x*.46,s*.54)
  const sweep=r.snow?noise(.16*(a-.076*s)+n1*.17,s*.032):.5
  const plough=smooth(3.69,4.6+.65*n2,a)*smooth(9+2*n1,4.6,a)
  const snowdrift=r.snow*(1.-r.lamps)*(.81*plough*(.22+.93*n2+.225*n3)
    +smooth(4.65,9.3,a)*smooth(38,8.9,a)*(.83*sweep+.515*n2+.052*n3))
  const pull=(a<16||fresh&&fan>0)&&a>3.55?Math.max(0,verge(r,Math.sign(off))-4.41):0
  const shoulder= -.052*rim-.183*smooth(4.7+pull,7.6+pull,a)+.175*smooth(7+pull,14+pull*.48,a)+snowdrift
  const variation=(n3-.47)*(.046+.152*smooth(4.47+pull,6.56+pull,a))*rim*smooth(46,19,a)+
    (n2-.48)*.98*smooth(4.8+pull,14,a)*smooth(141,48,a)+
    (n1-.49)*4.4*smooth(6,70,a)*smooth(458,175,a)+(n0-.53)*45*smooth(10,380,a)
  // Broad ribs are continuous along strike. Reduce the bandwidth in
  // proportion to the ground grid pitch. Short waves on coarse, distant
  // terrain otherwise turn each sample into an implausible vertical fin.
  const worn=smooth(26,89,a)
  const folded=noise(.0061*s+.0034*x,.0053*x-.002*s)
  const plate=mix(n1,.5*folded+.27*n1+.23*n0,worn)
  const breakage=mix(n2,.47+.135*(n1-.47),worn)
  const wall=smooth(9+6*n0,80+n1*10,a)*rock
  const knoll=(.137+.78*plate+.33*folded+.145*breakage)*wall*66+
    (15+73*n0+15*folded)*rock*smooth(51,432,a)
  // Glacial wall eroded along dipping hard strata. Bias towards the cliff
  // on the inland side. Vary its setback over tens of metres.
  const ledge=rock*(.28+.92*noise(s*.012,.061*off/(1.+a*.017)))
  const ramp=6.27+n1*5.43+n2*1.12
  const grain=mix(n3,.51,smooth(14,30,a))
  const stone=rock*smooth(5.9+n1*1.7,16.5+5*n0,a)*(3+7*plate+1.8*grain)
    +ledge*(11+plate*11+4.2*breakage)*smooth(ramp,ramp+5.7+6*n0,a)
  const ridge=rock*(.58-abs(breakage-.58)*2.1)*smooth(6.5,34,a)*(7+grain*9)
  const aspect=off<0?1:-1
  const moraine=r.opening*smooth(5,109,a)*(smooth(17,229,a)*
    (67*n0+38*folded+9*plate-31)-5.5*aspect-1.5)
  const swale=r.opening*smooth(6,42,a)*smooth(389,39,a)*(7.5*plate+3.8*folded-4.)
  const outwash=r.opening>0?noise(.019*x+.012*s,.039*s-.008*x):.5
  const shelf=r.opening*smooth(8,58,a)*smooth(430,145,a)*(
    6.37*smooth(.41,.693,.68*n1+.32*outwash)-3.25+3.54*(n1-.52)+1.62*(breakage-.52))
  const bottom=(off>0?4.1:-.6)-r.h-1.25-n1*3.3-smooth(23+fan,147+fan,a)*19
  // Debris comes to rest in the sheltered angle under the cutting.
  // The lip varies along the road and dies away as the face steepens.
  let talus=0
  if(rock>.14&&a>4.77&&a<24){
    const basin=noise(.023*s+.012*a,4.376)
    const toe=5.04+2.41*basin+.49*n2+.145*n3
    const angle=.278+.429*basin+.108*n2
    const scatter=.141*(n3-.51)+.194*(n2-.55)
    const wedge=Math.max(0,angle*(a-toe)+scatter)
    const debris=wedge-smooth(5.41,10.41,a)*.57*Math.max(0,stone)
    talus=smooth(.14,.63,rock)*smooth(19,10.,a)*Math.max(0,debris)
  }
  let land=shoulder+variation+stone+knoll+ridge+moraine+swale+shelf+talus
  // The grade above the cutting used to inherit one horizon from the
  // road cross section. Break it into spurs and hollows across the hill.
  // Work on the high ground before the river and estuary cut their beds.
  if(off>36&&off<734&&(r.coast||r.wood)){
    const exposed=Math.max(r.coast,r.wood*.81)*smooth(36,108,off)*smooth(734,428,off)*smooth(6,37,land)
    const dip=x+.27*s+36*folded
    const spur=noise(.0091*dip,.0043*s-.0016*x)
    const gully=noise(.0183*x-.0036*s,.0078*s+.27*spur)
    const hollow=smooth(.189,.018,abs(spur-.45))
    land+=exposed*(25*(spur-.51)+15*(gully-.49)+8*(n1-.47)-15*hollow)
  }
  // Seen from above, the outer columns can form a second, level
  // skyline. Use broad folds here where columns are 100–290 m apart.
  if(off>370&&off<1480&&r.coast){
    const inland=r.coast*band(370,578,950,1480,off)*smooth(9,47,land)
    const range=noise(.0027*x+.0007*s,.0038*s-.0009*x)
    const saddle=noise(.0017*x-.0021*s,.0054*s+.0019*x)
    const spur=noise(.0037*x+.0015*s+.4*range+9,.0075*s-.0015*x+.61*saddle)
    land+=inland*(56*(range-.47)+39*(saddle-.52)+48*(spur-.52))
  }
  // Walls of the hanging valleys. Radial drainage flares into aprons
  // near the foot of the slope and exposes bedrock above them. Keep
  // the smallest gullies on the more closely sampled part of the grid.
  let crags=0
  if(r.alpine>0&&a>24&&a<790){
    const exposed=r.alpine*smooth(24,178,a)*smooth(790,389,a)
    const dip=s+.312*x+39.*(folded-.5)+15.*(n0-.5)
    const shoulder=noise(.0117*dip,.006*x+.0027*s)
    const joint=noise(.0203*dip-.0037*x,.0091*x-.0012*dip)
    const fine=smooth(402,144,a)
    const channel=abs(joint-.453)
    const chute=1.-smooth(.029,.238,channel)
    const crown=smooth(.32,.74,.64*shoulder+.64*channel+.15*plate)
    const flow=noise(.029*s+.0083*x+.631*joint,.014*x+.025*dip)
    const ribs=22*(shoulder-.47)+17*(crown-.36)+12*(plate-.451)
    const gouge=(8.7+8.6*folded)*chute*(.46+.54*smooth(71,349,a))
    const fluting=fine*(9.72*(flow-.516)-5.73*smooth(.216,.023,abs(flow-.714)))
    const limit=band(9908,10453,15741,16530,r.d)
    const weight=limit*exposed*(.493+.434*r.opening+.233*rock)
    land+=weight*(ribs+fluting-gouge)
    crags=weight*(.09+.46*crown+.37*chute)
  }
  if(a>105&&(r.d<5260||r.d>31500)){
    const foreland=smooth(105,367,a)*smooth(904,526,a)*
      (smooth(5260,3610,r.d)+smooth(31500,32380,r.d))
    const scar=noise(.0084*s-.00181*x,.0041*x+.00164*s)
    const ridge=1-2*abs(noise(.013*s-.0034*x,n0*.72+.00487*x)-.44)
    land+=foreland*(15.75*(scar-.53)+7.71*(ridge-.57)+3.14*(n1-.52)-2.21)
  }
  // Forested granite shoulders above the river. Keep the relief
  // continuous across the two tiles outside the limits of the channel.
  if(r.d>16900&&r.d<18273&&a>34&&a<878){
    const t=smooth(34,231,a)*smooth(878,540,a)*band(16900,17507,17928,18273,r.d)
    const block=noise(x*.0086+s*.0023,s*.00791)
    const crest=1.-2.*abs(noise(s*.0059,x*.0046+.286*folded)-.5)
    const ridge=38*(plate-.44)+28*(block-.54)+11*(n1-.48)
    const spur=smooth(.193,.861,crest)*(39.+52.*folded)
    const grade=off<0?.18+.545*smooth(197,467,a):.058+.261*smooth(334,520,a)
    land+=t*grade*Math.max(-2.,spur+ridge+7.)
  }
  if(fresh&&fan>0){
    // A gravel parking strip has the same camber as the road, including
    // its full widened shoulder. The drop to the water starts behind it.
    const lip=4.84+pull+.94*n1
    const u=Math.max(0,a-lip)
    const slope=u/(21.+fan*.94)
    const lead=1.-Math.exp(-slope*2.39)
    const drop=(4.1-r.h)*lead*.954
    // Successive high stands of the lake leave shingle steps, cut
    // by small streams. Let projecting prows alternate with inlets.
    const toe=r.h+drop-4.1
    const bars=noise(.036*s+.009*x,.066*x-.023*s)
    const bow=noise(.0087*s,.031*x+.008*s)
    const channel=1.-smooth(.059,.231,Math.abs(bars+.17*n1-.526))
    const bench=1.687*smooth(.52,1.87,toe)*smooth(7.4,2.,toe)
    const wash=1.91*(n2-.45)+4.93*(n1-.44)+4.5*(folded-.42)
    const ledges=2.8*noise(s*.016+a*.022,22.65)
    const beach=smooth(9.1,.0,toe)
    const debris=(wash+ledges-2.97)*(1.-.38*beach)+
      3.21*(bars-.413)+3.41*(bow-.537)+.64*(n3-.473)-.881*channel+.66*bench
    const bank=drop+debris*smooth(1.63,23,u)
    land=mix(land,bank,smooth(.0,6.26,u)*smooth(5,28,fan))
  }
  let hillside=0
  if(off<0&&r.lake>0&&a>5.18){
    // Only the strip near the water follows the road engineer's grade.
    // The uncut slopes are older, fluted moraine and slumped material
    // under steep outcrops. Shallow gullies link up on the way downhill.
    const t=r.lake*smooth(5.18,43,a)*smooth(778,254,a)
    const dip=s+.31*off+77*folded+28*n1
    const face=noise(.0064*dip,.0061*x)
    const buttress=noise(.0107*dip-.0037*x,.0042*x+.0039*s)
    const ridge=1.-2.*abs(noise(.0227*dip,.0087*x)-.5)
    const runnel=abs(noise(.041*s-.0157*a+1.47*n1,.0152*x)-.53)
    const swale=smooth(.179,.013,runnel)
    const spur=(ridge-.5)*9.92+(face-.51)*29+(buttress-.47)*21+8.7*(n1-.49)
    const foldedSlope=.181+.204*folded+.048*buttress
    const bed=Math.min(a,273)*foldedSlope+spur*(.46+.777*smooth(24,172,a))+
      (n0-.33)*48+13.84*(plate-.58)-.532*swale*Math.min(a*.135,13)
    const rib=9.*(n1-.46)+1.984*(n2-.43)-(2.46+2.72*ridge)*swale
    const dry=t*r.pasture
    land+=dry*(foldedSlope*Math.min(166,a)+.263*spur+rib)
    const above=r.lake*smooth(39,193,a)
    const deep=bed+(.39+buttress)*(24.*smooth(.266,.76,face)+14.*n1)*smooth(45.,175.,a)
    const foot=6.+Math.max(.0,deep-6.)*smooth(1130,498,a)
    land=mix(land,foot,above)
    // Tuck the underside of the roadside slope into the surveyed
    // spur. Contact with the verge stays on the fine local geometry.
    const survey=band(4102,4570,5108,5551,r.d)*smooth(83,273,a)
    land*=1.-.563*survey
    const bench=band(3800,4570,8220,9110,r.d)*smooth(81,251,a)*smooth(734,473,a)
    // Furrows no narrower than a few samples of the distant ground
    // mesh keep their silhouette when the closest tile changes.
    if(bench>0){
      const groove=noise(.031*off+.018*dip,.034*s+.009*off)
      land+=bench*(14.3*(n1-.46)+10.7*(groove-.491)+7.17*(ridge-.57))
    }
    hillside=t*(.234+.48*swale+.21*face+.357*(1.-r.pasture))
  }
  const margin=5.28+.384*fan+pull
  const foot=18+19*n0+4*n2+fan*1.14+(fresh?.858*Math.max(0,r.h-11):0)
  const shelfBreak=fresh?smooth(7.,48.,fan)*(7.1*(n1-.51)+18.3*(folded-.46)+4.13*(n2-.5)):0
  let bank=mix(land,bottom,smooth(margin,foot+shelfBreak,a)*wet)
  if(fresh&&a>7.1&&a<92&&r.d>6040&&r.d<8070){
    // On the narrow stretches the road follows the crest of a lateral
    // moraine. Washouts cut oblique gullies in the face. At the toe
    // the dislodged gravel projects a little way into the water.
    const crest=band(6040,6560,7580,8070,r.d)*smooth(28.,4.2,fan)
    const mask=crest*smooth(7.1+pull,15.1+pull,a)*smooth(92.,45.,a)
    const channel=noise(.043*s+.022*a+.44*n1,.019*a-.007*s)
    const wash=smooth(.168,.008,abs(channel-.448+.097*(n2-.5)))
    const ridge=noise(.016*s-.0048*a,.039*a+.011*s)
    const toe=4.1-r.h-bank
    const outwash=smooth(-4.6,.75,toe)*smooth(3.4,.41,toe)
    const bed=4.33*(ridge-.484)+1.68*(n2-.456)+.282*(n3-.38)
    const scour=wash*(1.26+.68*ridge)
    bank+=mask*(bed-scour+outwash*(.71*wash+1.84*ridge))
    hillside=mask*(.284+.575*wash+.174*(n2-.5))
  }
  if(off>18&&r.d>9560&&r.d<11105){
    // Across the upper delta the coarse roadside grid folds under
    // the surveyed moraine. Keep the outwash level with the lake
    // and vary the coast by channel. Hide the join below the bars.
    const w=band(9560,9910,10555,11105,r.d)
    const rib=noise(.00411*s+.012*x,.0023*x-.007*s)
    const flood=noise(s*.048+.013*x,.021*x-.012*s)
    const bend=28.*(rib-.48)+97.*(n0-.545)+13.3*(n1-.491)
    const u=a-92.-bend-23.*(flood-.571)+(r.d-10033.)*.184
    const shelf=4.1-r.h+2.46*(n1-.54)+2.91*(rib-.49)+3.71*(folded-.515)+.866*(flood-.513)
    const beach=shelf+12.*smooth(11.,-56.,u)+3.26*smooth(-38.,-49.,u)-5.27*smooth(26.,121.,u)
    const lobe=beach+smooth(9971,10433,r.d-bend)*(12.+17.5*folded+4.3*(n1-.418))
    const bar=4.1-r.h-11.+8.*(folded-.5)
    const gravel=mix(lobe,bar,smooth(148,314,a+.63*bend))
    hillside=smooth(4.,41.,a)*w*(.134+.731*smooth(.346,.71,flood*.31+folded*.67+.29*n1))
    bank=mix(bank,gravel,w*smooth(18.,99.,a))
  }
  if(off<0&&r.coast>0&&a>4.85){
    const tide=smooth(.344,1.,wet)
    if(tide>0)bank=mix(bank,strand(r,a,x,4.85+pull,land,n1,n2,n3),tide)
  }
  if(off>4.15&&off<615&&r.d>24741&&r.d<25834){
    const tidal=crossings[3]
    const axis=(tidal.from+tidal.to)*.5+bend(-a,tidal.from)
    if(abs(r.d-axis)<359.)bank=inlet(r,a,axis,bank,n1,n2)
  }
  let lower=bank, gravel=0, river=0,bankRock=0
  if(r.crossing&&a<r.crossing.span) {
    const c=r.crossing,reach=(c.to-c.from)*.5
    const course=off*c.flow
    const meander=noise(course*.0067,c.from)*.38-.19
    const centre=c.from+reach+bend(course,c.from)
    const gorge=c.gorge?smooth(29.,102.,a):c.estuary&&off>0?.811*smooth(13,49,a):0
    const radius=reach*(.65+.042*sin(.119*course)+meander)*(1.-.185*gorge)
    const u=(r.d-centre)/radius
    const erode=noise(course*.141,s*.188)
    const edge=abs(u)+.173*(n1-.5)+.103*(n2-.45)
      +.068*(erode-.481)+.031*(n3-.5)
    const taper=smooth(c.span,c.span*(c.gorge?.774:.67),a)
    const cut=gorge>0?gorgeRelief(s,x,a,n1,n2):.5
    const ledge=gorge*(cut-.5)
    const edgeRock=edge+.397*ledge
    river=smooth(1.66+.636*gorge,.788,edgeRock)*taper*mix(r.bridge,1,smooth(5,28,a))
    // Braided shallows and shoals. The main channel threads through bars
    // left at different heights. Broken water occupies only the shoal crests.
    const bar=a>0?.89*noise(course*.022,s*.061):.5
    const braid=.36*sin(course*.083+c.from)+.12*cos(course*.182)
    const pool=1.92*smooth(.53,.23,abs(u-braid-.23))+.99*smooth(.41,.16,abs(u+.23+braid))
    const shelf=.387*noise(x*.087,s*.117)+.613*noise(x*.203,s*.139)
    const riverWall=(.42+.85*erode)*smooth(.682,1.12,edge)*smooth(1.68,1.1,edge)
    const tumble=riverWall*((shelf-.44)*10.17+(n3-.508)*2.67+1.1*(n1-.47))
    const bed=c.water-r.h-.32-pool+1.08*Math.pow(edge,3)+.89*(n3-.47)+1.27*(n2-.5)+.93*(bar-.45)+tumble
    bankRock=(.97*riverWall+.54*smooth(.79,1.12,edge)*smooth(1.88,1.26,edge))*taper*
      smooth(5.9,21,a)*smooth(4.3,21,bank+r.h-c.water)
    // The estuary loses its banks outside the bar. Keep the tidal
    // channel through the shingle, then merge back into the ocean bed.
    const salt=c.estuary?smooth(65,206,course):0
    lower=mix(bank,bed,river*(1.-salt))
    if(gorge>0){
      const outcrop=smooth(.68,1.22,edgeRock)*smooth(2.6,1.49,edgeRock)
      const layer=9.3*smooth(.39,.63,cut)+6.1*(n2-.54)+7.2*(n1-.42)-5.7
      const stratum=smooth(.225,.716,noise(x*.038,(lower+s*.221)*.13))
      lower+=taper*gorge*outcrop*(layer+3.68*stratum)
      bankRock=Math.max(bankRock,taper*gorge*outcrop*(.49+.47*stratum))
      // On the inside of a meander the river leaves an old terrace.
      // Low benches support pines. The opposite, cut bank stays steep.
      const slip=smooth(.16,.64,plate+.16*cut)*smooth(27,66,a)
      const terrace=taper*gorge*smooth(.57,1.02,edge)*smooth(2.55,1.25,edge)
      const bankSide=smooth(.341,-.43,u*Math.sign(course))
      const lee=smooth(197,245,a)*smooth(339,275,a)
      const inner=mix(bankSide,1.,lee*.71)
      const shelfHeight=c.water-r.h+2.31+9.7*Math.max(0,edge-1.04)
        +6.2*(cut-.48)+.89*(n2-.49)+.62*(n3-.51)
      const bench=terrace*slip*(.28+.713*inner)
      lower=mix(lower,shelfHeight,bench)
      const exposed=taper*gorge*smooth(1.1,1.5,edge)*smooth(3.07,1.93,edge)*(1.-bench)
      const shear=s+.427*x+.148*lower
      const joint=noise(.044*shear,.025*x-.039*lower)
      const dip=noise(.032*s+.21*joint,.062*lower+.009*x)
      const scar=smooth(.319,.683,dip+.379*(cut-.5))
      const crease=1.-smooth(.027,.246,abs(joint-.436))
      const prism=24.6*(joint-.394)+14*(cut-.48)+11*(scar-.54)-6.3*crease
      lower+=prism*exposed
      bankRock=Math.max(bankRock,exposed*(.481+.36*joint+.166*scar))
      bankRock*=1.-.746*bench
      const run=Math.max(0,(edge-.79)*radius)
      const pitch=.338+.24*folded+.101*joint
      const floor=run*pitch*(.848+.0033*run)
      const patch=smooth(-.053,.569,inner)*taper*gorge*smooth(.641,.92,edge)
        *smooth(126.,61.,run)*(.89+.109*noise(x*.022,s*.026))
      const field=smooth(.181,.621,noise(.011*x,.021*s+.031*(3.9*cut+2.42*joint)))
      const channel=c.water-r.h+floor+(.326+.674*smooth(4.,24.,run))*(
        .367*prism+9.83*(field-.572)+5.7*(cut-.42)-2.92*crease)
      lower=mix(lower,Math.min(lower+4.31,channel),patch)
      bankRock=mix(bankRock,Math.max(.036,.52*(1.-field)+.23*crease),patch)
    }
    gravel=river*smooth(3.28,.6,lower+r.h-c.water)
  }
  let chute=0
  if(r.cataract&&off<0){
    const c=r.cataract,z=abs(r.d-c.s)
    chute=smooth(49+n1*40,8+n2*12,z)*smooth(114,23,a)
    const channel=smooth(c.width*.55,c.width+5,z)
    const stream=c.height*(.29*smooth(8.24,11.72,a)+.034*smooth(11.,14.,a)+.652*smooth(15.43,20.49,a)+.033*smooth(20,24,a))
    const gutter=smooth(4.92,6.26,a)*smooth(8.7,6.2,a)
    const apron=(.48+smooth(4,6.4,z)*.58)*(.31*n3+.34*n2)*smooth(4.6,7.1,a)
    const cliff=stream-.81*gutter+apron+smooth(7.,16.,a)*channel*(21*n2+7*n3-6)
    lower=mix(lower,cliff,chute)
  }
  let rockCover=Math.max(crags,.754*hillside,rock*(1.-river*river))+.87*bankRock
  if(off>6.3&&off<37&&r.d>19565&&r.d<19901){
    const crop=graniteCut(r.d)
    const spine=noise(.037*s,3.62),joint=noise(.119*s,.123*a)
    const seam=noise(.653*s,.587*a)
    const reach=a-graniteFoot(s)
    // A lower bench and a taller sheet with a recess between them.
    const rise=.39*smooth(0,1.81+.861*spine,reach)+.61*smooth(1.63,4.34+1.41*spine,reach)
    const thick=5.82+3.46*spine+1.04*(joint-.5)
    const splits=(.521*(seam-.5)+.54*(joint-.5))*smooth(-.12,1.74,reach)*smooth(22,14,a)
    lower+=crop*(thick*rise*smooth(37,13,a)+splits)
    rockCover=Math.max(rockCover,crop*smooth(-.37,.61,reach)*smooth(18,12.3,a)*(.76+.134*spine))
  }
  const y=r.h+lower-smooth(770,1900,a)*(120+r.h+knoll)
  return {y,rock:Math.min(1,rockCover),wet,gravel,river,chute}
}

// Erosion is jointly controlled by cross joints and persistent long
// fractures. At a distance avoid cutting short waves into the sparse grid.
function gorgeRelief(s,x,a,fine,chips){
  const line=.029*s+.041*x
  const split=noise(.0081*x-.022*s,line+.259*fine)
  const flank=noise(.0375*x+.01*s,.027*s-.021*x+.72*split)
  return .417*split+.426*flank+.157*mix(chips,fine,smooth(56,211,a))
}

// Move the face of a road cut along strike, working in (distance, altitude)
// rather than projecting onto the roadbed. Split ledges at intersections
// between bedding planes, cross joints and the larger erosion channels.
export function bedrock(s,y,off,weight) {
  const a=abs(off)
  if(weight<.01||a<6.4||a>215)return 0
  const u=s+y*.38, v=y-.186*s
  const band0=noise(u*.043,v*.097)
  const shear=noise(u*.157,v*.41)
  const bed=noise(u*.12,v*.83+.47*band0)
  const chisel=noise(u*.795,v*1.43+shear*.58)
  const relief=5.82*(band0-.39)+2.6*(shear-.46)+1.33*(bed-.47)+.62*(chisel-.51)
    +1.6*(.28-abs(noise(u*.061,v*.031)-.56))
    -1.52*smooth(.38,.64,bed)-.94*smooth(.085,0,abs(shear-.39))
  // Dipping faces exposed in a cutting. Recess a slice of the wall
  // wherever a transverse joint meets the bedding, with a short overhang.
  const fracture=noise((u+v*.37)*.061,(v-.23*u)*.147)
  const step=noise((s-y*.37)*.089,Math.floor((y+.18*s+11*band0)*.182))
  const edge=.791*Math.abs(fracture-.5)
  const ledge=3.62*smooth(.116,.447,fracture)-1.41-2.81*smooth(.20,.03,edge)
  const ridge=(step-.475)*2.43+ledge+1.63*(noise((s-.324*y)*.091,1.71)-.45)
  const strata=layers(s,y)
  const escarpment=.827*relief+.756*ridge-1.887*strata
  const move=weight*smooth(6.42,10.8,a)*smooth(126,23,a)*escarpment
  const local=off>0&&a<26?band(19545,19624,19867,19921,mod(s,LENGTH)):0
  const setback=1.-.961*local*smooth(6.4,8.6,a)*smooth(26,16,a)
  return Math.sign(off)*Math.max(5.96-a,move)*setback

}
export function landY(s,off){return section(route(s),off).y}
export function tunnelShade(s) {
  const r=route(s)
  return r.tunnel
}
