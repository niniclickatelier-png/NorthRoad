import {waves} from './waves.js'
import {retireMesh} from './warmup.js'
import {setBounds} from './relief.js'
import * as T from 'three/webgpu'
import {wgslFn,attribute,varying,texture,sampler,cubeTexture,uv,positionGeometry,positionLocal,positionWorld,cameraPosition,vec2,vec3,vec4,uniform} from 'three/tsl'
import {LENGTH,mod,smooth,phaseRate,crossings} from './route.js'
import {lakes} from './basin.js'
import {waterReach} from './route-assets.js'
import {air,clearAir,seaLine} from './light.js'
import {horizontalMirror} from './mirror.js'

// Two trains from the Tasman Sea. Crest lines turn to follow the depth
// contours in the breaker zone. Wave coordinates are local to this basin
// and do not depend on the car's floating origin.
const swellPhase=wgslFn(`
fn wavePhase(xz:vec2f,edge:f32,t:f32)->vec2f{
  let refracted=mix(xz.x,-edge,.63);
  let q=vec2f(refracted,xz.y);
  let a=dot(q,vec2f(.204,.039))-t*.916+.62*cos(.084*xz.y-.137*t)+.493*sin(.061*xz.x-.02*xz.y);
  let b=dot(q,vec2f(.315,-.071))-t*1.28+.933*sin(.113*xz.y-.19*t);
  return vec2f(a,b);
}`)
// Wind is advected in two directions. Capillaries filter out faster with
// distance than the broad, slow swells.
// In the outflows a broken surface is driven by the measured height of
// the bed. Crests are persistent over bars, while the foam advects away.
const lift=wgslFn(`
fn rise(q:vec3f,v:vec2f,depth:f32,t:f32,flow:vec4f,beach:f32)->vec3f{
  if(v.y>.99){
    let u=wavePhase(q.xz,beach,t);
    let edge=(1.-smoothstep(48.,123.,beach))*smoothstep(-.63,2.,depth);
    let crest=sin(u.x)-.22*cos(2.*u.x)+.37*sin(u.y);
    return q+vec3f(0.,.371*edge*crest,0.);
  }
  let rapid=1.-abs(v.y);
  let shoal=1.-smoothstep(.28,1.86,depth);
  let a=v.x+q.z*.437;
  let eddy=sin(.873*a-t*1.71)+.64*sin(.741*v.x-.916*q.z-2.71*t);
  let crest=.5+.5*sin(v.x*1.391+sin(q.z*.836)+.347*eddy+.37*sin(q.z*1.813+v.x));
  let jump=flow.w;
  let rollers=(crest*crest-.37)*(.036+.124*shoal+.32*jump);
  let dy=rapid*(eddy*(.037+.069*flow.z)+rollers+.236*jump-.042);
  return q+vec3f(0.,dy,0.);
}`,[swellPhase])
const ripple=wgslFn(`
fn wave(p:vec3f,eye:vec3f,region:vec2f,t:f32,noise:vec3f,detail:vec3f,field:vec4f,gust:f32,flow:vec4f,surge:vec3f,spectrum:texture_2d<f32>,sm:sampler)->vec3f{
  let d=length(eye-p);
  let sea=max(0.,region.y);
  let river=1.-min(1.,abs(region.y));
  let q=p.xz;
  let swell=vec2f(cos(dot(q,vec2f(.63,${phaseRate(.17)}))+t*.86),sin(dot(q,vec2f(-.11,${phaseRate(.45)}))+t*.74));
  let capillary=vec2f(sin(dot(q,vec2f(2.,${phaseRate(3.3)}))-t*1.8),cos(dot(q,vec2f(3.4,-${phaseRate(1.5)}))+t*1.9));
  let a=(noise.rg-.5)*vec2f(.092,.162);
  let b=(detail.rb-.5)*vec2f(.184,.223);
  let gradient=(swell*.009+a)/(1.+.0045*d)+(capillary*.016+b)/(1.+.019*d);
  let wind=smoothstep(.13,.74,noise.g+.15*detail.r);
  let openWater=max(0.,sea);
  let lee=.29+.921*gust;
  let riffle=.38+.827*flow.z+.63*flow.w;
  let v=gradient*(.212*lee+river*2.37*riffle+.44*openWater)+
        field.xy*((.29+wind*.275)*lee+1.79*openWater+river*1.68*riffle)/(1.+d*.0048);
  let surf=(cos(surge.xy)+vec2f(.49,.14)*sin(2.*surge.xy))*vec2f(.106,.068);
  let waveSlope=-vec2f(surf.x+surf.y,.23*surf.x-.322*surf.y);
  var slope=v+waveSlope*sea*(1.-smoothstep(48.,121.,surge.z))/(1.+.00227*d);
  let footprint=max(length(dpdx(q)),.46*length(dpdy(q)));
  if(region.y < -.01 && footprint<2.91){
    // Wind lifts little trains of short waves between the bigger crests.
    // Rotate both the sampling position and its gradient. Whole numbers
    // of periods in 9 km keep all three scales continuous across datums.
    let a=(q.x*vec2f(1099.,-447.)+q.y*vec2f(447.,1099.))/9000.;
    let b=(q.x*vec2f(2129.,1691.)+q.y*vec2f(-1691.,2129.))/9000.;
    let slopeA=textureSampleLevel(spectrum,sm,a+t*vec2f(.045,.019)+.125*field.xy,0.).xy;
    let slopeB=textureSampleLevel(spectrum,sm,b+t*vec2f(.084,-.023)+.093*slopeA,0.).xy;
    let shortA=vec2f(.926,.377)*slopeA.x+vec2f(-.377,.926)*slopeA.y;
    let shortB=vec2f(.783,-.622)*slopeB.x+vec2f(.622,.783)*slopeB.y;
    let scale=vec2f(1.)-smoothstep(vec2f(.044,.018),vec2f(1.19,.395),vec2f(footprint));
    let chop=.18+1.12*gust+.261*wind;
    let fetch=.5+.56*smoothstep(4.,56.,region.x);
    let strength=(1.-smoothstep(1.331,2.91,footprint))*chop*fetch*smoothstep(.03,1.,-region.y);
    slope+=((shortA*.742*scale.x+shortB*.61*scale.y)+field.xy*.395)*strength;
  }
  return normalize(vec3f(slope.x,1.,slope.y));
}`)
const mirrored=wgslFn(`
fn projected(p:vec3f,n:vec3f,eye:vec3f,mirror:texture_2d<f32>,sm:sampler,project:mat4x4f,fallback:vec3f,level:f32,gust:f32,region:f32,wind:vec3f)->vec3f{
  let v=project*vec4f(p,1.);
  let st=v.xy/max(.01,v.w)*vec2f(.5,-.5)+.5;
  let edge=max(abs(st.x-.5),abs(st.y-.5));
  let d=max(.01,length(eye-p));
  let angle=(eye.y-p.y)/d;
  let lift=dot(n.xz,(p.xz-eye.xz)/d);
  let spread=vec2f(dpdx(lift),dpdy(lift));
  var sample:vec3f;
  if(region < -.01){
    // Distort in the plane of incidence. In particular the same wave
    // seen along or across the valley can't shift the image the same way.
    let incident=(p-eye)/d;
    let flat=vec3f(incident.x,angle,incident.z);
    let ray=reflect(incident,n);
    let broad=smoothstep(14.,279.,d)*(.23+.83*gust);
    let capillary=dot(flat.xz,wind.rb-.5)*(.016+.051*gust);
    // From the submerged mirror eye, directions below the distant
    // shore see the *back* of the mountains through the near clip plane.
    // Integrate only the exposed side of a glancing wave, smoothly
    // compressing the lower half of the footprint against the horizon.
    // The unresolved part of a slope widens the reflected lobe. Large
    // cloud highlights would otherwise switch on and off over one pixel.
    let rough=.0022+.015*broad+.009*gust*smoothstep(6.,27.,d);
    let sigma=sqrt(rough*rough+min(.000938,.35*dot(spread,spread)));
    let limit=min(angle,(eye.y-p.y)*.0012)+.001+.52*sigma;
    let bend=ray.y+capillary-limit;
    let visible=.5*(bend+sqrt(bend*bend+3.*sigma*sigma));
    let bounce=vec3f(ray.x,limit+visible,ray.z);
    // Start at the projection of this parcel, even when this mirror
    // was captured one frame earlier. The homogeneous ray offset is
    // independent of translation of the camera and the floating origin.
    let c=v+project*vec4f((bounce-flat)*d,0.);
    let slope=project[1]*d;
    let r=c.xy/max(.01,c.w);
    let centre=r*vec2f(.5,-.5)+.5;
    let axis=(slope.xy-r*slope.w)*vec2f(.5,-.5)/max(.01,c.w);
    let span=axis*sigma;
    let radius=(.00056+length(span)*.391)*f32(textureDimensions(mirror).y);
    let mip=max(0.,log2(radius));
    let a=textureSampleLevel(mirror,sm,centre-axis*min(visible*.83,sigma*1.31),mip+.34).rgb;
    let b=textureSampleLevel(mirror,sm,centre,mip).rgb;
    let upper=textureSampleLevel(mirror,sm,centre+1.52*span,mip+.68).rgb;
    sample=.24*a+.457*b+.303*upper;
  }else{
    let waves=n.xz*vec2f(.307,1.18)*clamp(.246+angle*7.,.243,1.);
    sample=textureSampleLevel(mirror,sm,clamp(st+waves,vec2f(.001),vec2f(.999)),0.).rgb;
  }
  let valid=(1.-smoothstep(.39,.49,edge))*(1.-smoothstep(.355,.451,abs(level-p.y)));
  return mix(fallback,sample,valid);
}`)
const outwash=crossings.find(c=>c.outwash)
const glacial=wgslFn(`
fn glacial(p:vec3f,eye:vec3f,site:vec2f,n:vec3f,light:vec3f,gold:f32,reflected:vec3f,noise:vec3f,detail:vec3f,
   depth:f32,sounding:f32,pebbles:vec3f,visible:f32,wind:vec4f,gust:f32,silt:f32,flow:vec4f,breakers:vec4f,raft:vec3f,station:f32,
   inflow:vec2f,ocean:f32,lut:texture_2d<f32>,sm:sampler)->vec3f{
  let v=normalize(eye-p);
  let distance=length(eye-p);
  let river=1.-min(1.,abs(site.y));
  let sea=max(0.,site.y);
  // The tile worker measures the near bed. At the far bank also test
  // the actual assembled relief behind the lake, right up to its surf.
  let glacier=(1.-river)*(1.-sea);
  let shoreTest=glacier*smoothstep(85.,158.,site.x);
  // Where the river branches, use the 1.76 × 1.32 m survey texels.
  // Across the feather retain depths in metres, not in encoded space.
  let branch=smoothstep(9320.,9810.,station)*(1.-smoothstep(10470.,10825.,station))
             *smoothstep(1466.,1570.,p.x)*(1.-smoothstep(2670.,2805.,p.x));
  let bedrock=40.*mix(sounding*sounding,inflow.x*inflow.x,branch);
  let bottom=mix(depth,min(depth,bedrock),shoreTest);
  let z=max(.043,bottom+.36*(noise.b-.535)+.17*(detail.g-.56)+wind.z);
  let pigment=.7*noise.g+.29*detail.b+.17*noise.r;
  let colour=smoothstep(.16,.79,mix(pigment,.322*noise.g+.267*detail.b+.278*noise.r+.242*gust+.031,glacier));
  // Suspended flour scatters blue-green even in shade. Deeper water
  // absorbs red first. Near the shore the riverbed shows through.
  let lightPath=z/max(.67,abs(v.y));
  let trans=exp(-mix(vec3f(.219,.138,.095),vec3f(.387,.113,.083),sea)*lightPath);
  let deep=mix(vec3f(.148,.302,.318),vec3f(.009,.036,.058),sea);
  let edge=mix(vec3f(.337,.551,.506),vec3f(.047,.143,.161),sea);
  let turbidity=.51*colour+.21*noise.b+.28*gust;
  let body=mix(deep,edge,trans)*mix(.796+.396*turbidity+.105*noise.b,.935+.133*turbidity+.035*noise.b,glacier);
  let bed=pebbles*pebbles*vec3f(.413,.428,.35)*(.5+.53*noise.g);
  // In the shallows, grey rock flour picks up the colour of the
  // submerged stones. Open water between the heads is a deeper blue.
  // A plume travels down the near shore from the head of the lake,
  // thinning out across the deeper trough and turning the water silver.
  let plume=smoothstep(8890.,9835.,station+147.*(noise.r-.5)-.256*max(0.,site.x-191.));
  // Two smaller sources feed the shelf below the head of the lake.
  // The river crosses the road at 8240 m. Its pale fan curves down
  // the basin past the outlet under the falls, widening as it slows.
  let drift=max(0.,site.x-18.);
  let fork=station-8240.+.74*drift+164.*(noise.g-.5)+72.*(noise.r-.5);
  let tongue=1.-smoothstep(37.+.31*drift,218.+1.224*drift,abs(fork));
  let margin=1.-smoothstep(2.21,20.8,z);
  let freshet=1.-smoothstep(273.,1250.,abs(station-6925.+.352*drift+106.*(noise.b-.5)));
  // The two sources overlap across the windward shore before the
  // upstream plume fills the basin. Use its own falloff so that no
  // strip of clear blue opens between them well away from the road.
  let along=smoothstep(4230.,5940.,station)*(1.-smoothstep(.09,.973,plume));
  let head=smoothstep(8450.,9310.,station);
  let powder=along*saturate(.133+.347*freshet+.223*margin+.366*tongue+.084*gust+.146*head);
  let delta=plume+.271*(1.-smoothstep(5200.,6050.,station));
  let remote=smoothstep(72.,311.,site.x)*(1.-smoothstep(3.,11.,z));
  let mud=saturate(.61*delta+.362*remote+.27*colour+.176*gust+.557*powder);
  let shadeLake=mix(vec3f(.517,.765,.927),vec3f(1.187,1.079,1.024),mud);
  let ice=mix(body*mix(vec3f(1.),shadeLake,glacier),bed,.634*exp(-2.*z));
  // At the high outflows fine suspended flour is almost opaque in a
  // metre. Forest and coastal rivers carry much less suspended material.
  let runoff=mix(vec3f(.011,.058,.071),vec3f(.033,.137,.141),.5*colour+.5*exp(-z));
  let shoal=1.-smoothstep(.15,1.54,z);
  let boil=smoothstep(.431,.717,.713*detail.b+.284*noise.b+.117*detail.r);
  let melt=mix(vec3f(.102,.251,.247),vec3f(.54,.661,.59),.58*turbidity+.15*boil+.178*shoal);
  let shallow=.717*exp(-1.89*z)+.092;
  let channel=mix(runoff+shallow*bed,mix(melt,bed,shallow*.642),silt);
  let cold=mix(ice,channel,river)*mix(.766+.301*noise.b+.154*detail.g,.925+.104*noise.b+.08*detail.g,glacier);
  // A hydraulic jump aerates in place. Bubbles persist in the
  // lee of obstacles as the faster channels pass through clear.
  let wake=flow.z;
  let jump=flow.w;
  let crest=.421*detail.g+.327*noise.r+.185*detail.b+.211*noise.g;
  let chop=smoothstep(.063,.181,abs(wind.a)+.29*abs(wind.z)+.062*boil);
  let churn=saturate(.737*wake+.716*jump+.251*shoal+.149*chop);
  let turbulence=smoothstep(.795,1.041,crest+.343*churn);
  let froth=smoothstep(.441,.732,.418*noise.r+.403*detail.g+.343*detail.b-.071*noise.b+.286*chop-.139);
  let aeration=river*saturate(.109+.83*churn)*froth;
  let surf=sea*smoothstep(.048,.115,wind.w)*smoothstep(.523,.748,detail.g+.27*noise.r);
  let foam=mix(smoothstep(.63,.891,noise.g*.57+detail.r*.55),turbulence,river)+surf*2.7;
  let near=(1.-smoothstep(.04,.62,z))*(.82+.46*sea);
  let base=mix(cold,vec3f(1.18,1.23,1.258),saturate(foam*(.134*sea+river*.891+near)+aeration*.857));
  let nl=max(0.,dot(n,normalize(light+v)));
  let sky=smoothstep(.391,1.88,dot(reflected,vec3f(.259,.596,.145)));
  let sparkle=(pow(nl,720.)*5.4+pow(nl,3360.)*54.)*sky*visible;

  let viewing=clamp(dot(v,mix(vec3f(0.,1.,0.),n,.48+.49*glacier)),0.,1.);
  let f=.024+.953*pow(1.-viewing,4.75);
  let horizon=smoothstep(52.,356.,distance);
  let offshore=.75+.216*horizon+.038*colour;
  let weight=clamp(f*mix(mix(offshore,.97,sea),.379-.113*silt,river)+.065*(1.-river),.034,.982);
  let scatter=base*(.31+.692*visible)*(1.-gold*.51);
  let sheen=reflected*mix(vec3f(.956,.972,.991),vec3f(.943,.995,1.),sea);
  // In the lee of a headland the surface goes almost still. In open
  // water the reflected field broadens and suspended silt remains visible.
  let breeze=.82*gust+.18*smoothstep(.31,.731,noise.b*.62+noise.g*.32+detail.r*.15);
  let streak=smoothstep(.216,.793,detail.g+.211*(noise.b-.57));
  let silk=clamp(.661+.637*streak+.895*wind.x+.591*wind.y,.641,1.367);
  let streaks=.348+.643*breeze+.177*(silk-.981);
  let flour=mix(vec3f(.035,.091,.084),vec3f(.118,.159,.135),mud)*
    horizon*streaks*(.54+.514*visible)*(.853+.331*colour);
  let alpine=sheen*(1.+.21*glacier)+glacier*flour*(.436+.592*breeze);
  let gloss=min(.973,weight*(1.+glacier*(.135-.303*breeze)));
  let peak=mix(scatter,min(vec3f(9.),alpine),gloss*(1.-.53*near));
  // Warm glints on short wind ripples. The last few decimetres over
  // newly deposited shingle are translucent and in contact shadow.
  let goldRay=pow(nl,142.)*smoothstep(.57,.814,detail.g*.812+.41*noise.b+.096*wind.a);
  let shoalStone=bed*vec3f(.792,.944,1.06)*(.42+.761*visible);
  let beach=1.-smoothstep(.043,1.418,z+.193*wind.r+.29*(detail.g-.5));
  let glacialSun=peak+goldRay*visible*vec3f(2.137,1.856,1.67)*(.263+.741*breeze);
  let cresting=smoothstep(.384,.763,wind.a*2.69+.483*streak+.844*wind.r-.486*wind.g);
  let pearlescent=(.02+.89*smoothstep(.02,.116,abs(wind.a)))*cresting;
  let current=.886+.112*silk+.495*pearlescent*visible;
  let siltLine=.42*noise.b+.31*detail.r+.27*gust+.082*wind.a;
  let slip=smoothstep(.273,.657,siltLine);
  let fines=mix(vec3f(.317,.448,.423),vec3f(.601,.634,.524),slip)*(.37+.68*visible);
  let mixed=mix(glacialSun*current,fines,.527*plume*(1.-.797*gloss));
  // Silty water still carries the reflected ridge. Breaking wavelets
  // interrupt the mirror and show the illuminated column beneath it.
  let lee=smoothstep(.33,.962,.473*margin+.32*slip+.263*gust+.132*colour);
  let swirl=smoothstep(.083,.866,.176*silk+.228*slip+.175*breeze+.17*colour+.341*raft.g);
  let column=mix(vec3f(.201,.397,.364),vec3f(.677,.703,.574),saturate(.57*powder+.392*swirl));
  let milky=column*(.384+.679*visible)*(.794+.358*swirl+.396*pearlescent);
  let concentration=powder*(.628+.298*swirl-.37*gloss*(1.-.553*lee));
  // At a low angle to the lake, unresolved crests catch the bright
  // sky above the ridge. Preserve the reflected profile of the bank
  // and the broken solar path on moving water.
  let area=max(length(dpdx(p.xz)),.32*length(dpdy(p.xz)));
  let facet=dot(wind.xy,light.xz);
  let broken=smoothstep(.086,.167,2.34*facet+.57*wind.w+.079*(raft.b-.427));
  let skyLit=smoothstep(.31,.794,.39*detail.r+.327*noise.r+.346*raft.b);
  let path=pow(nl,41.);
  let crestLight=mix(broken,.111,smoothstep(.26,5.6,area));
  let flash=powder*visible*(.327+.621*breeze)*
    ((crestLight-.114)*(.451+1.18*path)+.26*(skyLit-.522)+.84*path);
  let suspended=mix(mixed,milky,concentration)+vec3f(1.,.963,.892)*max(-.067,flash);
  let shoals=mix(suspended,mix(ice*.63,shoalStone,.695),.923*beach);
  // Riffles form over submerged ribs. Keep the leading edge on the
  // shoal as the fine surface streaks run out into the main basin.
  let riffle=branch*inflow.y*smoothstep(.21,.96,z)*(1.-smoothstep(1.93,3.1,z));
  let white=smoothstep(.344,.729,.718*cresting+.316*streak+.29*detail.b+.37*raft.x-.164);
  let lake=mix(shoals,vec3f(1.472,1.591,1.609)*(.277+.723*visible),.617*riffle*white);
  let glaze=river*max(turbulence,smoothstep(.658,.941,crest)*smoothstep(.02,.121,wind.a));
  let stream=mix(mix(peak,lake,glacier),vec3f(1.782,1.794,1.88)*(.247+.764*visible),max(glaze*.744,aeration*.654));
  var colourOut=stream+sparkle*vec3f(1.,.82-gold*.37,.55-gold*.33);
  var reflectance=gloss;
  if(river>.99&&station<${outwash.to+500}.){
    // The jump stands above a submerged sill. The broken white film
    // slides off its upstream lip into the faster, silty channel.
    let lift=p.y-${outwash.water};
    let lace=.471*(raft.r-.41)+.362*(raft.g-.413)+.28*(detail.b-.51)+.236*(detail.g-.52);
    let boilUp=1.341*(noise.g-.49)+1.58*(detail.r-.47)+1.676*wind.a+.461*(raft.b-.44);
    let peakHeight=smoothstep(-.087,.191,lift+.158*boilUp+.084*lace);
    let lips=.356*peakHeight+.399*jump+.285*wake+.116*shoal+.152*chop;
    let broken=smoothstep(.275,.593,lips+1.21*lace+.167*boilUp);
    let streaks=smoothstep(.251,.58,.293*chop+.171*peakHeight+1.087*lace+.168*churn);
    let bubbles=saturate(.519*broken+.349*streaks+.177*glaze);
    let ridge=vec3f(1.11,1.112,1.109)*(.561+.477*peakHeight+1.176*lace);
    let ripple=clamp(.526+.368*boilUp+1.204*lace+.392*peakHeight,.16,1.43);
    let bedLight=mix(peak,vec3f(.56,.637,.566)*(.212+.819*visible),.428)*ripple;
    // Silt settles in the slack shallows and below the crest in the
    // lee. A thin clean film reveals wet chips at the edge of the bar.
    let toe=1.-smoothstep(-.104,.461,bottom+lift+.077*boilUp);
    let slack=1.-smoothstep(.193,.627,flow.x);
    let gap=smoothstep(-.153,.574,.639-peakHeight-1.39*lace);
    let thin=saturate(.879*toe+(.771-.27*toe)*slack*gap);
    let under=mix(bed*1.146,vec3f(.09,.133,.136),.285)*(.127+.61*visible);
    let tumbling=mix(mix(bedLight,ridge*(.239+.761*visible),bubbles),under,thin);
    let glint=smoothstep(.789,1.15,2.61*facet+.766*chop+1.37*lace+.16*peakHeight);
    let bright=tumbling+vec3f(1.,.957,.903)*(sparkle+glint*visible*(.881+path*5.17))*(1.-.779*thin);
    colourOut=mix(colourOut,bright,1.-smoothstep(.171,1.15,area));
  }
  if(sea>.001){
    // Steepening water folds across the reef. The front is a bright
    // tearing line. Entrained air dissolves in the receding trough.
    let braid=raft.x-.389;
    let lace=.78*braid+.429*(raft.y-.461)+.574*(raft.z-.49)+.252*(noise.r-.45)+.056*wind.a;
    let train=sin(breakers.x+.386*lace+.73*wind.a+1.91*(noise.g-.48));
    let shortWaves=sin(breakers.y+lace+.194*wind.b);
    let shelf=1.-smoothstep(13.,64.,breakers.z+26.*(noise.g-.48));
    let wash=1.-smoothstep(1.55,16.42,breakers.w+8.2*lace);
    let reef=max(wash,1.-smoothstep(.8,6.4,z));
    let shoals=saturate(.732*reef+.659*shelf);
    let ridge=smoothstep(.418,.951,train+.303*shortWaves+.28*lace);
    let foamFront=smoothstep(.353,1.081,shoals*(.147+ridge+.924*lace));
    let runup=(1.-smoothstep(.14,1.49,z))*smoothstep(.12,.58,lace+.476+.26*shortWaves);
    let trail=smoothstep(.153,.514,lace+.075*train+.096*shortWaves+.282*wind.r);
    let tidalPool=smoothstep(.226,.677,lace+.45+.19*shortWaves+.171*train);
    let apron=saturate(.814*foamFront+.571*runup+.542*shoals*trail+.574*wash*tidalPool);
    let cap=(1.-smoothstep(93.,340.,distance))*smoothstep(.062,.143,wind.a)*smoothstep(.174,.419,lace+.183*train);
    let sunlit=mix(vec3f(1.245,1.43,1.55),vec3f(1.43,.978,.783),gold);
    let whitewater=sunlit*(.249+.612*visible)*(.648+.32*lace+.331*ridge+.227*raft.y);
    let brine=vec3f(.027,.107,.128)*(.273+.364*gust+.327*noise.g);
    let glow=vec3f(.086,.117,.132)*shelf*(.261+.68*raft.z)*foamFront;
    let oceanTint=mix(vec3f(.59,.71,.846),vec3f(.819,.84,.89),horizon);
    // From a low road the unresolved face of the swell masks part
    // of the bright horizon. More sky is visible between gusts.
    // Preserve the reflected sun and the dark sides of the capes.
    let breezeLine=.633*gust+.367*streak;
    let grazing=(1.-smoothstep(.075,.409,v.y))*smoothstep(39.,143.,distance);
    let horizonLight=dot(peak,vec3f(.268,.592,.14));
    let masking=grazing*(.719+.226*breezeLine)*smoothstep(.132,1.18,horizonLight);
    let reflectedSea=peak*mix(vec3f(1.),vec3f(.205,.301,.443),masking);
    let sunImage=colourOut-peak;
    // A longer swell runs obliquely to the shoaling train. The lee
    // sides reflect less of the sky and the crests break in gusts.
    // Both phases follow the same basin coordinates as the geometry.
    // The northern reach and the sheltered inlet beyond the last
    // headland have a short fetch. Keep the wash local to the rocks.
    let fetch=smoothstep(20100.,21440.,station)*(1.-smoothstep(28910.,29960.,station));
    let outer=fetch*smoothstep(20.,71.,breakers.z)*(1.-smoothstep(288.,675.,breakers.z));
    let windSea=(1.-smoothstep(294.,827.,distance))*(1.-smoothstep(2.7,13.,area));
    let packet=sin(.287*breakers.x+.131*breakers.y+.81*(noise.g-.5));
    let phase=.657*breakers.x+.216*breakers.y+1.872*(noise.b-.5)+.76*packet;
    let swellB=-.168*breakers.x+.786*breakers.y+1.48*(noise.r-.49);
    let split=sin(.881*breakers.x-.457*breakers.y+4.22*noise.g);
    let undulation=sin(phase)+.291*sin(swellB)+.19*split;
    let swellSlope=cos(phase)+.612*cos(swellB)+.357*wind.y+.193*split;
    let gustPatch=smoothstep(.382,.693,.674*noise.g+.441*(noise.b-.45)+
      .138*gust+.178*packet+.113*split);
    let shadow=windSea*outer*clamp(.839+(.081+.096*gustPatch)*swellSlope+
      .257*lace+.157*(streak-.5)+.081*packet,.542,1.226);
    let crestSide=smoothstep(.793,1.143,undulation+.184*lace);
    let rip=smoothstep(1.008,1.329,undulation+.612*lace+.389*wind.a);
    let front=rip*gustPatch*smoothstep(.169,.66,lace+.481+.29*wind.b);
    let fringe=outer*windSea*(.467*front+.062*crestSide*trail);
    let shelter=1.-outer*windSea+shadow;
    let bodyColour=(reflectedSea*shelter+sunImage)*oceanTint+brine*(.581+.29*shelf)+glow;
    let spindrift=whitewater*vec3f(1.35,1.47,1.66)+vec3f(.239,.266,.342);
    let line=mix(bodyColour,max(spindrift,bodyColour),saturate(fringe));
    colourOut=mix(colourOut,mix(line,whitewater,saturate(apron+.73*cap)),sea);
    reflectance*=1.-saturate(max(apron,fringe))*sea;
  }
  let surface=aerial(colourOut,p,mix(eye,p,.94*reflectance),light,gold);
  if(sea>.001 && distance>817.){
    let clear=clearAir(-v,light,gold,lut,sm);
    let sky=mix(vec3f(.16,.19,.22),clear,smoothstep(-.12,.025,-v.y));
    return mix(surface,seaLine(sky,-v,eye.y,ocean),sea*smoothstep(817.,1660.,distance));
  }
  return surface;
}`,[air,clearAir,seaLine])

function basin(data,mat){
  const [from,to,,,h]=lakes[data.id]
  const geo=new T.BufferGeometry()
  setBounds(geo,data.bounds)
  geo.setAttribute('position',new T.BufferAttribute(data.p,3))
  geo.setAttribute('uv',new T.BufferAttribute(data.uv,2))
  geo.setAttribute('flow',new T.BufferAttribute(data.current,4))
  geo.setAttribute('beach',new T.BufferAttribute(data.shore,2))
  geo.setAttribute('bed',new T.BufferAttribute(data.depth,1))
  geo.userData.cells=data.cells
  geo.setIndex(new T.StorageBufferAttribute(data.index,1))
  const w=new T.Mesh(geo,mat)
  w.userData={water:true,id:data.id,lap:data.lap,middle:(from+to)*.5,half:(to-from)*.5,h}
  w.renderOrder=7
  w.name='Water / '+data.id
  return w
}

export function water(scene,a,l,cube,renderer,rich,views){
  const group=new T.Group()
  scene.add(group)
  const mirror=horizontalMirror(renderer,rich,views),elevation=uniform(-400),silt=uniform(1)
  const mat=new T.MeshBasicNodeMaterial({fog:false,side:T.DoubleSide})
  const p=l.mapPoint(positionWorld), st=uv(), time=l.t
  const elevationData=attribute('bed','float')
  const stream=attribute('flow','vec4'),flow=varying(stream)
  const shore=attribute('beach','vec2')
  mat.positionNode=lift(positionLocal,st,elevationData,time,stream,shore.x)
  const surf=vec3(swellPhase(varying(positionGeometry).xz,varying(shore).x,time),varying(shore).x)
  const lake=st.y.negate().max(0)
  const weather=vec2(p.x.mul(.0014).sub(time.mul(.00083)),p.z.mul(6/9000).add(time.mul(.00039)))
  const basinWind=vec2(p.x.mul(-.000697).sub(p.z.mul(4/9000)),p.z.mul(-1/9000).add(p.x.mul(.000249)))
  const patchesUV=weather.add(basinWind.mul(lake))
  const airFlow=texture(a.clouds,patchesUV)
  const tideUV=vec2(p.x.mul(.009).add(time.mul(.003)),p.z.mul(.016).sub(time.mul(.004)))
  const shear=vec2(p.z.mul(71/9000),p.x.mul(-.0081).sub(p.z.mul(53/9000)))
  const tide=texture(a.clouds,tideUV.add(shear.add(airFlow.gb.mul(.124)).mul(lake))).rgb
  const fineUV=vec2(p.x.mul(.027).sub(time.mul(.009)),p.z.mul(.139).add(time.mul(.016)))
  const bend=vec2(p.z.mul(-353/9000),p.x.mul(.054).sub(p.z.mul(981/9000)))
  const flecks=texture(a.clouds,fineUV.add(bend.add(tide.gb.mul(.135)).mul(lake))).rgb
  const river=st.y.abs().oneMinus()
  const eddy=texture(a.clouds,vec2(st.x.mul(.017),p.z.mul(.021))).rg.sub(.5)
  // Two overlapping tracers reset half a cycle apart. Integrate
  // the local departure from the mean flow for at most 1.4 s,
  // avoiding both accumulating stretch and an obvious reset.
  const phase=time.mul(.358).fract()
  const next=phase.add(.5).fract()
  const weight=phase.sub(.5).abs().mul(2).smoothstep(0,1)
  const drift=vec2(flow.x.sub(1),flow.y.negate()).div(.358)
  function trace(rate,scale,curl){
    const mean=vec2(st.x.sub(time.mul(rate)),p.z).mul(scale).add(eddy.mul(curl))
    const delta=drift.mul(rate).mul(scale)
    const path=t=>texture(a.clouds,mean.sub(delta.mul(t.sub(.5)))).rgb
    return weight.mix(path(phase),path(next))
  }
  const riffles=trace(2.94,vec2(.052,.091),.127)
  const rapids=trace(2.69,vec2(.241,.331),.221)
  const coarse=river.mix(tide,riffles),fine=river.mix(flecks,rapids)
  const sea=st.y.max(0)
  const squall=vec2(p.z.mul(127/9000).add(p.x.mul(.007)),p.z.mul(68/9000).sub(p.x.mul(.017)))
  const swell=waves(renderer)
  const primary=swell.read(vec2(p.x,positionWorld.z.sub(l.wave)).add(tide.rg.sub(.5).mul(sea).mul(1.1)))
  const cross=swell.read(squall.mul(96).add(tide.gb.mul(2.27)))
  const wind=sea.add(lake.mul(.816)).mix(primary,primary.mul(.757).add(cross.mul(.544)))
  const swash=vec2(p.x.mul(.044).sub(time.mul(.061)),p.z.mul(317/9000).add(time.mul(.0037)))
  const streaks=vec2(st.x.sub(time.mul(2.68)),p.z).mul(vec2(.097,.157))
    .add(fine.rg.mul(.052)).add(coarse.gb.mul(.15))
  const station=l.chart.sub(positionWorld.z).div(LENGTH).fract().mul(LENGTH)
  const outflow=st.y.abs().lessThan(.01).and(station.lessThan(outwash.to+500))
  const film=outflow.select(streaks,swash.add(tide.rg.mul(.126)).add(wind.xy.mul(.157)))
  const raft=texture(a.foam,film).rgb

  const exposure=airFlow.r.mul(.69).add(tide.g.mul(.19)).add(tide.r.mul(.12))
  const unbroken=exposure.smoothstep(.369,.681)
  const shelter=exposure.add(airFlow.b.sub(.5).mul(.19)).smoothstep(.224,.766)
  const gust=lake.mix(unbroken,shelter)
  const field=texture(swell.map)
  const n=ripple(p,l.mapPoint(cameraPosition),st,time,coarse,fine,wind,gust,flow,surf,field,sampler(field))
  const ray=positionWorld.sub(cameraPosition).normalize().reflect(n)
  const env=cubeTexture(cube,ray,1),image=texture(mirror.image.texture)
  const reflected=mirrored(positionWorld,n,cameraPosition,image,sampler(image),mirror.projection,env.rgb,elevation,gust,st.y,coarse)
  const bed=texture(a.scree,p.xz.mul(.74).add(n.xz.mul(.185))).rgb
  const bankUV=vec2(positionWorld.x.add(450).div(5400).add(.5/768),station.sub(3375).div(8100).add(.5/1536))
  const sounding=texture(a.soundings,bankUV.clamp(.001,.999)).bias(-.6).r
  const barUV=vec2(positionWorld.x.sub(1462.5).div(1350).add(.5/768),station.sub(9112.5).div(2025).add(.5/1536))
  const bar=texture(a.soundings,barUV.clamp(.001,.999)).bias(-.73).gb
  const airMap=texture(l.lut)
  mat.colorNode=glacial(positionWorld,cameraPosition,st,n,l.dir,l.gold,reflected,coarse,fine,varying(elevationData),sounding,bed,l.visibility(positionWorld,n),wind,gust,silt,flow,vec4(surf,varying(shore).y),raft,station,bar,l.ocean,airMap,sampler(airMap))
  mat.colorNode=l.aerial.mix(vec3(.103,.262,.294),mat.colorNode)
  const patches=new Map()
  function discard(old){
    patches.delete(old.userData.id)
    old.removeFromParent()
    retireMesh(old,()=>{
      old.dispose()
      old.geometry.dispose()
    })
  }
  function trim(s){
    for(const mesh of patches.values()){
      const {middle,half,lap}=mesh.userData
      if(Math.abs(s-middle-lap*LENGTH)-half>4100)discard(mesh)
    }
  }
  function install(data){
    const old=patches.get(data.id)
    if(old)discard(old)
    const mesh=basin(data,mat)
    mesh.visible=false
    patches.set(data.id,mesh)
    group.add(mesh)
  }
  const has=(id,lap)=>patches.get(id)?.userData.lap===lap
  let level,datum,refresh=false
  return {group,mirror,install,has,trim,update(s,origin){
    refresh=origin!==datum
    datum=origin
    silt.value=1-smooth(9200,14400,mod(s,LENGTH))
    let closest=225
    level=undefined
    for(const w of group.children){
      const {middle,half,h,lap,id}=w.userData
      const shift=lap*LENGTH
      w.position.z=origin-shift
      const dist=Math.abs(s-middle-shift)-half
      // In Portrait the last whitecaps are still visible across the
      // valley. Keep drawing until the next ridge screens the inlet.
      const exposed=id!==1||(s-shift>19300&&s-shift<32960)
      w.visible=dist<waterReach&&exposed
      if(exposed&&dist<closest&&(id<2||dist<112)){closest=dist;level=h}
    }
    if(level!==undefined)swell.update(l.t.value)
  },draw(camera,reuse=false){
    if(level===undefined||level>camera.position.y){elevation.value=-500;return}
    // Reproject the previous frame through its own mirrored lens. Alternate
    // the two smaller, travelling secondary views only in the cockpit.
    if(reuse&&!refresh&&elevation.value===level)return false
    group.visible=false
    mirror.draw(scene,camera,level)
    group.visible=true
    elevation.value=level
    return true
  }}
}
