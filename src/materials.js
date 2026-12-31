import {alluvium,riverbed} from './shingle.js'
import {setBounds} from './relief.js'
import {phaseRate,mod,TILE,LENGTH} from './route.js'
import {fissures,stratumSamples,rockFace} from './fissures.js'
import {poolsOfLight} from './pool-light.js'
import * as T from 'three/webgpu'
import {normalMap,uv,output,positionWorld,positionLocal,normalWorld,cameraPosition,wgslFn,texture,cubeTexture,attribute,varying,sampler,vec2,vec3,vec4,float,uniform,mix} from 'three/tsl'
import {air} from './light.js'

// Integral of a three-metre dash repeating every ten metres. Differencing
// the two ends of a pixel footprint also works across multiple periods.
const marking=wgslFn(`
fn marking(s:f32,period:f32,width:f32)->f32{
  let n=floor(s/period);
  return width*n+clamp(s-period*n-.5*(period-width),0.,width);
}`)
const highway=wgslFn(`
fn highway(v:vec2f,weather:vec4f,p:vec3f,eye:vec3f,tex0:vec3f,chip:vec3f,noise0:vec3f,grit:vec3f,seal:vec3f,page:vec4f)->vec4f{
  let d=length(p-eye);
  let x=abs(v.x);
  let near=1.-smoothstep(32.,55.,d);
  let local=mix(vec4f(.5,0.,0.,.52),page,near);
  // A greywacke chip seal. Vary the colour of the crushed aggregate
  // separately from the old binder, feathered patch edges and tar snakes.
  let rough=seal.r-.497;
  let warp=(tex0.r-.362)*.024+(local.a-.5)*.031+(noise0.b-.5)*.017+rough*.018;
  let w=max(.0014,fwidth(v.x)*.533);
  let u=v.x+warp;
  let abrasion=smoothstep(.18,.62,.58*seal.r+.245*tex0.r+.33*local.a);
  let worn=saturate(.87+.26*abrasion+1.73*(chip.r-.25)+.73*(tex0.r-.357)+.097*(local.a-.5));
  let fleck=clamp(1.+.994*(tex0.r-.357)+2.14*(chip.r-.25),.61,1.39);
  // Light reaches the tops of exposed chips even across the binder.
  // A soft density curve keeps detail at the dark end of the aggregate.
  let chips=.834*exp2(clamp(rough*20.34,-1.36,2.59));
  let wheel=abs(abs(x-1.64+warp*1.34+.165*(noise0.r-.5))-.751);
  let tire=(1.-smoothstep(.043,.559,wheel))*(.43+local.r*.91);
  let wet=weather.x*smoothstep(.32,.69,noise0.g+local.r*.144);
  let roadAge=clamp(.79+.354*noise0.r+.091*noise0.b+.31*(local.r-.5),.713,1.27);
  let mineral=mix(vec3f(.115,.139,.152),vec3f(.143,.159,.173),smoothstep(.306,.744,noise0.b));
  let bloom=1.-smoothstep(.29,.394,local.r+.108*(grit.g-.51)+.203*(local.a-.51));
  let scuff=bloom*(1.-smoothstep(.108,.283,wheel))*(.5+.409*abrasion);
  let macadam=mineral*fleck*chips*roadAge*(1.-tire*.217+.437*(local.r-.5))*(1.-wet*.526)*(1.-.34*scuff);
  let asphalt=macadam*(1.-local.g*.687)*(1.-local.b*.39);
  let along=max(.026,.5*fwidth(v.y));
  let dash=(marking(v.y+.06+along,10.,3.)-marking(v.y+.06-along,10.,3.))/(2.*along);
  let white=vec3f(1.73,1.705,1.571)*(.593+.448*worn)*(.89+.194*noise0.r+.53*rough);
  let dist=vec2f(abs(u),abs(abs(u)-3.281));
  let band=vec2f(.061,.067);
  let paint=saturate((min(dist+w,band)-max(dist-w,-band))/(2.*w));
  let line=paint.x*dash;
  let edge=paint.y;
  let pavement=mix(asphalt,white,max(edge,line)*(.26+.74*worn)*(1.-.24*bloom));
  let dust=smoothstep(3.377,3.642,x+warp*8.14+(local.a-.5)*.437+(noise0.g-.5)*.374+.277*(grit.g-.531));
  let ballast=dot(grit,vec3f(.26,.577,.163));
  let shoulder=vec3f(.614,.696,.741)*ballast*ballast*(.82+.28*local.a)*chips;
  let road=mix(pavement,shoulder,dust);
  let h=1.-exp(-max(d-120.,0.)*.00051);
  let stripes=(marking(v.y+along,4.,.148)-marking(v.y-along,4.,.148))/(2.*along);
  // Dry, angular chips make a poor reflector. A polished wheel path,
  // fresh tar and beads in the line paint still catch the sun.
  let dusted=.017+.115*clamp(chips,.2,2.61)+.046*tire+.158*local.b;
  // Binder exposed by a repair has a dull skin except for small
  // patches of fresh pitch. Avoid continuous glints alongside paint.
  let fresh=smoothstep(.634,.831,.51*local.a+.32*grit.g+.27*tex0.r);
  let tar=local.g*mix(.193+.431*fresh,1.,wet);
  let polish=max(max(wet,tar),max(dusted,.78*max(edge,line)));
  return vec4f(mix(road*(1.-weather.z*.19)*(1.-stripes*weather.w*.5),vec3f(.192,.203,.225),h),saturate(polish));
}`,[marking])
const landscape=wgslFn(`
fn foreground(v:vec2f,biome:vec4f,p:vec3f,eye:vec3f,n:vec3f,sun:vec3f,light:vec3f,gold:f32,ocean:f32,visibility:f32,incoming:vec3f,
  grass:vec3f,fine:vec4f,fan:f32,marble:vec3f,shale:vec3f,pebble:vec3f,noise0:vec3f,scale:vec3f,face:vec3f,ridge:vec3f,
  snowDetail:vec3f,drift:vec3f,wind:vec3f,scree:vec3f,cavity:f32,block:vec3f,crag:vec3f,roots:vec2f,tuft:vec3f,thicket:vec3f,litterMap:vec2f,bank:f32,verge:f32,chip:f32,cover:vec4f,beds:vec3f,splits:vec3f,station:f32,braid:vec3f,hummocks:vec3f)->vec3f{
  let d=length(p-eye);
  let x=abs(v.x);
  let steep=1.-smoothstep(.45,.86,n.y);
  let meadow=mix(vec3f(.236,.117,.018),vec3f(.664,.472,.102),clamp(.56+1.36*(noise0.g-.53)+.52*(scale.r-.5),0.,1.));
  let heather=mix(vec3f(.044,.058,.017),vec3f(.202,.213,.041),noise0.b);
  let green=smoothstep(.533,.723,noise0.r+biome.g*.64+.112*(scale.r-.5)+.08*(fine.r-.5));
  let lobe=smoothstep(.12,.81,.823*fine.g+.67*(scale.r-.4)+.91*(grass.r-.45));
  let mix0=mix(meadow,heather,saturate(green+.46*lobe));
  let layer0=mix(vec3f(.137,.084,.029),mix0,.428+.72*lobe);
  let coarse=clamp(1.+2.63*(fine.g-.436)+2.*(grass.r-.551)-.7*(grass.b-.41),.239,1.64);
  let shadePatch=.45+1.09*thicket.r+.21*thicket.b;
  let gully=smoothstep(.3,.69,thicket.g+.24*scale.r-.24*noise0.b);
  let grassland=mix(layer0,layer0*vec3f(.84,1.183,1.034),gully);
  let stalk=clamp((tuft.r-.32)*1.2+.219*(tuft.b-.34)+1.,.48,1.71);
  let rawGrass=grassland*coarse*stalk*(.628+.671*scale.b)*(.98-.219*roots.r)*mix(1.,shadePatch,smoothstep(9.,34.,d));
  let floor=mix(vec3f(.101,.079,.052),vec3f(.063,.076,.029),smoothstep(.4,.64,scale.g*.69+fine.g*.36))*(.14+3.77*pebble.g*pebble.g);
  let cedar=smoothstep(.11,.858,biome.g)*smoothstep(4.04,6.09,x);
  // Dry needles accumulate under the older trees. Gaps reveal low
  // groundcover, grey sand and the roots of windthrown trees.
  let twig=clamp(.57+3.2*(tuft.r-.345)+1.23*(scale.g-.46)+.91*(grass.b-.421),.117,1.5);
  let vine=clamp(.18+1.4*(thicket.g-.357)+.53*scale.g+.42*(block.r-.5),.04,1.12);
  let drifts=cover.b+.172*roots.g+.237*(scale.b-.49)+.261*(litterMap.y-.511);
  let stand=smoothstep(.26,.79,drifts);
  let duff=mix(vec3f(.041,.027,.017),vec3f(.106,.075,.043),twig);
  let understory=mix(vec3f(.023,.026,.009),vec3f(.092,.102,.036),vine);
  let litter=clamp(.886+.791*(fine.r-.457)+.617*(thicket.r-.325)+1.51*(tuft.g-.466),.209,1.574);
  let chipsOnSoil=clamp(.949+3.692*(litterMap.x-.49)+2.261*(litterMap.y-.49),.13,2.59);
  let bracken=smoothstep(.243,.738,vine+.394*noise0.b-.132+.291*(.56-stand)+.457*(litterMap.y-.51));
  let pineFloor=mix(duff,understory,bracken)*litter*(1.-.25*stand);
  let cushion=mix(floor,pineFloor,.724+.224*smoothstep(9.,47.,x))*chipsOnSoil;
  let straw=mix(rawGrass,cushion,cedar*.982);
  let height=p.y+.14*p.x+1.5*noise0.r+.55*scale.g;
  let layer=.5+.5*sin(height*1.19+${phaseRate(.186*1.19)}*p.z+noise0.g*7.58+sin(.26*height+${phaseRate(.26*.186)}*p.z)+2.391*block.r+1.77*scale.b);
  let seam=smoothstep(.73,.98,layer)*smoothstep(.32,.773,scale.r);
  let strata=mix(shale*vec3f(1.,1.14,1.34),marble,.37+.28*noise0.b+.225*layer);
  let fissure=saturate(.4+.79*(marble.r-.55)+1.2*(shale.g-.36)+.32*(scale.g-.5));
  let quartz=clamp((block.b-.371)*2.33+.71*(block.r-.39)+.83+(scale.r-.57)*.72,.238,1.44);
  let scaleDist=steep*(1.-smoothstep(111.,354.,d));
  var edges=vec3f(1.);
  if(scaleDist>.02){edges=weathering(p,marble,shale,block,scaleDist*.83);}
  let plate=outcrop(beds,splits,n,block);
  let greywacke=dot(strata,vec3f(.279,.61,.111));
  let oxidation=smoothstep(.213,.869,scale.g+.287*(noise0.b-.421)+.237*(shale.b-.5));
  let stoneColour=mix(vec3f(.343,.373,.417),vec3f(.384,.39,.414),oxidation);
  let chips=mix(strata,vec3f(greywacke),.817);
  let stone=edges*chips*chips*stoneColour*(.53+.829*fissure)*(.882+.34*layer-.357*seam)*mix(1.,quartz,.617)*plate.a;
  let lichen=smoothstep(.74,.86,.58*scale.g+.43*fine.r+.18*noise0.b+.21*block.b)*(.55-.33*steep);
  let glaze=mix(stone,vec3f(.112,.117,.041)*(.64+marble.r),lichen);
  let broken=clamp(.742+1.471*(thicket.g-.338)+1.816*(fine.r-.471)+1.921*(tuft.g-.432),.315,1.398);
  let thorns=mix(vec3f(.014,.027,.008),vec3f(.075,.068,.029),smoothstep(.23,.84,block.b+.67*(thicket.r-.42)));
  let soft=cover.a*smoothstep(34.,89.,x)*smoothstep(.451,.689,n.y)*
    smoothstep(.286,.694,cover.g+.409*(thicket.r-.442)+.591*(fine.g-.41));
  let rock=mix(glaze,thorns*broken,soft)*mix(1.,broken,.65*cover.a*smoothstep(104.,362.,d));
  let bankFace=(1.-smoothstep(10.,42.,bank))*smoothstep(5.,15.,x)*(1.-smoothstep(.54,.87,n.y));
  let ledge=max(max(bankFace,steep),smoothstep(.249,.507,biome.r+(scale.b-.5)*.19)*smoothstep(5.5,9.,x));
  let dirt=pow(pebble,vec3f(2.23))*vec3f(.81,.832,.884)*(.58+.59*scale.r);
  let bound=x+.43*(scale.b-.5)+.16*(grass.r-.5)+.69*(pebble.r-.48)+.15*(fine.g-.42);
  let stony=smoothstep(.28,.65,biome.r+.11*(scale.g-.5));
  let grey=dot(dirt,vec3f(.27,.54,.19));
  let weather=clamp(.529+.236*block.r+.176*scale.b+.219*noise0.g,.5,1.);
  let shingleTone=mix(vec3f(.36,.42,.48),vec3f(.763,.783,.872),weather);
  let gravelBed=grey*shingleTone*clamp(.524+.687*scale.r+.247*noise0.g+1.67*(shale.g-.44),.294,1.4);
  let shore=1.-smoothstep(1.11,3.88,bank+(scale.r-.5)*1.97+.54*(pebble.b-.37));
  let soften=smoothstep(.376,1.016,mix(n.y,block.r,.23));
  // Hooker Valley. Short olive-gold pasture grows between sparse drifts
  // of greywacke. Small woody plants gather around the wetter margins.
  // Subdivide the washed-out hollows of the orthophoto with individual
  // sheaves (millimetres) and a second survey footprint (decametres).
  let drainage=.69*(fine.a-.497)+.82*(fan-.5);
  let water=cover.b+drainage*.41+.316*(thicket.b-.43)+.33*(grass.g-.52);
  let bed=clamp(1.02+1.37*drainage+.715*(thicket.g-.416)+1.83*(grass.g-.587)+1.1*(fine.r-.476),.136,1.68);
  let strawMat=mix(vec3f(.171,.1,.038),vec3f(.349,.248,.116),saturate(.21+.458*noise0.g+.553*(scale.b-.4)));
  let greenMat=mix(vec3f(.062,.061,.009),vec3f(.219,.193,.056),saturate(.44+1.1*drainage+.76*thicket.r));
  let dry=mix(strawMat,greenMat,smoothstep(.294,.633,water));
  let tussock=mix(dry,straw*vec3f(.645,.678,.991),.301)*bed;
  let seed=saturate(.52+.472*(scale.g-.47)+.38*(block.r-.52)+.97*(thicket.r-.588)+.33*(grass.r-.45));
  let undergrowth=mix(vec3f(.014,.022,.013),vec3f(.106,.107,.058),seed)*(.56+.52*coarse);
  let woody=smoothstep(.196,.831,cover.g+.36*(fine.g-.438)+.371*(thicket.g-.4)-.18*(grass.r-.52)-.623*drainage);
  let hebe=mix(tussock,undergrowth,woody);
  let bare=smoothstep(.146,.715,cover.r+.52*(grass.r-.486)+.41*(pebble.b-.38)+.352*(scale.g-.48));
  let schist=mix(gravelBed,rock,.42+.31*scale.r)*mix(.88,1.84,seed);
  let stubble=clamp(1.+4.08*(tuft.r-.35)+1.42*(grass.r-.668)+1.52*(thicket.r-.342)+1.17*(chip-.5),.24,2.29);
  let rubble=clamp(.811+3.411*(pebble.g-.5)+3.71*(chip-.52)+1.69*(marble.b-.47),.163,2.34);
  let terraceZone=1.-smoothstep(4140.,5380.,station)+smoothstep(31938.,32400.,station);
  // Curled fescue close to the eye. A few metres on, let the fine
  // stalks merge into earlier, coarser layers of straw and gravel.
  let transition=smoothstep(6.,24.,d);
  let stipe=mix(5.93*(litterMap.x-.35)+6.64*(chip-.5),14.87*(chip-.5),transition);
  let thatch=clamp(.91+3.02*(tuft.r-.35)+1.14*(grass.r-.668)+1.14*(thicket.r-.342)+stipe,.067,3.819);
  let strawTint=mix(vec3f(.731,.911,1.064),vec3f(.656,.816,.787),transition);
  let harvest=mix(stubble*vec3f(.917,.98,1.173),(.058+.977*thatch)*strawTint,terraceZone);
  // Bleached chips follow the old channels of the river. Keep the
  // hummocks of dark soil between them visible through the stubble.
  let cleft=2.45*(pebble.g-.501)+.82*(tuft.b-.421)+.823*(chip-.51);
  let bleached=terraceZone*smoothstep(.293,.729,bare+cleft+.24*(fine.a-.43));
  let seams=smoothstep(.283,.762,thicket.g+.273*(scale.b-.483)+.781*drainage+.083);
  let bedrock=mix(vec3f(.387,.374,.357),vec3f(.161,.155,.139),bare*(1.-.73*seams));
  let exposedScree=mix(schist,bedrock,bleached*.852);
  let scatter=terraceZone*smoothstep(.14,.39,cover.r+.85*cleft)*(1.-woody*.721);
  // The broad flats are almost edge-on. Retain the lee of each
  // hummock after the separate leaves have merged with their roots.
  let flatsWeight=terraceZone*smoothstep(47.,139.,d)*(1.-smoothstep(441.,892.,d))*smoothstep(6.7,16.,x);
  let clump=hummocks-vec3f(.344,.433,.384);
  let colony=clamp(1.059+3.846*clump.r+1.361*clump.b,.277,1.873);
  let heath=smoothstep(.056,.281,clump.g+.52*clump.r+.24*(water-.52));
  let goldReed=hebe*harvest*mix(vec3f(1.),vec3f(1.126,.982,.873)*colony,flatsWeight);
  let low=mix(goldReed,undergrowth*.713,flatsWeight*heath);
  let terrace=mix(low,exposedScree*rubble*mix(1.,colony,flatsWeight*.839),max(bare,scatter*.859));
  // On the outer terraces coarse scrub takes over from the short grass.
  // Its branching fingers and shingle channels break the old straight
  // boundary where the road terrain intersects the elevation survey.
  let skirts=(1.-ocean)*smoothstep(139.,425.,x+81.*(noise0.r-.5)+63.*drainage);
  let outcrop=clamp(.62+.69*(cover.g-.4)+.271*(cover.b-.42)-.42*cover.r-.89*drainage,.04,.97);
  let copses=smoothstep(.148,.646,outcrop+.61*(thicket.r-.41)+.247*(fine.r-.44));
  let wooded=mix(vec3f(.016,.019,.009),vec3f(.047,.051,.021),seed)*broken;
  let apron=mix(schist*vec3f(.735,.772,.826),wooded,copses)*clamp(1.+2.1*drainage,.216,1.53);
  let flats=mix(straw,mix(terrace,apron,skirts),cover.a);
  let toe=smoothstep(.107,.539,biome.r)*smoothstep(5.74,8.21,x)*smoothstep(.453,.79,n.y)
    *(1.-smoothstep(10.,29.,x+4.7*(scale.r-.5)+4.3*(thicket.g-.5)));
  let screeLuma=clamp(.714+2.742*(thicket.r-.432)+1.91*(tuft.b-.414),.429,1.31);
  let talus=gravelBed*(.766+.81*(block.g-.44))*mix(1.,rubble,.875)*screeLuma;
  let soil=smoothstep(.477,.644,.397*scale.b+.43*noise0.g+.29*thicket.r+.291*(grass.b-.51)+.181*(.52-shale.g));
  let screeBed=mix(rock,mix(talus,thorns*broken*.91,soil*.667),toe);
  let coast=mix(mix(flats,screeBed,ledge),mix(rock,gravelBed,soften),shore);
  let chippings=clamp(.99+6.13*(chip-.5),.121,2.791);
  let edge=smoothstep(verge-.437,verge+.537+1.43*stony,bound-stony*.39+.213*(chip-.5));
  let rollover=smoothstep(3.542,verge+.038,x);
  // A graded apron. Use plan-view fields here. The planar dip used
  // for the surrounding rock projects nearly edge-on at the verge.
  let loose=clamp(1.+1.68*(fine.r-.478)+.723*(fine.a-.5)+1.23*(thicket.b-.437),.49,1.68);
  let pullout=smoothstep(4.65,6.98,verge);
  let drag=.27*(noise0.g-.53)+.164*(fan-.46)+.138*(fine.a-.5)+.079*(tuft.g-.451);
  let rut=abs(abs(x-4.844-.237*(verge-6.387)+drag)-.752);
  let wheel=(1.-smoothstep(.056,.316,rut))*(.592+.512*noise0.r);
  let shoulderLine=1.-smoothstep(.051,.316,abs(x-3.79+.549*drag));
  let washed=1.-smoothstep(.217,.817,verge-x+.361*(fine.g-.426));
  let dustcoat=mix(vec3f(.551,.604,.614),vec3f(.636,.576,.492),
    washed*(.386+.431*noise0.r));
  let wear=1.-.244*wheel*pullout-.186*shoulderLine;
  let ballast=dot(pebble,vec3f(.274,.558,.168));
  let chipBed=ballast*ballast*clamp(.754+.244*loose,.64,1.173);
  let shoulder=chipBed*dustcoat*chippings*(1.-.219*rollover)*wear;
  let podocarp=smoothstep(.334,.819,cover.g+.512*(thicket.g-.511)+.773*(grass.b-.543));
  let soilLayer=mix(vec3f(.012,.022,.011),vec3f(.104,.113,.034),seed);
  let foliage=soilLayer*clamp(1.+2.982*(thicket.r-.425)+1.771*(grass.g-.5)+1.537*(fine.b-.56),.186,1.792);
  let canopy=podocarp*ocean*smoothstep(.432,.677,n.y)*smoothstep(1.885,5.693,bank);
  let cliff=mix(coast,foliage,canopy);
  let highStone=smoothstep(.62,.973,biome.b)*smoothstep(26.,117.,x);
  let slate=mix(cliff,dot(cliff,vec3f(.252,.616,.132))*vec3f(.753,.827,.954),.823*highStone);
  let under=mix(shoulder*(1.-stony*.323),slate,edge);
  let lee=(.164-.136*dot(n,sun))*(.237+.51*noise0.b);
  let crust=.38*scale.b+.22*noise0.g+.673*n.y-.456*steep+.58*(shale.g-.397)+.364*(snowDetail.b-.655);
  let scoured=smoothstep(.591,.801,.44*noise0.b+.36*scale.r+.28*thicket.r+.185*fine.b-.127*n.z+.34*steep);
  let grit=smoothstep(.177,.591,x-3.77+1.41*(grass.g-.5)+.614*(pebble.g-.423));
  let driftLimit=3.79+.273*(pebble.b-.437)+.22*(scale.r-.451);
  // The snowline sets the local supply of snow. Melt and prevailing
  // wind expose dark patches instead of turning every meadow grey.
  let overhang=smoothstep(19.,118.,x);
  let windward=smoothstep(.11,.61,.35*n.x-.27*n.z+.56*scoured+.175*steep);
  let erosion=clamp(.434*(marble.r-.469)+.386*(shale.r-.373)+.416*(block.g-.448)+
                   .56*(scale.b-.52)+.32*(thicket.r-.413)+.486*(fine.g-.469),-.43,.48);
  let aspect=.37*(noise0.r-.53)+.237*(noise0.b-.41)+.163*(n.y-.76)+lee*.63;
  let deposit=biome.b+.218*overhang+aspect+erosion-.243*windward-.159*steep;
  let blanket=smoothstep(.536,.769,deposit)*smoothstep(0.,.189,biome.b);
  let pack=mix(biome.b,blanket,mix(overhang,1.,smoothstep(.047,.346,biome.b)));
  // Snow fills joints first. A wind-scoured ridge has a much shorter
  // transition at a rock lip than on the floor of the hanging valley.
  let spur=smoothstep(52.,198.,x)*smoothstep(.12,.42,biome.r+.076)*
    (1.-smoothstep(.69,.999,n.y));
  let split=clamp(1.77*(beds.r-.482)+1.64*(splits.r-.497)+1.37*(fissure-.52)+
    1.44*(block.g-.434)+.832*(scale.b-.53)-seam*.233,-.76,.72);
  let fresh=crust+lee-.36*scoured+.284*erosion;
  let retention=fresh+spur*(.397*split-.237)+steep*.113*(plate.a-.975);
  let ledgeWidth=mix(.249,.058,smoothstep(.014,.36,max(spur,steep)));
  let snow=pack*smoothstep(driftLimit-.19,driftLimit+.38,bound)*
    smoothstep(.522-ledgeWidth,.522+ledgeWidth,retention);
  let slush=1.-grit;
  let fluke=vec3f(wind.r-.5,0.,wind.g-.5);
  let detail=mix(.85*scree,mix((.34+1.09*shore)*scree,mix(face*.823+ridge*.691+crag*.913+plate.rgb*.86,scree*1.17+plate.rgb*.311,toe),ledge),smoothstep(4.12,5.,x));
  let ripple=vec3f(drift.r,0.,drift.g)-vec3f(.5,0.,.5);
  let facet=normalize(cross(dpdx(p),dpdy(p)));
  let cut=normalize(mix(n,facet*sign(dot(n,facet)),.42*ledge*(1.-snow*.92)));
  let scab=vec3f(thicket.r-.49,0.,thicket.g-.481)*.132;
  let rime=ripple*1.687+fluke*1.13+scab*(.566+.628*scoured);
  let dn=normalize(cut+mix(detail,rime,snow));
  let submerged=max(smoothstep(8.,17.,x)*min(1.,biome.a)*(1.-ocean*.616*smoothstep(.7,3.,bank)),smoothstep(1.15,1.78,biome.a))*(1.-steep);
  let moss=smoothstep(.54,.831,.317*scale.b+.645*block.r+.37*fine.r);
  let waterline=1.-smoothstep(.089,.836,bank+.47*(scale.g-.5)+.41*(pebble.b-.33)+.494*(tuft.r-.32));
  let damp=max(waterline,max(0.,-biome.a)*smoothstep(.157,.774,block.g+.24*scale.g));
  let weathered=mix(under,vec3f(.092,.135,.048)*(.26+.794*scale.g),moss*damp*.79)*(1.-.59*damp);
  let shingle=mix(weathered,gravelBed,submerged*(1.-steep*.88)*(.43+.386*scale.g));
  let pebbled=clamp(.827+2.39*(scale.r-.45)+2.4*(block.b-.436)+2.64*(pebble.g-.49)+1.51*(marble.g-.49),.316,1.83);
  let littoral=ocean*(1.-smoothstep(1.7,6.4,bank))*(1.-smoothstep(84.,293.,d)*.38);
  // Continue the shingle into stony washouts above the water line.
  let fanBed=stony*submerged*(1.-ocean);
  let washStone=max(shore*(1.-snow)*.861,max(littoral,fanBed));
  let rocky=mix(1.,rubble*.47+pebbled*.53,washStone);
  let wetStone=rocky*shingle*(1.-.48*waterline);
  let depth=clamp(.826+.37*(scale.b-.51)+.291*(grass.g-.51)+.15*(block.g-.47)+.645*(snowDetail.g-.72),.581,1.21);
  let dust=mix(vec3f(.794,.905,1.),vec3f(.395,.352,.317),.73*slush*(.61+.653*pebble.b)+.255*scoured);
  let moraine=clamp(.826+2.16*erosion+.82*(noise0.b-.47),.291,1.38);
  let mixRock=mix(talus,rock,smoothstep(.029,.418,steep+.311*biome.r+.31*scoured));
  let rockBed=mix(wetStone,mixRock*vec3f(.84,.852,.88)*moraine,
    smoothstep(.129,.811,biome.b)*smoothstep(8.,69.,x));
  let surface=mix(rockBed,dust*depth,snow);
  let side=clamp(n.y*.54+.529,0.,1.);
  let ao=mix(1.,clamp(.346+.63*plate.a,.42,1.19),ledge*(1.-toe)*(1.-snow))*mix(.54,1.,side)*(.67+.46*fine.g+.22*scale.b)*mix(1.,.38+.79*fissure,ledge);
  let shade=mix(incoming*.245+vec3f(.062,.075,.085)*ledge,vec3f(.162,.275,.465),snow*.6)*ao*cavity;
  let direct=(1.-roots.g*.397)*max(dot(dn,sun),0.)*(.76+.372*noise0.r)*visibility*(.31+.69*cavity);
  let crystal=snow*pow(max(0.,dot(normalize(normalize(eye-p)+sun),dn)),82.)*visibility*(1.1+16.*smoothstep(.83,1.,grass.r));
  let spangle=pow(max(dot(normalize(normalize(eye-p)+sun),dn),0.),139.)*damp*visibility;
  let snowAngle=pow(max(0.,dot(normalize(eye-p),sun)),9.);
  let sheen=pow(saturate(.984+.347*(grass.r-.52)+.39*(snowDetail.b-.913)),32.);
  let sparks=snow*visibility*sheen*(.086+.191*snowAngle)*(1.-smoothstep(4.,58.,d));
  let color=surface*(1.-.52*roots.r)*(shade+light*direct)+(crystal+.274*spangle+sparks)*light;
  // The lake road turns in front of successive old moraine ramps.
  // On the larger shoulders keep short scrub and loose gravel visible
  // beyond the last individual plants in the streamed tiles.
  let ramp=smoothstep(3780.,4180.,station)*(1.-smoothstep(8340.,9060.,station))*
    smoothstep(46.,137.,-v.x)*smoothstep(11.,43.,p.y);
  var hill=color;
  // Extend the texture of the bush through the gaps between crowns
  // and inland past the last individual trees. Vary the sunlit
  // side with the local folds rather than brightening the terrain.
  let mantle=ocean*cover.a*smoothstep(187.,356.,v.x)*smoothstep(214.,552.,d);
  if(mantle>.0){
    let underleaf=smoothstep(.18,.79,cover.g-.281*steep+.531*(scale.g-.448)+.593*(thicket.r-.431));
    let lobe=clamp(3.7*(thicket.g-.472)+3.3*(tuft.r-.435)+2.18*(scale.g-.472)+1.9*(block.g-.419),-1.,1.);
    let glint=normalize(n+face*1.627+ridge*.721+crag*.916);
    let faceLight=visibility*max(.0,dot(glint,sun));
    let leaf=mix(vec3f(.012,.019,.013),vec3f(.064,.075,.031),seed);
    let floor=vec3f(.15,.221,.34)*(.729+.371*cavity);
    let lit=leaf*(.947+.831*lobe)*(floor+.899*faceLight*light);
    hill=mix(color,lit,mantle*underleaf*.871);
  }
  if(ramp>0.){
    let driftLine=thicket.g-.477;
    let shaleChip=thicket.r-.454;
    let rill=clamp(3.31*driftLine+2.16*shaleChip+2.34*(block.r-.48),-.92,.97);
    let run=clamp(.56*cover.r+.24*steep+.361*(1.-cover.g)+.239*drainage-.381*woody,.0,1.);
    let chute=smoothstep(.403,.659,run+.294*rill-.388*driftLine+.236*shaleChip);
    let growth=smoothstep(.211,.647,cover.g+.409*(scale.b-.411)-.256*drainage-.084*run+.4*driftLine);
    let dryMat=mix(vec3f(.056,.051,.024),vec3f(.143,.126,.079),seed);
    let crowns=mix(dryMat,vec3f(.032,.038,.016),growth);
    let debris=mix(vec3f(.092,.085,.081),vec3f(.191,.192,.205),seed);
    let detailTone=clamp(.961+.63*rill+3.817*shaleChip+3.82*driftLine+1.71*(tuft.r-.416),.216,1.741);
    let coverColor=mix(crowns,debris,chute)*detailTone;
    let tilt=normalize(n+1.12*face+.693*crag+.97*ridge);
    let lit=max(0.,dot(tilt,sun))*visibility;
    let openSky=vec3f(.372,.408,.487)*(.57+.49*side)*(.513+.617*cavity);
    let bounced=coverColor*(openSky+.699*lit*light);
    hill=mix(color,bounced,.773*ramp);
  }
  let delta=outwashPlain(hill,station,p.x,p.y,n,light*visibility,sun,fine,fan,noise0,braid);
  return aerial(delta,p,eye,sun,gold);
}`,[air,fissures,rockFace,alluvium])

// Blend the three world projections by the fourth power of the geometric
// normal. Rotate normal-map gradients into a common frame before blending.
export function planes(p,n,bias=0){
  const q=n.abs().pow(4)
  const w=q.div(q.x.add(q.y).add(q.z).max(.0001))
  const tri=(map,f,normal=false)=>{
    const sample=st=>bias?texture(map,st.mul(f)).bias(bias).rgb:texture(map,st.mul(f)).rgb
    const x=sample(p.zy)
    const y=sample(p.xz)
    const z=sample(p.xy)
    if(!normal)return x.mul(w.x).add(y.mul(w.y)).add(z.mul(w.z))
    // A packed flake survey carries its tone in R and the surface
    // gradients in GB. Share it with the cut to stay at 16 samplers.
    const axes=normal==='gb'?'gb':'rg'
    const a=x[axes].sub(.5),b=y[axes].sub(.5),c=z[axes].sub(.5)
    return vec3(0,a.y,a.x).mul(w.x).add(vec3(b.x,0,b.y).mul(w.y)).add(vec3(c.x,c.y,0).mul(w.z)).mul(2)
  }
  return tri
}

// Only specialise whole tiles. The last outwash channel ends at
// 11.4 km. The valley floor starts returning before the lap boundary.
export function groundVariant({id,snowy,openCountry}){
  if(snowy)return 'ground'
  if(!openCountry)return 'wood'
  const start=mod(id*TILE,LENGTH)
  return start>11400&&start+TILE<31938?'coast':'open'
}

const visitingShadow=wgslFn(`
fn visitingShadow(p:vec3f,other:vec4f,contact:texture_2d<f32>,s:sampler)->f32{
  if(all(other.zw==vec2f(0.))){return 0.;}
  let q=p.xz-other.xy;
  if(dot(q,q)>17.){return 0.;}
  let local=vec2f(q.x*other.z-q.y*other.w,dot(q,other.wz));
  let st=local/vec2f(4.4,6.8)+.5;
  return textureSampleLevel(contact,s,st,0.).r;
}`)

export function surfaceMaterials(a,l,cube,limited=false) {
  const road=new T.MeshPhysicalNodeMaterial({metalness:0,roughness:.86,side:T.DoubleSide})
  const v=uv()
  const weather=varying(attribute('state','vec4'))
  const macro=texture(a.clouds,v.mul(vec2(.051,.01875))).rgb
  const stoneUV=vec2(v.x.mul(.232).add(v.y.mul(101/2880)),v.y.mul(605/2880).sub(v.x.mul(.092))).add(macro.xy.mul(.009))
  const gran=texture(a.asphalt,stoneUV).bias(l.sampleBias.sub(.84)).rgb
  const scale=vec2(v.x.mul(.548).add(v.y.mul(490/2880)),v.y.mul(1495/2880).sub(v.x.mul(.22)))
  const tar=texture(a.chip,scale).bias(l.sampleBias.sub(.97)).rgb
  const grit=texture(a.scree,v.mul(1783/2880)).bias(l.sampleBias.sub(.35)).rgb
  // Leave an integral number of aggregate repeats at every UV reset.
  const sealUV=vec2(v.x.mul(1549/2880).add(v.y.mul(171/2880)),v.y.mul(1549/2880).sub(v.x.mul(171/2880)))
  const seal=texture(a.seal,sealUV).bias(l.sampleBias.sub(1.48).add(l.sealBlur)).rgb
  const pageUV=vec2(v.x.mul(.125).add(.5),v.y.div(144))
  const wear=texture(a.wear,pageUV).bias(l.sampleBias.sub(.51))
  const surface=highway(v,weather,positionWorld,cameraPosition,gran,tar,macro,grit,seal,wear)
  road.colorNode=surface.rgb
  road.specularIntensityNode=surface.a
  const moved=positionWorld.sub(l.axle)
  const local=vec2(moved.x.mul(l.axes.x).sub(moved.z.mul(l.axes.y)),moved.z.mul(l.axes.x).add(moved.x.mul(l.axes.y)))
  const occ=texture(a.contact,local.div(vec2(4.4,6.8)).add(.5)).r
  l.visitor=uniform(new T.Vector4(0,0,0,0))
  const contact=texture(a.contact)
  // This occlusion moves independently. Only the hero belongs in
  // the shutter's body-relative penumbra calculation below.
  const cover=occ.max(visitingShadow(positionWorld,l.visitor,contact,sampler(contact)))
  // Reserve 1.125 to 1.375 in the motion target for the immediate
  // road. Keep the water meter's 1.5 threshold clear.
  const shade=l.carShade.mul(weather.z.oneMinus()).max(occ).mul(.25).add(1.125)
  const along=moved.dot(l.dir)
  const across=moved.sub(l.dir.mul(along))
  // The unshadowed seal has its own palette entry on the arcade dial.
  // Stay below the 1.09 motion threshold so the exposure is unchanged.
  road.receiverNode=across.dot(across).lessThan(4.3*4.3).select(shade,1.05)
  road.colorNode=road.colorNode.mul(cover.mul(1.075).clamp(0,.965).oneMinus())
  road.emissiveNode=road.colorNode.mul(poolsOfLight(l,weather.z,v.x))
  // Road cuts across distant headlands share the air of their slope.
  // Sample scattering and transmittance on the 2 m grid, then apply
  // both after all the diffuse, headlight and specular terms.
  const mist=value=>air(vec3(value),positionWorld,cameraPosition,l.dir,l.gold)
  const scatterIn=mist(0)
  const through=varying(mist(1).x.sub(scatterIn.x))
  road.outputNode=vec4(output.rgb.mul(through).add(varying(scatterIn)),output.a)
  const sheen=weather.x.mul(macro.g.smoothstep(.38,.72))
  const close=positionWorld.sub(cameraPosition).length().smoothstep(32,55).oneMinus()
  const rough=!limited&&a.roughness?texture(a.roughness,pageUV).r:float(.824).sub(wear.g.mul(.251)).sub(wear.b.mul(.078)).add(wear.a.sub(.5).mul(.19))
  const track=v.x.abs().sub(1.64).abs().sub(.762).abs().smoothstep(.12,.49).oneMinus()
  const finish=mix(.824,rough,close).sub(track.mul(.067)).sub(sheen.mul(.517)).add(occ.mul(.58)).clamp(.16,.96)
  road.roughnessNode=mix(finish.max(.856),finish,surface.a)
  const rake=texture(a['asphalt-n'],stoneUV).bias(l.sampleBias.sub(.55)).rg.sub(.5).mul(2)
  const chipNormal=texture(a['chip-n'],scale).bias(l.sampleBias.sub(.69)).rg.sub(.5).mul(2)
  const facet=seal.gb.sub(.5)
  const loose=vec2(facet.x.mul(.99396).sub(facet.y.mul(.10973)),facet.y.mul(.99396).add(facet.x.mul(.10973)))
  const xy=rake.mul(.523).add(chipNormal.mul(.72)).add(loose.mul(2.93))
  const bumps=vec3(xy,xy.dot(xy).oneMinus().max(.027).sqrt()).mul(.5).add(.5)
  const bead=!limited&&a.bead?texture(a.bead,pageUV).rg.sub(.5).mul(close):vec2(0)
  road.normalNode=normalMap(bumps.add(vec3(bead.mul(1.81),0)),vec2(.749,.749))
  // A shallow, patchy film sits above the chips in the spray zone.
  // The close tyre tracks retain the least water. Instead of mirroring
  // the full rough aggregate, bend a separate, smoother sky reflection.
  const damp=road.clone()
  damp.outputNode=road.outputNode
  damp.specularIntensityNode=road.specularIntensityNode
  damp.receiverNode=road.receiverNode
  const view=positionWorld.sub(cameraPosition).normalize()
  const wet=weather.x.mul(macro.r.mul(.615).add(macro.g.mul(.557)).add(wear.r.mul(.32)).sub(track.mul(.121)).smoothstep(.32,.843))
  const pools=wet.mul(.923).add(wear.a.sub(.5).mul(.239)).add(seal.r.sub(.5).mul(.269)).smoothstep(.097,.893)
  const shine=wet.mul(pools.mul(.712).add(.288)).mul(occ.oneMinus()).mul(close)
  const ripple=xy.mul(.161).add(macro.rb.sub(.5).mul(.227)).mul(pools.mul(-.77).add(1))
  const film=normalWorld.add(vec3(ripple.x,0,ripple.y)).normalize()
  const fresnel=film.dot(view).abs().oneMinus().pow(5).mul(.86).add(.029)
  const reflected=cubeTexture(cube,view.reflect(film),float(4.95).sub(pools.mul(2.72))).rgb
  damp.emissiveNode=road.emissiveNode.add(reflected.mul(fresnel).mul(shine).mul(.736))
  damp.colorNode=road.colorNode.mul(shine.mul(.69).oneMinus())
  const p=l.mapPoint(positionWorld),n=normalWorld
  const tri=planes(p,n)
  // Rotate the two aggregate fields independently. Integer turns
  // over the texture datum keep every stone fixed through a rebase.
  const gravelUV=vec2(p.x.mul(.684).add(p.z.mul(2961/9000)),p.z.mul(.684).sub(p.x.mul(.329)))
  const fines=vec2(p.x.mul(.209).sub(p.z.mul(.132)),p.z.mul(.209).add(p.x.mul(.132)))
  const gravel=texture(a['scree-n'],gravelUV).bias(l.sampleBias.sub(.74))
  const slope=gravel.rbg.sub(vec3(.721,.952,.719)).mul(2.44)
  const bedding=vec3(slope.x.mul(.9012).sub(slope.z.mul(.4334)),slope.y,slope.z.mul(.9012).add(slope.x.mul(.4334)))
  const shingle=gravel.aaa.add(vec3(.059,0,-.106)).max(0)
  const {broad,channels,bars,station,braid}=riverbed(a,l,p)
  const bands=texture(a.clouds,vec2(p.z.add(p.x.mul(.548)),p.y.add(p.x.mul(.36))).mul(.017)).rgb
  const fall=vec2(p.x.mul(.047).add(p.z.mul(.018)),p.z.mul(.117).sub(p.x.mul(.036))).add(bands.rg.mul(.13))
  const vegetation=texture(a.pasture,p.xz.mul(.122)).bias(l.sampleBias.sub(.93))
  // A canted footprint follows the river. At grazing incidence the
  // depth derivative spans several metres even while a tuft is still
  // several pixels wide. Filter the crown at the eye's angular scale.
  const reed=vec2(p.x.mul(93).add(p.z.mul(13)),p.z.mul(18).sub(p.x.mul(57))).div(9000)
  const footprint=positionWorld.sub(cameraPosition).length().mul(.0261).max(1.7).log2()
  const crown=texture(a.pasture,reed.add(bands.rg.mul(.044))).level(footprint)
  const duff=vec2(p.x.mul(.415).add(p.z.mul(.137)),p.z.mul(.415).sub(p.x.mul(.137)))
  const scatter=texture(a.pasture,duff.add(bands.rg.mul(.055)))
  // The default device has 16 texture slots. Share five maps with
  // existing samples at different scales, keeping all four shadow maps,
  // the surveyed river, snow normals and the transition across tiles.
  // Recenter each substitute around the original texture's channel means.
  const blades=texture(limited?a.pasture:a.grass,p.xz.mul(.307)).bias(l.sampleBias.sub(.77)).rgb
  const grass=limited?blades.add(vec3(.333,.146,.091)):blades
  const marble=limited?tri(a.shale,.052).add(vec3(.063,.138,.195)):tri(a.rock,.052)
  const ridges=limited?tri(a.splits,.052,'gb'):tri(a['rock-n'],.052,true)
  const chips=limited?texture(a['scree-n'],fines).bias(l.sampleBias.sub(.89)).a.sub(.513).mul(1.47).add(.496):
    texture(a.seal,fines).bias(l.sampleBias.sub(.89)).r
  // The whole valley and most of the forest have no snow. Omit the
  // seven ice and wind samples there. Every tile touching the snow
  // line still uses the full material right up to its edge.
  function terrain(open,snow,lowland=false){
    const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide,fog:false})
    const biome=snow?weather:vec4(weather.x,open?float(0):weather.y,0,weather.w)
    const powder=snow?(limited?vec3(tri(a.shale,.131).r.mul(.81).add(.3)):tri(a.powder,.131)):vec3(.5)
    mat.colorNode=landscape(v,biome,p,l.mapPoint(cameraPosition),n,l.dir,l.sunColor,l.gold,l.ocean,l.visibility(positionWorld,n),l.local(n),
      grass,bars,channels,marble,tri(a.shale,.259),shingle,broad,bands,
      ridges,tri(a.splits,.259,'gb'),
      powder,snow?tri(a['powder-n'],.247):vec3(.5),snow?texture(a['powder-n'],fall).rgb:vec3(.5),
      bedding,
      varying(attribute('shelter','float')),tri(a.shale,.036),tri(a.splits,.036,'gb'),l.imprint,
      vegetation.rgb,texture(a.pasture,p.xz.mul(87/9000).add(bands.rg.mul(.043))).bias(l.sampleBias.sub(.364)).rgb,
      open?scatter.bias(l.sampleBias.sub(1.38)).rg:vec2(scatter.bias(l.sampleBias.sub(.885)).a,vegetation.a),varying(attribute('flood','float')),
      varying(attribute('verge','float')),chips,
      // Downstream of the pass all three masks for the glacial basin
      // are identically zero. Use a constant station inside that stretch
      // to omit its reed beds, terrace blending and aerial river map.
      varying(attribute('pasture','vec4')),...stratumSamples(a,p),
      lowland?float(20000):station,lowland?vec3(0):braid,open&&!lowland?crown.rgb:vec3(.344,.433,.384))
    return mat
  }
  // Terrain variants use separate node graphs. Delay construction
  // until their tiles arrive with the matching textures.
  let ground,wood,coast,plain
  return {road,damp,
    get ground(){return ground??=terrain(false,true)},
    get wood(){return wood??=terrain(false,false,true)},
    get coast(){return coast??=terrain(true,false,true)},
    get open(){return plain??=terrain(true,false)}}
}

export function surface(buf,mat){
  const geo=new T.BufferGeometry()
  setBounds(geo,buf.bounds)
  geo.setAttribute('position',new T.BufferAttribute(buf.p,3))
  geo.setAttribute('uv',new T.BufferAttribute(buf.uv,2))
  geo.setAttribute('state',new T.BufferAttribute(buf.state,4))
  if(buf.veil)geo.setAttribute('pasture',new T.BufferAttribute(buf.veil,4,true))
  if(buf.ao)geo.setAttribute('flood',new T.BufferAttribute(buf.depth||new Float32Array(buf.ao.length).fill(100),1))
  if(buf.ao)geo.setAttribute('verge',new T.BufferAttribute(buf.verge||new Float32Array(buf.ao.length).fill(4.318),1))
  if(buf.ao)geo.setAttribute('shelter',new T.BufferAttribute(buf.ao,1))
  geo.setIndex(new T.BufferAttribute(buf.idx,1))
  if(buf.n)geo.setAttribute('normal',new T.BufferAttribute(buf.n,3))
  else geo.computeVertexNormals()
  const m=new T.Mesh(geo,mat)
  m.receiveShadow=true;m.castShadow=!mat.isMeshStandardNodeMaterial
  return m
}
