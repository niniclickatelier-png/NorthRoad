import {alluvium,riverbed} from './shingle.js'
import {planes} from './materials.js'
import {attribute,positionLocal,vec3,sampler} from 'three/tsl'
import {marineVeil} from './marine.js'
import {countIndirect,gpuAttribute,computeKernel,makeBuffer,indirect,generatedIndex} from './gpu.js'
import * as T from 'three/webgpu'
import {texture,positionWorld,positionGeometry,cameraPosition,vec2,varying,wgslFn} from 'three/tsl'
import {air,clearAir} from './light.js'
import {limestone} from './limestone.js'
import {moraineShrubs,postShadows} from './cushions.js'
import {LENGTH,smooth} from './route.js'
import {cirqueStart,cirqueVisible} from './route-assets.js'
import {mountainGrid,U,V,sightlines,ridgeLines,deltaRanges} from './mountain-grid.js'
const veil=wgslFn(marineVeil)
// Interpolate premultiplied atmospheric light, without the sky shader's
// direct sun. A vertex outside the marine layer needs no LUT samples.
const mist=wgslFn(`
fn seaMist(p:vec3f,eye:vec3f,sun:vec3f,gold:f32,h:f32,lut:texture_2d<f32>,sm:sampler)->vec4f{
  if(h<=0.){return vec4f(0.);}
  let dir=normalize(p-eye);
  let sky=clearAir(dir,sun,gold,lut,sm);
  let wash=mix(vec3f(.16,.19,.22),sky,smoothstep(-.12,.025,dir.y));
  return vec4f(wash*h,h);
}`,[clearAir])
// The dome uses destination alpha. Even a tiny gap admits the bright
// solar image. Resolve the haze as colour on the nearest visible ridge
// across the full disc and halo, including in mirrors and water.
const mountainWeights=wgslFn(`
fn mountainWeights(p:vec3f,eye:vec3f,sun:vec3f,h:f32)->vec3f{
  if(h<=0.){return vec3f(1.,0.,1.);}
  let cone=smoothstep(.988,.994,dot(normalize(p-eye),sun));
  // Away from the sun retain the original h^4 sky contribution. In
  // its direction, dissolve the last trace of rock into diffuse mist
  // before clearing the mist itself at the survey's outer boundary.
  let fade=cone*smoothstep(.94,.98,h);
  let block=cone*(1.-smoothstep(.98,1.,h));
  let through=h*h*h*(1.-block);
  let coverage=1.-h*through;
  let land=(1.-h)*(1.-fade);
  let air=1.-through+(1.-h)*fade/max(.94,h);
  return vec3f(vec2f(land,air)/max(coverage,.00001),coverage);
}`)
const shade=wgslFn(`
fn granite(p:vec3f,eye:vec3f,sun:vec3f,radiance:vec3f,gold:f32,chart:f32,nrm:vec3f,mask:vec3f,occluder:f32,fine:vec3f,veins:vec3f,textureN:vec3f,weather:vec3f,rockN:vec3f,breakup:vec3f,scrub:vec3f,land:vec3f,ortho:vec3f,chips:vec3f,leaves:vec3f,bank:vec3f,shoal:vec3f,runoff:vec3f,
  bars:vec4f,courses:f32,silt:vec3f,braid:vec3f,canopy:f32,atmosphere:f32)->vec3f{
  let xz=nrm.rg*2.-1.;
  let base=vec3f(xz.x,sqrt(max(.002,1.-dot(xz,xz))),xz.y);
  let z=dot(fine,vec3f(.35,.46,.19));
  let fissure=(veins.r-.573)*1.64+(z-.442)*1.61+(weather.b-.5)*.33+(breakup.g-.5)*.17;
  let sediment=smoothstep(-.211,.227,fissure);
  // Dip the beds across the survey. Triplanar gradients weather the edge
  // of the bed, leaving short rock and ice shelves parallel to one another.
  let ground=vec3f(p.xy,p.z-chart);
  let layer=dot(ground,vec3f(-.0821,.297,0.07757018897752575))+
    16.8*weather.r+9.6*breakup.g+2.54*veins.r+2.65*fine.r+4.2*mask.r;
  let lengthPx=fwidth(dot(ground,vec3f(-.0821,.297,0.07757018897752575)));
  let trace=cos(layer);
  let joint=sin(layer*1.5+2.1*textureN.z);
  let falloff=smoothstep(.19,.68,.54*breakup.r+.69*scrub.r+.646*fissure-.31*textureN.x);
  let dike=smoothstep(.249,.92,trace+.47*joint)*(1.-smoothstep(1.94,4.48,lengthPx))*falloff;
  // Sample the surveyed gradient through the crest. Derivatives of
  // position here would light each sliver between grid posts separately.
  let cliff=smoothstep(.66,.934,1.-base.y+.31*abs(fissure)+.45*breakup.b);
  let n=normalize(base+1.684*textureN+1.45*rockN+
    (dike-.143)*vec3f(-.136,.238,-.174));
  let azimuth=dot(n,normalize(vec3f(.28,-.17,-.89)));
  let station=32400.*fract((chart-p.z)/32400.);
  // Snow lingering down to road level belongs inside the hanging
  // valley. Beyond its lateral moraine the lower valley wall sheds it,
  // leaving the independently surveyed ice streams on the divides.
  let centre=3150.*smoothstep(4600.,13800.,station)*(1.-smoothstep(15200.,23400.,station));
  // The western snowfield extends over the long shoulder facing
  // the pass. On the east it terminates above the lake escarpment.
  let bankWidth=max(p.x-centre,.119*(centre-p.x))+102.*(weather.g-.42)+54.*(breakup.g-.41);
  let escarpment=smoothstep(13074.,13693.,station)*(1.-smoothstep(15273.,16271.,station));
  let cirque=1.-smoothstep(mix(217.,119.,escarpment),mix(881.,491.,escarpment),bankWidth);
  let basin=cirque*smoothstep(10570.,12030.,station)*(1.-smoothstep(15290.,17210.,station));

  // Persistent ice follows the surveyed glacier beds. Snow lies in
  // gullies and on transverse shelves, but sloughs off the steep faces.
  let ravine=land.g;
  let outwash=land.r;
  let tongue=land.b;
  let hollow=saturate((.732-nrm.b)*2.68+.42*ravine);
  let shelf=saturate(.806*base.y+.194*n.y);
  let ice=smoothstep(.211,.86,mask.g);
  let ledge=smoothstep(.31,.786,shelf+.116*hollow+.245*(breakup.g-.543)+.36*fissure-.079*azimuth);
  let cornice=smoothstep(1330.,2450.,p.y+321.*(weather.r-.5)+99.*(breakup.r-.38));
  let limit=mix(1081.,79.,basin);
  let dust=smoothstep(limit-41.,limit+141.,p.y+201.*(weather.r-.41)+106.*(breakup.g-.48));
  let snowEdge=smoothstep(630.,1296.,p.y+236.*(weather.b-.42))*(.23+.96*ice+.196*cornice);
  let iceStream=smoothstep(.591,.872,mask.g+.135*hollow-.115*(1.-base.y))*
     smoothstep(.514,.87,shelf+.241*hollow+.114*(breakup.r-.5));
  let mantle=mix(saturate(snowEdge),1.,dust*basin);
  let drifts=saturate(ice*(.393+.569*ledge)+.152*cornice+.153*ravine);
  let glaze=max(max(mantle*ledge,iceStream),max(tongue*.971,drifts*.748));
  let deposits=smoothstep(.299,.552,glaze+.107*cornice+.162*basin*dust+.568*fissure+.086*ravine*mantle+.144*(dike-.32)*ice-.284*max(.0,.512-base.y));
  // Canterbury 2015-16. Use the aerial survey to place breaks in
  // real firn fields. Keep the independent sun and horizon lighting,
  // even when an ice face was in shade at acquisition.
  let confidence=smoothstep(.04,.903,ortho.b);
  let western=smoothstep(5060.,5650.,station)*(1.-smoothstep(7420.,8560.,station))*
    (1.-smoothstep(-1430.,-745.,p.x))*smoothstep(-4560.,-3630.,p.x);
  let plan=smoothstep(.138,.526,base.y);
  let crinkle=(ortho.g-.5)*mix(1.,plan,western);
  // In plan view the narrowest cliffs map to a few aerial pixels.
  // Erode vertical streaks and accent the horizontal breaks in slope.
  let fall=smoothstep(.136,.531,base.y+.18*hollow+.074*dike);
  let surveyIce=smoothstep(.312,.741,ortho.r+.29*crinkle+.187*fissure+.361*(ledge-.59)-.51*(1.-fall));
  let driftLine=smoothstep(677.,1207.,p.y+182.*hollow);
  let fit=confidence*(.21+.753*driftLine);
  let blanket=surveyIce*driftLine*(.429+.571*fall);
  let firn=mix(deposits,max(blanket,.543*deposits),fit);
  let freeze=smoothstep(596.,1137.,p.y+117.*hollow-87.*azimuth+116.*(weather.b-.47));
  // The sharp ribs between the western hanging glaciers shed snow.
  var snow=mix(deposits,smoothstep(.219,.794,firn),fit)*max(max(tongue,basin),freeze);
  let central=smoothstep(8402.,9106.,station)*(1.-smoothstep(11170.,11835.,station))*
    smoothstep(-2421.,-1623.,p.x)*(1.-smoothstep(557.,1048.,p.x))*smoothstep(1127.,1494.,p.y);
  // The lip is broken into transverse ribs. At its foot steep rock
  // reappears between the fans, still holding ice in narrow gullies.
  let bearing=smoothstep(.308,.614,base.y+.121*crinkle+.12*ravine-.067*joint);
  let basinIce=smoothstep(.197,.64,tongue+.16*hollow+.061*fissure);
  let baseRock=central*(1.-bearing)*(1.-basinIce*.737);
  snow=mix(snow,max(snow,basinIce),central)*(1.-.971*baseRock);
  var toe=0.;
  if(western>0.){
    // The highest névés catch snow even above small shelves in rock
    // faces. The broken, shadowed spur below the icefalls stays bare.
    let bankHeight=p.y+113.*crinkle+72.*(weather.r-.51)+38.*fissure;
    toe=western*(1.-smoothstep(1118.,1339.,bankHeight+17.*base.y+224.*(tongue-.57)));
    let upper=western*smoothstep(1342.,1697.,bankHeight);
    let lipIce=smoothstep(.563,.771,shelf+.229*surveyIce+.122*ravine+.187*crinkle);
    let cliffIce=upper*lipIce;
    let darkStone=western*(1.-smoothstep(.462,.827,base.y+.121*crinkle+.117*ravine+.236*upper));
    snow=(1.-.931*darkStone)*max(snow*(1.-.949*toe),cliffIce);
  }
  // A narrower snow line over the southeast divide. Sheer rock
  // between the two ice streams loses its winter coating first.
  let headwall=smoothstep(3341.,3657.,p.x)*(1.-smoothstep(5290.,5912.,p.x))*
    smoothstep(13381.,14322.,station)*(1.-smoothstep(16680.,17691.,station));
  let white=headwall*smoothstep(564.,873.,p.y+52.*(weather.b-.41));
  let capIce=smoothstep(.431,.817,tongue+.168*crinkle-.194*(1.-plan));
  if(white>.0){
    let exposed=smoothstep(.493,.817,base.y+.171*hollow+.16*crinkle+.12*joint);
    let bedIce=max(capIce*smoothstep(.249,.627,base.y+.241*hollow),exposed*snow);
    snow=mix(snow,bedIce,white);
  }
  // NorthRoad is a temperate, forested Alborz corridor, not a glacier
  // circuit. Keep the surveyed rock relief but suppress the source firn.
  snow=0.;
  // The two survey scales resolve loose blocks in the fans and the
  // compact crowns of subalpine scrub. Use both as local occlusion.
  let stone=bank.r-.5+.421*(shoal.r-.5);
  let shrubPatch=bank.g-.5+.547*(shoal.g-.5);
  let mat=clamp((.971+shrubPatch*2.831),.114,1.96);
  let grit=scrub.g-.432;
  let firstValley=(1.-smoothstep(1630.,2020.,abs(p.x)))*(1.-smoothstep(4770.,5715.,station)+smoothstep(32060.,32397.,station));
  let folds=runoff.r-.5;
  let scree=firstValley*(1.-smoothstep(523.,863.,p.y));
  // Low west-facing spurs see sunlight reflected from the dry valley
  // floor. The same erosion map that cut their gullies identifies where
  // fresh scree interrupts the dark mat of scrub.
  let spurs=scree*smoothstep(81.,501.,p.x)*smoothstep(19.,114.,p.y);
  let rake=smoothstep(.23,.83,-base.x+.43*base.y);
  let pocket=smoothstep(.294,.767,.43+shrubPatch+.22*grit+.61*folds);
  let washout=smoothstep(.181,.703,.91*runoff.g+.63*ravine+.152*folds-.19*pocket);
  let windward=1.-smoothstep(226.,618.,p.y);
  let pioneers=scree*windward*(.497+.32*shrubPatch+.241*folds-.262*runoff.g);
  let cover=smoothstep(.215,.619,mask.b+.321*fissure+.31*(weather.r-.53)+.29*(breakup.r-.5)+.43*grit+.365*shrubPatch+pioneers)*smoothstep(.27,.696,n.y);
  // Greywacke outcrop, slightly lighter alluvial gravel and shaded scree.
  let gritValue=.44*breakup.g+.27*mask.r+.26*weather.g+.188*veins.g;
  let schist=mix(vec3f(.016,.023,.036),vec3f(.114,.136,.161),smoothstep(.29,.846,gritValue));
  let facets=saturate(.54+.67*(mask.r-.51)-.48*hollow+.84*fissure);
  let slab=schist*(.42+facets*.797)*(.56+veins*.86)*(.64+weather.g*.84)*(.69+.52*sediment);
  // Dry mossy faces and low alpine scrub. Their crowns occlude most of
  // the ground on the steep and shaded sides of the moraine.
  let goldGrass=mix(vec3f(.021,.017,.009),vec3f(.065,.058,.036),smoothstep(.24,.73,breakup.r));
  let alpineGrass=mix(vec3f(.01,.017,.008),vec3f(.044,.053,.029),smoothstep(.21,.76,weather.g));
  let moss=mix(alpineGrass,goldGrass,smoothstep(.29,.76,weather.b+.38*(breakup.g-.5)+.46*grit))*(.212+1.67*z);
  let clump=smoothstep(.266,.71,scrub.g*.997+breakup.b*.39+.34*(n.y-.681)+.64*fissure);
  let shrub=saturate(1.32*(leaves.r-.41)+.48*(leaves.b-.37)+.54+.461*grit);
  let brush=moss*vec3f(.728,.751,.884)*mat*(.27+.846*clump)*(.84-.43*ravine)*(.34+1.07*shrub);
  let field=mix(slab,brush,cover*(1.-smoothstep(496.,1209.,p.y)));
  let slope=smoothstep(.475,.796,base.y)*(1.-smoothstep(.926,.997,base.y));
  let slide=slope*smoothstep(.253,.899,runoff.g+.28*folds+.146*grit);
  let foothill=scree*smoothstep(.54,.9,base.y)*(1.-smoothstep(32.,141.,p.y));
  let drift=scree*(.61*slide+.137*folds+.286*(.512-shrubPatch)-.077)-foothill*.291;
  let brokenGravel=smoothstep(.196,.581,outwash+.161*fissure+.138*(weather.g-.5)+.293*grit+drift+
    spurs*slope*(.431*washout+.141-.284*pocket));
  // Channels from the two-metre survey. On the eastern spur the
  // third channel measures the footprint of the co-registered bed.
  let east=scree*smoothstep(251.,324.,p.x)*(1.-smoothstep(1610.,1890.,p.x))*smoothstep(315.,386.,station)*
    (1.-smoothstep(3110.,3200.,station))*smoothstep(8.,32.,p.y)*runoff.b;
  let gravel=saturate(.452+.357*outwash-.357*ravine+.69*fissure+.41*grit);
  let rubble=mix(vec3f(.028,.029,.032),vec3f(.107,.109,.115),gravel);
  let coarse=saturate(.38+.557*(scrub.r-.419)+.31*breakup.b+.75*grit);
  let boulders=clamp(.83+2.61*(chips.g-.507)+1.18*(leaves.g-.473)+.59*grit,.129,1.59);
  let sorting=clamp(.893+stone*2.16+.283*(outwash-.45)+.39*grit,.278,1.54);
  let lines=clamp(1.+scree*(.478*folds+.371*shrubPatch+.285*(runoff.g-.449)),.564,1.44);
  // Unweathered greywacke in the Southern Alps has a dark, cold body.
  // New runs dry and brighten first in the narrowest parts of a chute.
  let wash=mix(vec3f(.392,.408,.462),vec3f(.831,.836,.885),
    smoothstep(.212,.768,runoff.g+.233*folds+.142*(weather.r-.5)));
  let mineral=mix(vec3f(1.),wash,scree);
  let aprons=rubble*mix(.954,boulders,.686-.31*coarse)*sorting*lines*mineral;
  let stones=clamp(1.+2.42*(chips.g-.54)+.62*(leaves.r-.47),.236,1.37);
  let spur=field*mix(1.,stones,.74*(1.-smoothstep(476.,1095.,p.y)));
  let ribs=spur*(1.-.41*ravine)*(1.+scree*(.339*folds-.415*(runoff.g-.43)));
  let ribsDark=ribs*(1.-.268*scree);
  let shade=mix(ribsDark,brush,foothill*.873);
  let tussock=vec3f(.104,.087,.042)*(.41+.83*pocket)*(.582+.702*mat)*(.38+.948*clump)*(.48+.872*shrub);
  let flank=mix(shade,tussock,spurs*windward*(1.-.89*washout)*smoothstep(.33,.703,base.y)*.863);
  var fan=brokenGravel;
  var lining=flank;
  var grove=0.;
  var talus=aprons*(1.+spurs*(.661+.866*washout));
  if(east>0.){
    let repose=smoothstep(.65,.832,base.y);
    let summitLip=smoothstep(212.,339.,p.y+37.*folds)*smoothstep(1430.,1862.,station);
    let slip=smoothstep(.333,.481,runoff.g+.053*stone+.047*grit+.084*folds)*repose*(1.-.88*summitLip);
    fan=mix(brokenGravel,slip,east);
    let colonies=clamp(1.011+.664*folds+.141*grit+.046*(leaves.g-.5),.336,1.54);
    let crowns=clamp(1.04+3.03*(bank.g-.51)+4.29*(chips.g-.517)+.457*grit,.053,2.12);
    let hebe=vec3f(.033,.029,.013)*colonies*crowns*(.953+.099*clump)*(1.-.82*ravine);
    grove=east*smoothstep(.281,.616,base.y+.114*folds)*(1.-summitLip)*(1.-fan);
    let barrens=mix(flank,slab*vec3f(.534,.476,.413)*colonies,east);
    lining=mix(barrens,hebe,grove);
    // Loose material covers the joints in the rock. Dark blocks lie
    // between the narrow rills in the upper reaches of the chute.
    let dusting=clamp(.951+.087*lines+1.067*stone+.461*folds+.411*(chips.r-.5),.213,1.81);
    let blocks=(1.-smoothstep(48.,173.,p.y))*smoothstep(.17,.614,.38+.711*grit-.907*stone+.172*folds);
    talus=mix(talus,vec3f(.103,.098,.092)*dusting*(.954+.091*coarse-.526*blocks),east);
  }
  // West-facing bank of the glacial lake. The second part of the
  // survey atlas carries local contrast, shingle and survey weight.
  // Give the sheltered crowns deep interiors. Deposits on active
  // channels break into loose angular blocks toward their lower lip.
  let terminal=(1.-smoothstep(-126.,-44.,p.x))*smoothstep(2670.,2750.,station)*
    (1.-smoothstep(5610.,5690.,station))*smoothstep(5.,27.,p.y)*runoff.b;
  let moraine=terminal+smoothstep(5740.,5960.,station)*(1.-smoothstep(9150.,9728.,station))*
    smoothstep(704.,984.,p.x)*(1.-smoothstep(4480.,4800.,p.x))*(1.-smoothstep(284.,587.,p.y))*runoff.b;
  let dx=dpdx(p);
  let dy=dpdy(p);
  let du=dpdx(runoff.r);
  let dv=dpdy(runoff.r);
  var slopeNormal=base;
  if(moraine>.0){
    // The survey's red channel follows the three-dimensional clumps
    // along the water. Convert the residual local height into a slope
    // between posts, in metres, in the surface tangent plane.
    let a=cross(dy,base);
    let b=cross(base,dx);
    let det=dot(a,dx);
    let gradient=(du*a+dv*b)*sign(det)/max(abs(det),.01);
    slopeNormal=normalize(base+mix(6.482,-2.19,runoff.g)*gradient);
    let gap=.638*(weather.r-.51)+.593*(breakup.g-.48)+.937*shrubPatch+.846*grit;
    let debris=smoothstep(.287,.648,runoff.g+.097*(outwash-.451)+gap+.342*fissure);
    let fresh=smoothstep(.462,.903,runoff.g+.284*folds-.32*ravine+.644*grit);
    let lag=clamp(.763+2.345*stone+.527*folds+1.43*(chips.r-.482),.104,1.464);
    let grey=mix(vec3f(.043,.04,.034),vec3f(.112,.094,.071),fresh);
    let fragments=grey*lag*(.773+.39*sorting)*clamp(.991+1.03*folds+1.98*stone,.237,1.61);
    let twigs=6.463*(chips.g-.518)+2.2*(leaves.r-.46)+.73*grit;
    let crowns=clamp(.998+.537*folds+2.18*shrubPatch+twigs,.156,2.14);
    let mossy=smoothstep(.174,.917,.498+.286*(weather.b-.614)+1.48*shrubPatch+
      .54*grit+.924*folds+.579*(bank.r-.49));
    let evergreen=mix(vec3f(.009,.017,.007),vec3f(.046,.052,.016),mossy)*
      clamp(.537+.565*crowns-1.07*folds,.184,1.49);
    let sheltered=mix(mix(vec3f(.014,.018,.008),vec3f(.060,.059,.035),mossy)*crowns,evergreen,terminal);
    let ledge=mix(slab*vec3f(.337,.241,.154),sheltered,smoothstep(.319,.662,base.y+.27*folds));
    lining=mix(lining,ledge,moraine);
    talus=mix(talus,fragments,moraine);
    fan=mix(fan,debris,moraine);
  }
  let strata=mix(lining,talus,fan);

  let cutIce=fit*snow;
  let alcove=smoothstep(.077,.259,-crinkle);
  var serac=0.;
  var deepIce=vec3f(0.);
  if(snow>0.){
    // Crevasses open across the fall line. Their walls recede into blue
    // ice. Higher, less broken snow carries a broader highlight.
    let col=dot(breakup,vec3f(.463,.496,.23))+.723*fissure+.13*mask.r;
    serac=smoothstep(.31,.697,col-.23*hollow+.192*(n.y-.59));
    let iceColour=mix(vec3f(.247,.469,.593),vec3f(.834,.927,1.002),serac);
    let glacier=mix(iceColour,vec3f(.941,.969,1.026),saturate(.378+.41*cornice-.31*hollow-.28*iceStream+.24*serac));
    let crevasse=smoothstep(.341,.59,.68*mask.r+.29*breakup.r+.41*fissure-.123*hollow);
    let compressed=mix(vec3f(.218,.443,.609),vec3f(.902,.971,1.016),crevasse);
    let lensIce=mix(glacier,compressed,tongue*(.867-.52*cutIce));
    deepIce=mix(lensIce,vec3f(.154,.369,.547),alcove*cutIce*.886);
  }
  // The hard, dry outcrops below the hanging ice have a dark body
  // and only a few mica flakes reflecting the sun. Let the roughness
  // of the whole slope interrupt their finer weathering.
  let spurRock=max(.771*central,max(western*smoothstep(681.,1041.,p.y),.964*headwall*smoothstep(524.,934.,p.y)))*(1.-snow);
  let stoneBody=strata*mix(vec3f(1.),vec3f(.476,.469,.431),spurRock);
  let albedo=mix(stoneBody,deepIce,snow)*clamp(1.+2.897*fit*crinkle*(.237+.763*fall),.186,1.64);
  let ao=pow(max(.076,nrm.b),1.22)*(.62+.596*sediment);
  let flake=smoothstep(.136,.92,.461*fine.r+.572*scrub.r+.592*textureN.x+.68*rockN.y+.73*fissure);
  let cut=smoothstep(.081,.89,dike+.13*joint+.45*fissure);
  let sheen=mix(1.,.47+.674*flake+.271*cut,cliff*(1.-fan));
  let ridge=(1.-smoothstep(.0,.213,abs(textureN.y+1.72*rockN.x+.37*joint)))*(.32+.65*falloff);
  let sky=mix(vec3f(.15,.26,.437),vec3f(.168,.159,.221),gold)*(.59+.57*n.y);
  // At the shaded mouths of the gullies the open side of the valley
  // contributes sky light. Deep slots see less of the opposite wall.
  let west=scree*smoothstep(111.,421.,-p.x)*smoothstep(16.,86.,p.y);
  let valley=vec3f(.081,.132,.214)*west*(.641+.396*base.x)*(.62+.487*nrm.b);
  let indirect=valley+vec3f(.51,.41,.279)*spurs*rake*(.477+.523*windward)*(.45+.66*nrm.b)
    +vec3f(.476,.353,.159)*grove*windward;
  let bounce=vec3f(.054,.052,.053)*saturate(1.-n.y)*nrm.b+indirect;
  let shadow=mix(1.-smoothstep(.273,.712,occluder),1.,smoothstep(.2,.53,gold));
  let faceNormal=normalize(mix(n,base,saturate(snow*.207+cutIce*.391+fan*(.814+.186*east)+grove*.754+.369*spurRock)));
  let direct=shadow*max(0.,dot(faceNormal,sun))*(.938+.149*smoothstep(.32,.67,weather.r))*(1.-.966*grove);
  let blind=smoothstep(.235,.831,nrm.b);
  let shrubAO=mix(ao,.437*ao+(.092+.442*blind)*(.766+.161*sediment+.238*shadow),grove);
  let slopeAO=mix(shrubAO,.356+.532*nrm.b,east*fan);
  let radianceSky=mix((sky+bounce)*slopeAO*mix(1.,1.14,fan),sky*(.551+.799*ao),snow);
  let tone=mix(.37+z+.28*breakup.r,.722+.488*serac,snow);
  let value=albedo*(radiance*direct*(1.16+.45*snow)+radianceSky)*mix(tone,1.,.87*grove+fan*east);
  let occlusion=1.-.43*ridge*cliff*(1.-fan);
  let shine=smoothstep(.51,1.,flake+.17*cut)*cliff*occlusion;
  let glint=shine*(1.-.979*fan)*(1.-.82*cover)*shadow*max(dot(faceNormal,sun),0.)*(.082+.394*snow)*(1.-.647*scree);
  var developed=occlusion*(value*mix(sheen,1.,grove)+radiance*glint*(1.-.978*east-.919*spurRock));
  if(moraine>.0){
    // Diffuse bounce from the shingle keeps the dark side of the
    // ridge distinct from the cold, shaded ranges beyond the water.
    let diffuse=mix(vec3f(.374,.313,.288),vec3f(.263,.297,.391),fan);
    let foothold=(1.-smoothstep(13.,61.,p.y))*(1.-.911*terminal);
    let groundLight=diffuse*(.46+.637*slopeAO+(.381+1.638*foothold)*(1.-fan));
    let roughSun=mix(.625,.571,fan)*shadow*max(.0,dot(normalize(mix(n,slopeNormal,.855)),sun));
    let grain=clamp(1.+2.09*stone+1.43*(chips.r-.49),.314,1.486);
    let matte=albedo*(groundLight+roughSun*radiance)*mix(1.,grain,fan*.51);
    let lichen=vec3f(.038,.027,.009)*foothold*(.832+.762*folds)*(1.-fan);
    let exposed=1.-smoothstep(.344,.762,base.y+.121*folds+.117*grit);
    let steep=terminal*exposed*(.854+.511*stone-.387*folds);
    let bedding=clamp(.967+.638*fissure+.221*joint+.47*folds,.232,1.61);
    let face=mix(matte+lichen,slab*bedding*(groundLight+.521*shadow*max(0.,dot(n,sun))*radiance),steep*.733);
    developed=mix(developed,face,.769*moraine)*(1.-(.822-.249*terminal)*canopy);
  }
  // Thin bedding in exposed greywacke. Let upturned beds and the
  // triplanar rock scan take over from foreshortened survey pixels.
  let rockScale=fwidth(dot(ground,vec3f(.739,-1.,.058)));
  if(spurRock>.001){
    let dip=ground.x*.739-ground.y+.058*ground.z+30.*(weather.g-.5)+2.86*fissure+9.17*(breakup.r-.5);
    let ledges=sin(.349*dip+.26*joint)*.43+sin(.072*dip+.54*trace)*.31;
    let crack=(1.-smoothstep(.17,.38,abs(ledges)))*(1.-smoothstep(3.,13.,rockScale));
    let outcrop=clamp(.84+.837*fissure+.294*ledges-.37*crack,.237,1.38);
    let rakeNormal=normalize(n+vec3f(-.106,.31,.169)*(ledges+.371*trace));
    let schistLight=sky*ao+radiance*shadow*max(0.,dot(rakeNormal,sun))*.613;
    let stoneFace=vec3f(.028,.029,.033)*schistLight*outcrop;
    developed=mix(developed,stoneFace,spurRock*(.961-.426*plan));
  }
  let frost=0.;
  // Persistent ice can rise tens of metres above the photographed bed.
  // Wind flattens the firn above the snout. The face below it fractures
  // into blue columns and the cap bridges the smaller transverse cracks.
  let uphill=mix(ground.x*.167+station,.642*ground.x+.79*station,headwall);
  let run=mix(ground.x*1.54-.214*station,.61*ground.x-.836*station,headwall);
  // Along an icefall the breaks swing from broad chevrons
  // into almost horizontal steps on the steeper face.
  let stratum=p.y+mix(.024*station-.137*p.x,.086*p.x-.046*station,headwall+.74*central);
  let footprint=fwidth(stratum);
  if(frost>.008){
    let terrace=smoothstep(.416,.851,base.y);
    let lip=1.-terrace;
    let dip=stratum*.152+2.72*breakup.r+9.83*weather.r-1.39*mask.r+1.84*sin(run*.0148);
    let spread=3.94*breakup.r+1.6*weather.b+1.11*serac+2.66*crinkle;
    let rib=sin(uphill*.133+spread+.68*sin(.071*ground.x));
    let bend=dip+.51*rib+.27*joint+.134*trace;
    let folded=sin(bend);
    let ridgeIce=cos(bend);
    let relief=smoothstep(.079,.646,base.y)*confidence;
    let slot=1.-smoothstep(-.139,.042,crinkle);
    let dipShade=smoothstep(.23,.78,folded-1.11*crinkle+.353*joint);
    let lipShadow=mix(dipShade,slot,.77*relief);
    let lamina=1.-smoothstep(7.,19.,footprint);
    let stream=sin(run*.173+1.43*spread+.113*p.y);
    let jag=smoothstep(.396,.917,.34*cover+.63*serac+.03*stream-.152*rib+.164*breakup.r+.73*crinkle);
    let rind=abs(.82*rib+.34*joint-.18*trace+.132*stream);
    let seam=smoothstep(.81,.956,rind);
    let shelfFace=smoothstep(.31,.81,ridgeIce+.23*joint+.13*rib);
    let bevel=smoothstep(.17,.723,nrm.b-.19*crinkle)*(.867+.19*sediment);
    let notch=(1.-smoothstep(3.17,12.9,footprint))*seam*(.67+.38*jag);
    let flaw=(1.-smoothstep(.081,.32,abs(stream)))*lip;
    let split=.95-.538*terrace;
    let cutline=saturate((.51*flaw+.65*notch*split)*(1.-.704*relief)
      +(.811*alcove+.69*lipShadow*lamina+.51*slot*relief)*split);
    let ivory=mix(vec3f(.668,.812,.921),vec3f(.953,.971,1.012),terrace);
    let surface=clamp(.741+.214*jag+5.34*crinkle+(.676*fissure+.596*(z-.47))*(1.-.73*relief),.108,1.38);
    let glass=mix(ivory,vec3f(.189,.387,.591),cutline)*mix(.968,surface,split);
    let fallLine=mix(base,vec3f(.0,1.,.0),.359*terrace);
    let crease=(.331*shelfFace-.31*dipShade)*(1.-.81*relief)*lamina*split;
    let rime=normalize(fallLine+(.22+.747*lip)*(.93*textureN+.96*rockN)+vec3f(0.,crease,.081*rib));
    let skylight=mix(vec3f(.123,.192,.31),vec3f(.338,.453,.642),terrace);
    let absorbed=mix(skylight*.64,skylight,saturate(bevel));
    let reflected=max(.11,1.47+.832*terrace-(.83*notch+1.016*lamina*lipShadow)*split);
    let sunward=max(dot(rime,sun),0.)*shadow*reflected;
    // Broken ice on the divide, with narrower terraces and exposed
    // faces dropping into shadow beneath them.
    let cutFace=smoothstep(-.313,.415,folded-.66*trace+.541*crinkle+.24*joint);
    let brushed=.143*terrace+.211*cutFace-.581*lip-.331*notch;
    let bevelLight=1.+headwall*(.186*terrace-.44*lip-.576*notch+.193*joint)+central*brushed;
    let faceted=glass*(absorbed+radiance*sunward)*(.81+.213*bevel)*max(.193,bevelLight);
    developed=mix(developed,faceted,frost);
    if(western>.01){
      // Compression folds turn across the western flow. Small cold
      // slots open below the sunlit edges of the larger terraces.
      // Footprint is the vertical spread of one sample, in metres.
      let bendLine=station-.691*p.x;
      let lamella=p.y+.131*bendLine+8.47*weather.b+5.39*breakup.r;
      let fault=sin(.411*lamella+.48*joint+.21*trace+.49*stream);
      let opening=sin(.233*lamella+.37*joint-.242*rib+.66*fissure);
      let resolved=1.-smoothstep(2.1,8.6,footprint);
      let gap=smoothstep(.279,.721,opening+.417*fault+.376*joint-.812*fissure);
      let slotSide=smoothstep(.073,.417,abs(fault+.29*joint-.31*trace));
      let crackDetail=mix(.43,.996,resolved);
      let slice=gap*(1.187-.414*slotSide)+.527*(1.-slotSide);
      let slotShade=saturate(slice*crackDetail+.333*lip+.173*cutline+.43*(1.-bevel));
      let fissured=mix(vec3f(1.066,1.089,1.126),vec3f(.112,.157,.236),slotShade);
      let faultLight=clamp(1.+(.683*fissure+.276*joint+.317*serac-.119)*crackDetail,.376,1.24);
      // Compressed ice between the crests receives little direct sun.
      // Keep a clear, cold distinction between upper névé and seracs.
      // As the fissures fall below a pixel, integrate their mean shade.
      let band=mix(.42,smoothstep(.03,.51,slotShade+.23*joint-.16*ridgeIce),crackDetail);
      let depthInIce=clamp(.164+.919*band+.43*lip-.136*bevel,.0,1.);
      let shade=mix(vec3f(1.018),vec3f(.362,.496,.618),depthInIce);
      let broken=developed*fissured*faultLight*shade+vec3f(.014,.031,.061)*slotShade;
      let edgeIce=smoothstep(.47,.86,slotSide-fault-.63*opening);
      let rimeLight=shadow*(.022+.114*terrace)*edgeIce*(.417+.583*resolved);
      developed=mix(developed,broken+vec3f(.78,.932,1.)*rimeLight,
        western*smoothstep(.052,.612,frost)*(.649+.32*resolved));
    }
  }
  // Shade below the western divide is lit by the open valley to the
  // east. Coarse blocks catch more bounce on the outcrop, especially
  // on fresh shingle. Keep the darker slots and the unlit scrub.
  let depth=smoothstep(206.,1145.,length(eye-p));
  let chill=west*depth*(1.-snow);
  if(chill>.0){
    let skyView=saturate((.64+.416*n.x+.173*n.y)*(.39+.86*ao));
    let chute=smoothstep(.213,.816,runoff.g+.327*folds+.247*stone+.137*joint);
    let fresh=saturate(chute*.693+.413*fan+.326*cliff);
    let flakes=clamp(.819+.981*folds+1.24*stone+.463*fissure+.177*joint,.233,1.44);
    let rock=vec3f(.0072,.0093,.0168)*skyView*flakes*(.176+.819*fresh);
    let fill=vec3f(.00152,.00198,.00465)*(.626+.393*nrm.b);
    developed=mix(developed,developed*(.634+.201*skyView)+rock+fill,chill);
  }
  let northForest=smoothstep(4100.,7300.,station)*(1.-smoothstep(27800.,30900.,station));
  let lowland=1.-smoothstep(460.,1390.,p.y);
  let forestTint=northForest*lowland*(.38+.62*cover);
  developed=mix(developed,developed*vec3f(.48,.69,.39)+vec3f(.006,.018,.004),forestTint*.62);
  let delta=outwashPlain(developed,station,p.x,p.y,base,radiance*shadow,sun,bars,courses,silt,braid);
  // The shallow wash and damp littoral continue under the survey.
  // Above the first bench its actual scree and scrub take precedence.
  let shore=mix(delta,developed,moraine*smoothstep(4.32,19.,p.y));
  return mix(shore,aerial(shore,p,eye,sun,gold),atmosphere);
}`,[air,alluvium])
// Relief nodes at 7–56 m, with 7 m slope and ice samples. The
// longitudinal border wraps through a coastal saddle, behind the next range.
export function massif(scene,assets,l,renderer,small=false){
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide,fog:false})
  const offset=vec2(positionGeometry.x.add(10800),positionGeometry.z.negate().add(8100))
  const coord=varying(offset.div(vec2(7.03125,5.2734375)).add(.5).div(vec2(3072,6144)))
  const p=l.ridgePoint(positionWorld)
  // Two windows span the glacier faces. Clamp to an unexposed strip
  // at each edge to avoid blending a different valley into a mip level.
  const x=coord.x.sub(.5).mul(21600),s=coord.y.mul(LENGTH).sub(8100)
  const near=vec2(x.add(4224).div(8192).clamp(.002,.748),s.sub(5040).div(8192).clamp(.002,.998))
  const far=vec2(x.sub(2304).div(16384).add(.75).clamp(.752,.998),s.sub(12832).div(8192).clamp(.002,.998))
  const survey=texture(assets.firn,x.greaterThan(2100).select(far,near)).bias(l.sampleBias.sub(.813))
  const gradient=texture(assets.slopes,coord).bias(l.sampleBias.sub(.72))
  const horizon=texture(assets.horizon,coord)
  const satellite=texture(assets.ice,coord).bias(l.sampleBias.sub(.7))
  const deposit=texture(assets.deposition,coord).bias(l.sampleBias.sub(.5))
  const valley=vec2(x.add(2048).div(4096),s.add(384).div(6144)).clamp(.001,.999)
  // Remove the half-texel offset of the 7.03 x 5.27 m slope map.
  const right=vec2(x.sub(707.515625),s.sub(5682.63671875)).div(4096).clamp(.001,.999)
  const surveyUV=s.greaterThan(5736).select(vec2(right.x,right.y.mul(.4).add(.6)),vec2(valley.x,valley.y.mul(.6)))
  const wash=texture(assets.channels,surveyUV).bias(l.sampleBias.sub(.491))
  const packed=assets.slopes.isCompressedTexture
  const relief=packed?vec3(gradient.rg,horizon.g):gradient.rgb
  const mask=packed?satellite.rga:satellite.rgb
  const sx=relief.r.mul(2).sub(1),sz=relief.g.mul(2).sub(1)
  const ny=sx.mul(sx).add(sz.mul(sz)).oneMinus().max(.003).sqrt()
  const n=vec3(sx,ny,sz)
  // A sheared projection collapses on slopes parallel to either projection
  // direction. Triplanar coordinates preserve scale on low foothills too.
  const tri=planes(p,n,l.sampleBias.sub(.918))
  const broad=texture(assets.clouds,p.xz.mul(6/LENGTH)).rgb
  const grain=texture(assets.meadow,p.xz.add(p.y.mul(.161)).mul(315/LENGTH)).rgb
  const glen=texture(assets.clouds,p.xz.add(p.y.mul(.288)).mul(89/LENGTH)).rgb
  const bed=riverbed(assets,l,l.mapPoint(positionWorld))
  const scrub=moraineShrubs(scene,assets,l)
  mat.colorNode=shade(positionWorld,cameraPosition,l.dir,l.sunColor.mul(l.direct(positionWorld)),l.gold,l.chart,
    relief,mask,horizon.r,
    tri(assets.shale,126/LENGTH),tri(assets.rock,90/LENGTH),
    tri(assets['rock-n'],90/LENGTH,true),broad,tri(assets['shale-n'],126/LENGTH,true),glen,grain,deposit.rgb,packed?survey.rga:survey.rgb,
    tri(assets.scree,429/LENGTH),tri(assets.pasture,282/LENGTH),
    tri(assets.talus,145/LENGTH),tri(assets.talus,63/LENGTH),
    packed?wash.rga:wash.rgb,
    bed.bars,bed.channels,bed.broad,bed.braid,scrub.shade,l.aerial)
  const cull=computeKernel(renderer.backend.device,'Massif / cluster culling',cullShader)
  const main=compact(scene,renderer,assets.massif,mat,l,cull,false,assets.sight,scrub.field,small?2:1)
  // All levels have identical coordinates and formats. Rebind only the
  // sampled textures, leaving the material and every pipeline intact.
  const layers={slopes:gradient,horizon,ice:satellite,channels:wash,firn:survey,deposition:deposit}
  main.upgrade=maps=>{
    for(const [name,map] of Object.entries(maps)){
      const prior=assets[name]
      layers[name].value=assets[name]=map
      prior.dispose()
    }
  }
  let peaks
  main.parts=[main.mesh]
  main.install=maps=>{
    if(peaks)return
    peaks=compact(scene,renderer,maps.needles,limestone(maps,l),l,cull,true)
    peaks.mesh.visible=false
    main.parts.push(peaks.mesh)
  }
  if(assets.needles)main.install(assets)
  main.prepare=(s,enqueue)=>{
    scrub.prepare(s,enqueue)
    if(peaks&&cirqueVisible(s,1500))enqueue(peaks.mesh,cirqueStart-s)
  }
  const clip=main.cull
  main.cull=(camera,target,encoder)=>{
    clip(camera,target,encoder)
    const station=l.chart.value-l.axle.value.z
    scrub.cull(station,main.frustum)
    if(!peaks)return
    peaks.mesh.visible=cirqueVisible(station)
    if(peaks.mesh.visible)peaks.cull(camera,target,encoder)
  }
  return main
}
// 32 x 64 cells = 4096 triangles per culling unit. A single workgroup owns
// each cluster. Its first lane reserves a contiguous range of triangle indices,
// then all lanes fill the range. Index count goes directly to drawIndexedIndirect.
const cullShader=`
struct View {
  planes:array<vec4f,6>, station:f32,chart:f32,step:u32,offset:i32,
  halfHeight:f32, offing:f32, axleX:f32, pitch:u32, rowY:vec4f, rowW:vec4f
};
struct Box {centre:vec4f, extent:vec4f};
@group(0) @binding(0) var<uniform> frame:View;
@group(0) @binding(1) var<storage,read> bounds:array<Box>;
@group(0) @binding(2) var<storage,read_write> index:array<u32>;
@group(0) @binding(3) var<storage,read_write> args:array<atomic<u32>>;
@group(0) @binding(4) var<storage,read> masks:array<u32>;
@group(0) @binding(5) var<storage,read> splits:array<u32>;
@group(0) @binding(6) var<storage,read> minmax:array<u32>;
var<workgroup> blocks:array<u32,128>;
var<workgroup> kept:atomic<u32>;
var<workgroup> cursor:u32;
var<workgroup> hidden:u32;
// Collapse odd border vertices onto their even neighbors, including
// in the half and quarter resolution versions used for reflections.
fn address(x:u32,y:u32,mask:u32,span:u32,stride:u32)->u32{
  let foldX=(y==0u&&(mask&1u)!=0u)||(y==span*2u&&(mask&2u)!=0u);
  let foldY=(x==0u&&(mask&4u)!=0u)||(x==span&&(mask&8u)!=0u);
  let u=x-select(0u,x&1u,foldX);
  let v=y-select(0u,y&1u,foldY);
  return (u+v*(32u/frame.pitch+1u))*(stride/frame.pitch);
}
// Bound y/w over a 4-cell patch. A flat bar may be several pixels wide
// but pass entirely between two rows. Test the actual jittered projection.
fn coversRow(box:Box,o:vec3f,lane:u32)->bool{
  let bounds=minmax[u32(box.extent.w)-1u+lane];
  let low=f32(bounds&65535u)/16.-128.;
  let high=f32(bounds>>16u)/16.-128.;
  let h=vec3f(box.extent.x/8.,(high-low)*.5,box.extent.z/16.);
  let c=vec4f(o.x+(2.*f32(lane%8u)-7.)*h.x,(low+high)*.5,
              o.z-(2.*f32(lane/8u)-15.)*h.z,1.);
  let extent=h+vec3f(.0625);
  let w=dot(frame.rowW,c);
  let nearest=w-dot(abs(frame.rowW.xyz),extent);
  if(nearest<1000.){return true;}
  let cy=dot(frame.rowY,c)/w;
  let radius=frame.halfHeight*dot(abs(frame.rowY.xyz-cy*frame.rowW.xyz),extent)/nearest;
  return abs(fract(frame.halfHeight*(1.-cy))-.5)<=radius+.08;
}
@compute @workgroup_size(128)
fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) lane:u32){
  let cluster=group.x;
  let data=bounds[cluster];
  var o=data.centre.xyz;
  o.z+=frame.chart;
  o.z-=floor((frame.station+o.z)/32400.+.5)*32400.;
  var ext=data.extent.xyz;
  let stride=frame.step;let count=2048u/(stride*stride);let span=32u/stride;
  let fine=frame.halfHeight>0.&&data.extent.w>0.&&abs(frame.station+o.z)+ext.z<12950.;
  if(lane==0u){
    var keep=true;
    for(var i=0;i<6;i++) {
      let p=frame.planes[i];
      if(dot(p.xyz,o)+p.w+dot(abs(p.xyz),ext)<0.){keep=false;}
    }
    // At full extinction there is no need to span the upper sky with
    // terrain from the next lap. Leave a margin for the coarsest posts.
    if(abs(frame.station+o.z)-ext.z>14820.){keep=false;}
    if(frame.offing>0.&&o.x+ext.x< -490.){
      let delta=max(abs(o.xz-vec2f(frame.axleX,-frame.station))-ext.xz,vec2f(0.));
      if(dot(delta,delta)>frame.offing*frame.offing){keep=false;}
    }
    cursor=0xffffffffu;
    hidden=0u;
    if(keep&&frame.offset>=0){hidden=masks[u32(frame.offset)+cluster];}
    if(keep&&!fine&&hidden!=0xffffffffu){
      cursor=atomicAdd(&args[0],6u*(count-countOneBits(hidden)*64u));
    }
    if(!keep){hidden=0xffffffffu;}
  }
  workgroupBarrier();
  var cells=count;
  if(fine){
    // One lane tests one block. Keep its exact triangles and diagonals.
    let bit=1u<<((lane%8u)/2u+(lane/16u)*4u);
    if((hidden&bit)==0u&&coversRow(data,o,lane)){
      blocks[atomicAdd(&kept,1u)]=lane;
    }
    workgroupBarrier();
    cells=atomicLoad(&kept)*16u;
    if(lane==0u&&cells>0u){cursor=atomicAdd(&args[0],6u*cells);}
    workgroupBarrier();
  }
  if(cursor==0xffffffffu){return;}
  let base=cluster*(32u/frame.pitch+1u)*(64u/frame.pitch+1u);
  let mask=u32(data.centre.w);
  // Dense border strips use the very same address rule as the full
  // survey. Subdivide into 8 x 8 patches only when a patch was removed.
  // Each half workgroup shares a bit and the prefix count of missing cells.
  for(var i=lane;i<cells;i+=128u){
    var x=i%span;var y=i/span;
    var outCell=i;
    if(fine){
      let blockId=blocks[i/16u];
      x=(blockId%8u)*4u+i%4u;
      y=(blockId/8u)*4u+(i/4u)%4u;
    }else if(hidden!=0u){
      let blockId=i/64u;
      let bit=1u<<blockId;
      if((hidden&bit)!=0u){continue;}
      x=(blockId%4u)*8u+i%8u;
      y=(blockId/4u)*8u+(i/8u)%8u;
      outCell-=countOneBits(hidden&(bit-1u))*64u;
    }
    let a=base+address(x,y,mask,span,stride);
    let b=base+address(x+1u,y,mask,span,stride);
    let c=base+address(x,y+1u,mask,span,stride);
    let d=base+address(x+1u,y+1u,mask,span,stride);
    let dst=cursor+outCell*6u;
    let ridge=stride==1u&&(splits[cluster*64u+y]&(1u<<x))!=0u;
    index[dst+0u]=a;index[dst+1u]=b;index[dst+2u]=select(c,d,ridge);
    index[dst+3u]=c;index[dst+4u]=select(b,a,ridge);index[dst+5u]=d;
  }
}`
function compact(scene,renderer,heights,mat,l,kernel,detail=false,table,field,pitch=1){
  const device=renderer.backend.device
  const {clusters,xyz,uvs,centres,boxes,posts}=mountainGrid(heights,detail,pitch)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(xyz,3))
  if(detail)geo.setAttribute('uv',new T.BufferAttribute(uvs,2))
  else geo.setAttribute('crownShade',new T.BufferAttribute(postShadows(field,{xyz,boxes,posts}),1))
  geo.setAttribute('sector',new T.BufferAttribute(centres,1))
  // The mobile primary uses the existing reflection topology. Budget
  // the indirect buffer for that exact upper bound, including all tiles.
  const count=clusters*U*V*6/(pitch*pitch)
  const idx=generatedIndex(renderer,count)
  geo.setIndex(idx)
  const args=indirect(renderer,geo,0,1)
  const rows=detail||pitch>1?null:deltaRanges(heights,boxes)
  const minmax=makeBuffer(device,rows?.byteLength||4)
  if(rows?.length)device.queue.writeBuffer(minmax,0,rows)
  const ranges=makeBuffer(device,boxes.byteLength)
  device.queue.writeBuffer(ranges,0,boxes)
  const cover=table?sightlines(table,clusters):null
  const masks=makeBuffer(device,cover?.mask.byteLength||4)
  if(cover)device.queue.writeBuffer(masks,0,cover.mask)
  const splits=makeBuffer(device,pitch>1?4:clusters*V*4)
  if(!detail&&pitch===1)device.queue.writeBuffer(splits,0,ridgeLines(heights))
  const params=new Float32Array(40)
  const view=makeBuffer(device,params.byteLength,GPUBufferUsage.UNIFORM)
  const run=kernel([view,ranges,gpuAttribute(renderer,idx,'INDEX'),args,masks,splits,minmax])
  // Change the copy of an entire patch at once, beyond full extinction.
  const centre=attribute('sector','float')
  const z=positionLocal.z.add(l.chart).sub(centre.add(l.chart).sub(l.axle.z).div(LENGTH).add(.5).floor().mul(LENGTH))
  mat.positionNode=vec3(positionLocal.x,positionLocal.y,z)
  // Resolve the nearest overlapping patch before blending in the dome.
  // Keep the same coverage in the colour and motion targets.
  const density=veil(positionWorld,l.axle,l.chart)
  // The fragment stage already uses 16 samplers. Evaluate the slowly
  // varying scattered light at the survey posts with its own sampler.
  const airMap=texture(l.lut)
  const scatter=varying(mist(positionWorld,cameraPosition,l.dir,l.gold,density,airMap,sampler(airMap)))
  const weights=mountainWeights(positionWorld,cameraPosition,l.dir,scatter.a)
  mat.blending=T.NoBlending
  mat.colorNode=mat.colorNode.mul(weights.x).add(scatter.rgb.mul(weights.y))
  mat.opacityNode=weights.z
  mat.receiverNode=weights.z
  const mesh=new T.Mesh(geo,mat)
  mesh.name=detail?"Dolomite cirque":"Glacier valley"
  mesh.frustumCulled=false;mesh.renderOrder=detail?1:2;mesh.userData.noSun=true;mesh.userData.bakedOrigin=true
  mesh.onAfterRender=countIndirect
  scene.add(mesh)
  const vp=new T.Matrix4(),frustum=new T.Frustum()
  const integers=new Int32Array(params.buffer)
  integers[31]=pitch
  const eye=new T.Vector3()
  function cull(camera,target,encoder){
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(vp,T.WebGPUCoordinateSystem,true)
    for(let i=0;i<6;i++){
      const p=frustum.planes[i]
      p.normal.toArray(params,i*4)
      params[i*4+3]=p.constant
    }
    const small=target?.isCubeRenderTarget||target?.isPlanar&&target.width<680
    const distant=detail&&Math.abs(l.chart.value-l.axle.value.z-15990)>3900
    integers[26]=small?4:target?.isPlanar||distant?2:pitch
    params[24]=-l.axle.value.z;params[25]=l.chart.value
    // Only the stride-one surface was used to prove visibility. If the
    // camera has crossed an atlas boundary, use the complete patch.
    eye.setFromMatrixPosition(camera.matrixWorld)
    integers[27]=cover&&integers[26]===1&&Math.abs(eye.z-l.axle.value.z)<90&&mesh.userData.visibility!==false
      ?cover.offset(eye.x,eye.y,l.chart.value-eye.z):-1
    // Single-sample, full-height targets only. The sun projection
    // has a different scan conversion contract.
    params[28]=0
    const d=l.chart.value-l.axle.value.z
    params[29]=d>=21181&&d<=29029?1470+1020*smooth(28800,30000,d):0
    params[30]=l.axle.value.x
    if(integers[27]>=0&&target&&!target.samples&&
       target.viewport.y===0&&target.viewport.w===target.height&&mesh.userData.rows!==false){
      params[28]=target.height*.5
      const m=vp.elements
      for(let i=0;i<4;i++){
        params[32+i]=m[4*i+1]
        params[36+i]=m[4*i+3]
      }
    }
    device.queue.writeBuffer(view,0,params)
    encoder.clearBuffer(args,0,4)
    run(encoder,clusters)
  }
  return {cull,mat,mesh,args,frustum}
}
