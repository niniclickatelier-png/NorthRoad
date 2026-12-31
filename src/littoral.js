// West Coast. A succession of rocky capes, raised marine terraces,
// the river mouth and long, low bays. All distances are along the
// centreline. Keep the last appreciable climb outside the tunnel.
import {band,mix,smooth,noise} from './math.js'

export function capes(d){
  const north=band(21110,21850,22040,22830,d)
  const spit=band(22370,22686,22815,23252,d)
  const reef=band(23716,24079,24215,24774,d)
  const heel=band(24542,24990,25145,25480,d)
  const west=band(25391,26152,26390,27145,d)
  const last=band(27312,27970,28178,28849,d)
  const harbour=band(29048,29547,29713,30380,d)
  const strand=band(22675,23228,23508,23953,d)
  const shingle=band(24069,24604,24678,25043,d)
  const delta=band(24965,25212,25360,25701,d)
  const sand=band(26479,27108,27449,27857,d)
  const coves=band(28285,28811,29240,29763,d)
  const beach=Math.max(strand,.884*shingle,sand,coves)
  const crest=17*north+6*spit+9*reef+4*heel+21*west+12*last+9*harbour
  const x=-51*north-66*spit-78*reef-34*heel-108*west-83*last-76*harbour
  // Each terrace has a different width. The river mouth cuts broad
  // gravel bars into the lee of the cape. The tunnel reaches the rock.
  const shore=68*strand+36*shingle+52*delta+91*sand+37*coves
  // Overlapping toes need a continuous grade through the saddle.
  const low=beach+(1-beach)*delta*.42
  return {x,crest,low,beach,shore}
}

// Bed elevation on the exposed side. A boulder-armoured wave-cut
// platform sits seaward of the steep face. Where the road descends
// to gravel, the face recedes behind a series of old beach ridges.
export function strand(r,a,x,edge,land,grain,rock,spray){
  const u=a-edge
  if(u<=0)return land
  const {s,shore,beach}=r
  const wind=noise(.025*s+.017*x,.037*x-.009*s)
  const fold=noise(.009*s-.003*x,.014*x+.004*s)
  const arm=.6+.491*fold+.276*wind
  const toe=(.53*r.h+7.4+shore*.57)*arm
  const wall=smooth(0,toe,u)
  const floor=-.6-r.h
  const foreshore=toe+(5.2+shore*.362)*(.572+.526*wind+.417*fold)
  const shelf=(foreshore-u)*(.148-.044*beach)
  const lip=.161*(foreshore-toe)
  const cove=noise(.097*s-.046*x,.062*x+.097*s)
  const head=(fold-.43)*9.83+(wind-.468)*6.53+(cove-.521)*2.79
  const ridge=smooth(.18,.71,wind+.369*rock)*(2.7+3.27*fold)
  const boulders=(rock-.473)*1.43+(spray-.46)*.456+(grain-.55)*1.18
  const sand=.21*Math.sin(.814*u+.026*s+1.81*wind)+.52*(cove-.42)
  const reefs=(ridge-2.01+head)*(1.-beach)*smooth(131,43,u)
  const platform=floor+Math.min(4.2,shelf)+reefs+mix(boulders,sand,.792*beach)
  const cut=mix(Math.min(1.,land),floor+lip,wall)
  const fan=wall*(1.-wall)*(2.75*head+3.4*boulders+2.34*beach)
  const bedding=1.-smooth(.104,.38,Math.abs(wind+.36*cove-.634))
  const ribs=4.63*(bedding-.37)+4.11*(cove-.46)+1.86*(spray-.51)
  const scar=wall*(1.-wall)*ribs*2.15*(1.-beach)*smooth(1.86,6.7,u)
  const bluff=mix(cut+fan+scar,platform,smooth(.41*toe,1.2*toe,u))
  return mix(land,Math.max(floor-39.,bluff),smooth(0,3.1,u))
}

// Cut a pocket for the estuary into the larger coastal scarp. The inside
// of the bend holds low bars of recent alluvium. Harder beds break through
// the steeper, outer bank. Heights here are relative to the road.
export function inlet(r,a,axis,bank,fracture,chip){
  const station=r.d-axis
  const x=r.x+a,s=r.s
  const bend=noise(s*.0113+x*.0024,x*.00713)
  const line=noise(x*.0221+.217*bend,s*.0293-x*.0074)
  const outcrop=noise(s*.0337,x*.0217+s*.0122)
  const split=noise(s*.0567+.21*line,.041*x-.066*s)
  const fan=noise(.0087*x-.009*s,.016*x+.013*s)
  const vein=1.-smooth(.072,.269,Math.abs(split-.528))
  const run=Math.abs(station)-38-12.4*(line-.41)-16.6*(bend-.48)
  const crest=smooth(6,53,run)
  const roll=smooth(-5,22,run)
  const inside=smooth(-.37,.43,station/61.)*smooth(61,166,a)
  const heel=smooth(.22,.782,fan+.26*line)*(1.-.724*inside)
  const soft=2.7*roll+.171*Math.max(0.,run)+6.76*(line-.441)+3.42*(chip-.52)
  const steep=(11.2+13.7*fan+15.6*bend+14.*(outcrop-.553)-6.3*vein)*crest
  const ridge=(12.73*(fracture-.5)+8.52*(line-.39)-7.*vein)*roll
  const terrace=soft+heel*(steep+ridge+14.7*roll*crest)
  const lip=smooth(3.85,15.6,a)
  const surface=Math.max(1.,terrace)*lip
  const above=surface-r.h-.6
  return mix(bank,Math.min(bank+7.1,above),lip*smooth(263,74,run)*smooth(615,299,a))
}
