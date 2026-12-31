import {wgslFn,texture,vec2,positionWorld} from 'three/tsl'

// The road grid and the mountain survey intersect in the upper delta.
// Use one metre-scale coordinate system on both. The alpha channel is
// a Canterbury aerial footprint. At long range it supplies sub-grid
// detail where the elevation survey only has a post every seven metres.
export function riverbed(a,l,p){
  const broad=texture(a.clouds,p.xz.mul(12/9000)).rgb
  const bend=vec2(p.x.mul(.0041).add(p.z.mul(9/9000)),p.z.mul(24/9000).sub(p.x.mul(.002)))
  const channels=texture(a.meadow,bend.add(broad.rg.mul(.18))).bias(l.sampleBias.sub(.57)).a
  const bars=texture(a.meadow,p.xz.mul(.017)).bias(l.sampleBias.sub(.62))
  // Inverse of the 40 cm survey projection used by tools/outwash.py.
  const station=l.chart.sub(positionWorld.z).div(32400).fract().mul(32400)
  const off=p.x.sub(station.smoothstep(4600,13800).mul(3150))
  const uv=vec2(off.add(53).div(800),station.sub(10760).negate().div(1200))
  const braid=texture(a.bars,uv.clamp(.001,.999)).bias(l.sampleBias.sub(.73)).rgb
  return {bars,channels,broad,station,braid}
}

export const alluvium=wgslFn(`
fn outwashPlain(color:vec3f,station:f32,east:f32,height:f32,normal:vec3f,
  light:vec3f,sun:vec3f,detail:vec4f,channels:f32,cloud:vec3f,braid:vec3f)->vec3f{
  if(station<3780.||station>11400.||height>325.){return color;}
  let x=east-3150.*smoothstep(4600.,13800.,station);
  if(x<25.){return color;}
  let end=smoothstep(9100.,9880.,station)*(1.-smoothstep(10860.,11400.,station));
  let fan=smoothstep(3780.,4870.,station)*(1.-smoothstep(10040.,10640.,station));
  let site=max(fan*smoothstep(492.,947.,x),end*smoothstep(25.,120.,x));
  let ripples=detail.a-.5;
  let drift=channels-.5;
  let warp=cloud.r-.5;
  let bed=height+39.*drift+13.*ripples+66.*warp;
  let bar=end*(1.-smoothstep(10378.,10749.,station))*smoothstep(9568.,9827.,station)
          *(1.-smoothstep(552.,735.,x))*(1.-smoothstep(13.,69.,height));
  let braided=bar*braid.r;
  let relief=mix(.516+.19*warp,.473+.29*(braid.b-.5),bar);
  let skirt=smoothstep(.51,.889,normal.y)*(1.-smoothstep(39.,173.,bed));
  let flat=site*skirt*(.985-.599*smoothstep(37.,153.,height));
  let line=height-4.1;
  let stream=1.-smoothstep(.156,1.94,line+.688*ripples+.571*drift+relief-.49);
  let dry=smoothstep(.667,7.6,line+3.7*ripples+4.53*drift+1.1*(detail.g-.41));
  let growth=smoothstep(.271,.611,.496+.887*drift+.751*ripples+.427*warp+.493*(detail.b-.42));
  let shrubs=smoothstep(.161,.761,braid.g+.311*ripples+.24*drift+.261*(detail.g-.43));
  let brush=dry*mix(growth,shrubs,bar*.93)*(1.-.89*braided);
  let gravel=clamp(.976+2.18*ripples+1.08*drift+1.94*(detail.g-.41)+1.47*bar*(braid.b-.5),.164,1.6);
  let stone=mix(vec3f(.058,.065,.079),vec3f(.136,.139,.144),
    smoothstep(.24,.677,.46+.651*warp+.433*drift+.362*ripples));
  let tussock=mix(vec3f(.016,.019,.008),vec3f(.137,.113,.041),
    smoothstep(.28,.832,cloud.g-.736*ripples+.48*drift-.229*warp-.19*bar*(braid.g-.4)));
  // Sort the sediments along the old meanders. The exposed bed is a
  // mixture of fine pale silt, dark stones and the first islands of
  // moss. Windblown tussock reaches the bar only above the flood line.
  let fine=braid.b-.51;
  let track=detail.r-detail.b;
  let streak=1.36*fine+.84*ripples+.437*drift+.624*(detail.g-.446);
  let clasts=smoothstep(.097,.36,-streak+.411*(detail.r-.478));
  let run=smoothstep(.009,.181,streak+.54*track+.31*warp);
  let cobble=mix(vec3f(.021,.024,.031),vec3f(.18,.177,.164),.14+.86*run);
  let silt=mix(stone,vec3f(.138,.148,.151),.61*braided);
  let shingle=mix(silt,cobble,bar*mix(.19,.462,clasts));
  let carpet=mix(vec3f(.041,.043,.018),vec3f(.145,.106,.041),run);
  let pioneer=bar*dry*smoothstep(.014,.455,braid.g+.62*drift+.67*ripples-.57*clasts+.23*track);
  let exposed=mix(shingle,carpet,.69*pioneer);
  let sod=mix(tussock,vec3f(.025,.027,.011),bar*clasts*.571);
  let reliefGrain=clamp(1.+bar*(1.76*(detail.g-.473)+.692*fine-.337*clasts),.566,1.27);
  let deposit=mix(exposed,sod,brush)*gravel*reliefGrain*(1.-.52*stream);
  let sky=vec3f(.171,.232,.318)*(.477+.54*normal.y);
  let daylight=light*max(.0,dot(mix(normal,vec3f(0.,1.,0.),.323),sun));
  return mix(color,deposit*(sky+daylight),flat);
}`)
