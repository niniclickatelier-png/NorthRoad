// WebGL 2 on the loading worker. Epochs share the projection, never
// their material response. The original polygon stage bypasses every
// texture, shadow, atmospheric and post-process lookup.
import {surface} from './mesh.js'
const preamble=`#version 300 es
precision highp float;
precision highp int;
uniform int era;
uniform vec2 resolution;
uniform float distanceRun;
uniform float phase;
uniform vec3 sun;
`
export const plane=preamble+`
out vec2 coord;
void main(){
  coord=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(2.*coord-1.,0.,1.);
}`
const atlas=`
uniform mat3 lightFrame;
vec3 projectSun(vec3 world){
  return (lightFrame*world)*vec3(1./26.,1./28.,-1./64.);
}
`
const materialIDs=Object.entries(surface).map(([k,id])=>'const int '+k.toUpperCase()+'='+id+';').join('\n')
const roadside=`
layout(location=0) in vec3 point;
layout(location=5) in float anchor;
uniform highp sampler2D shifts;
vec3 position(){
  return anchor>0.?point+texelFetch(shifts,ivec2(int(anchor),0),0).xyz:point;
}
`
export const cast=preamble+atlas+roadside+`
layout(location=3) in float kind;
layout(location=4) in vec2 uv;
flat out int id;
out vec2 st;
void main(){
  gl_Position=vec4(projectSun(position()),1.);
  id=int(kind+.5);
  st=uv;
}`
export const depth=preamble+materialIDs+`
flat in int id;
in vec2 st;
uniform sampler2D shoots;
void main(){
  if((id==SPRAY||id==LEAF||id==TUFT)&&texture(shoots,st,-.51).g<.267)discard;
}`

const camera=`
uniform mat3 eye;
uniform vec3 origin;
uniform vec2 optics;
`
export const shape=preamble+camera+materialIDs+roadside+`
layout(location=1) in vec3 n;
layout(location=2) in vec3 color;
layout(location=3) in float kind;
layout(location=4) in vec2 uv;
out vec3 world;
out vec3 normal;
out vec3 colour;
out vec3 bary;
out vec3 st;
flat out int id;
flat out vec3 ink;
void main(){
  id=int(kind+.5);
  vec3 p=position();
  vec3 local=eye*(p-origin);
  float d=local.z;
  gl_Position=vec4(local.xy*optics,1.000038*d-1.000019,d);
  if(era==4&&d>.2){
    // Integer raster coordinates and an affine UV interpolator. The
    // tiny sub-pixel oscillation comes from the vibrating chase rig.
    vec2 size=.5*resolution;
    vec2 screen=gl_Position.xy*size/max(.2,d);
    screen=floor(screen+vec2(.5)+.32*sin(p.xz*2.1+distanceRun*vec2(.46,.59)));
    gl_Position.xy=screen*d/size;
  }
  world=p;
  normal=n;
  colour=color;
  vec3 toward=origin-p;
  vec3 face=dot(toward,n)<0.?-n:n;
  float lambert=max(0.,dot(face,sun));
  ink=color*(.68+.36*lambert);
  if(id==GLASS||id==WATER||id==LINE||id==ROAD||id==GRASS)ink=color;
  if(id==SNOW)ink=mix(vec3(.72,.86,.99),vec3(1.),lambert);
  if(id==PAINT)ink=color*mix(vec3(.72,.73,.79),vec3(1.06),lambert);
  if(era==4){
    // Lighting is evaluated only at vertices on this board.
    float light=.64+.52*lambert;
    if(id==WATER||id==TAIL||id==LINE)light=1.;
    if(id==PAINT||id==CHROME)light+=.24*pow(max(dot(face,normalize(sun+normalize(toward))),0.),9.);
    colour=color*light;
  }
  bary=vec3(gl_VertexID%3==0,gl_VertexID%3==1,gl_VertexID%3==2);
  vec2 tex=uv;
  if(id==ROAD||id==GRASS||id==VERGE)tex=vec2(p.x*.316,(p.z-distanceRun)*.211);
  if(id==ROCK||id==STONE||id==SNOW)tex=vec2(p.x+p.z*.63,p.y+p.z*.183)*.024;
  if(id==WATER)tex=p.xz*.035;
  st=era==4?vec3(tex*d,d):vec3(tex,1.);
}`

export const sky=preamble+camera+`
in vec2 coord;
out vec4 pixel;
// Point sampling and banding at 320 lines give the painted sky its
// deliberately visible texels. The next generation filters that dome.
float hash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
float value(vec2 p){
  vec2 i=floor(p),a=fract(p);
  a=a*a*(3.-2.*a);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),a.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),a.x),a.y);
}
void main(){
  vec3 dir=normalize(transpose(eye)*vec3((coord*2.-1.)/optics,1.));
  vec3 col=vec3(.157,.55,.98);
  if(era==3&&phase<.73)col=vec3(.018,.027,.048);
  if(era>=4){
    vec2 p=dir.xy*vec2(4.,7.)+.8*dir.zz;
    if(era==4)p=floor(p*26.)/26.;
    float n=.53*value(p*2.1)+.244*value(p*5.)+.16*value(p*10.)+.076*value(p*23.);
    if(era>=5){
      p+=vec2(.83,.49)+vec2(phase*.004,0.);
      n=.475*value(p*2.1)+.26*value(p*4.4)+.133*value(p*10.)+.067*value(p*19.);
      n+=.042*value(p*46.)+.028*value(p*98.)+.02*value(p*178.);
    }
    float y=max(0.,dir.y);
    col=mix(vec3(.87,.936,1.),vec3(.1,.373,.775),1.-exp(-y*6.7));
    float cloud=smoothstep(.519,.669,n-.58*max(0.,y-.135));
    if(era>=5){
      col=mix(vec3(.779,.856,.967),vec3(.097,.315,.657),1.-exp(-y*5.73));
      cloud=smoothstep(.536,.638,n-.37*max(0.,y-.165));
    }
    vec3 light=mix(vec3(.717,.783,.887),vec3(1.12,1.06,.986),smoothstep(.5,.722,n));
    col=mix(col,light,cloud);
    if(era==4)col=floor(col*26.)/26.;
    if(era>=5)col+=vec3(1.,.83,.59)*.3*pow(max(0.,dot(dir,sun)),28.);
  }
  pixel=vec4(col,1.);
}`
export const material=preamble+camera+atlas+materialIDs+`
in vec3 world;
in vec3 normal;
in vec3 colour;
in vec3 bary;
in vec3 st;
flat in vec3 ink;
flat in int id;
uniform highp sampler2DShadow shadowMap;
uniform sampler2D relief;
uniform sampler2D survey;
uniform sampler2D shoots;
uniform sampler2D stoneBed;
uniform sampler2D mountainReflection;
uniform bool planar;
uniform bool mapped;
uniform sampler2D numberPlate;
uniform samplerCube environment;
out vec4 pixel;
float visibility(vec3 n){
  vec3 sc=.5+.5*projectSun(world+n*.009);
  float border=max(abs(sc.x-.5),abs(sc.y-.5));
  if(border>.499)return 1.;
  sc.z-=.00021;
  float d=1./float(textureSize(shadowMap,0).x);
  float f=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)f+=texture(shadowMap,sc+vec3(float(i)*d,float(j)*d,0.));
  return mix(f/9.,1.,smoothstep(.407,.499,border));
}
void main(){
  if(era==3){
    vec3 col=ink;
    if(phase<1.34){
      vec3 m=smoothstep(vec3(0.),fwidth(bary)*1.17,bary);
      float edge=1.-min(m.x,min(m.y,m.z));
      vec3 blueprint=mix(vec3(.011,.027,.045),vec3(.69,.974,1.),edge);
      col=mix(blueprint,col,smoothstep(.52,.92,phase+.33*gl_FragCoord.x/resolution.x));
    }
    pixel=vec4(col,1.);return;
  }
  if(planar&&(id!=RANGE||world.y< -18.416))discard;
  vec2 uv=st.xy/st.z;
  vec3 v=normalize(origin-world),base=colour;
  vec3 n=normalize(normal);
  if(id!=BANK&&id!=RANGE&&dot(v,n)<0.)n=-n;
  float d=length(origin-world);
  vec3 mixTex=texture(relief,uv).rgb;
  float tone=mixTex.r-.5;
  bool pavement=id==ROAD||id==GRASS||id==VERGE||id==LINE;
  bool crag=id==ROCK||id==STONE||id==SNOW;
  bool coated=id==PAINT||id==CHROME||id==GLASS;
  if(id==RANGE){
    // The console samples a softened mip, the HD machine resolves
    // the measured normals of each ridge and the hanging glacier beds.
    vec2 mapUV=vec2(.5+.5*atan(world.x,-world.z),(sqrt(-world.z)-7.)/101.);
    vec3 surveyMap=texture(survey,mapUV,era==6?-.68:1.76).rgb;
    vec2 xz=surveyMap.rb*2.-1.;
    vec3 face=normalize(vec3(xz.x,sqrt(max(.001,1.-dot(xz,xz))),xz.y));
    float detail=mapped?1.-smoothstep(9720.,11664.,-world.z):0.;
    n=normalize(mix(n,face,detail*(era==6?.945:.63)));
    vec2 p=vec2(world.x*.41+world.z*.731+world.y*.2,world.y-world.z*.248);
    vec3 rock=texture(relief,p*.014).rgb;
    float moss=texture(relief,world.xz*.007).g;
    float cliff=1.-smoothstep(.27,.70,n.y);
    float wet=clamp((1.-colour.r)*1.39,0.,1.);
    float meadow=smoothstep(.49,.86,uv.g+.64*(moss-.5)-.49*cliff);
    float ice=mix(uv.r,surveyMap.g,detail);
    float shelf=smoothstep(.263,.833,n.y+.086*wet+.119*(rock.g-.5));
    float high=smoothstep(901.,1810.,world.y);
    float snow=ice*(.6+.38*shelf)+high*(.269+.38*shelf)+uv.r*.322;
    snow*=smoothstep(461.,953.,world.y+137.*wet);
    float cracked=0.;
    vec3 outcrop=mix(vec3(.29,.295,.327),vec3(.257,.289,.17),meadow);
    if(era==6){
      vec2 q=p*vec2(.022,.046)+rock.br*.17;
      vec3 seams=texture(relief,q).gba-.5;
      vec2 slope=texture(relief,p*.103).ba-.5;
      vec3 fold=vec3(seams.yz,(seams.y-seams.z)*.56)+vec3(slope.y,slope.x,0.)*.73;
      n=normalize(n+fold*(1.27+.64*cliff));
      float flake=texture(relief,q*2.46).g-.5;
      cracked=clamp(1.24*seams.x+.66*flake+.89*(rock.r-.5),-.63,.53);
      snow+=.246*cracked+.149*(n.y-.67);
      outcrop*=1.+clamp(.761*cracked+.54*(rock.g-.5),-.51,.73);
    }else{
      snow+=.24*(rock.g-.5);
    }
    snow=smoothstep(.31,.628,snow);
    vec3 iceLight=mix(vec3(.777,.867,.95),vec3(1.092,1.092,1.085),clamp(.276+.54*shelf+.64*cracked,0.,1.));
    float diffuse=max(0.,dot(n,sun));
    vec3 view=outcrop*(vec3(.332,.43,.584)+.876*vec3(1.,.942,.863)*diffuse);
    vec3 snowLight=iceLight*(vec3(.605,.705,.893)+vec3(.56,.479,.374)*diffuse);
    view=mix(view,snowLight,snow)*(1.-.341*wet);
    float haze=1.-exp(-d*(era==5?.000166:.000111)*(1.-.44*high));
    vec3 fog=mix(vec3(.193,.318,.501),vec3(.612,.726,.827),haze);
    pixel=vec4(mix(view,fog,(.074+.89*haze)*(1.-snow*.48)),1.);
    return;
  }
  bool plant=id==SPRAY||id==LEAF||id==TUFT;
  if(plant){
    vec3 leaf=texture(shoots,uv,-.51).rgb;
    if(leaf.g<.267)discard;
    float tip=clamp(1.-fract(uv.y*2.),0.,1.);
    float scatter=.53+.82*tip;
    float bloom=smoothstep(.64,.98,leaf.r);
    float value=id==TUFT?.55+.73*leaf.r:.343+1.17*leaf.r;
    if(id==LEAF&&leaf.b>.34)base=vec3(.312,.246,.14);
    base*=value*scatter;
    base+=vec3(.166,.122,.031)*bloom*tip;
    n=normalize(n*vec3(.54,.32,.54)+vec3(0.,.692,0.));
  }
  if(id==BANK||id==BOULDER){
    bool wall=id==BANK;
    vec2 p=wall?vec2(abs(uv.x),uv.y+distanceRun):vec2(world.x+.337*world.y,world.y-world.z+distanceRun);
    vec3 soil=texture(stoneBed,p*.178).rgb-.5;
    float chalk=texture(stoneBed,p*vec2(.093,.086)).r-.5;
    float weather=texture(relief,p*.036).g-.5;
    if(wall){
      float thickness=.049*max(0.,p.x-7.8)+.57*weather+.22*(.54-colour.r)+.17*chalk;
      float wallRock=smoothstep(.033,.479,thickness);
      float gold=smoothstep(-.197,.301,weather+soil.g*.372+.7*(colour.r-.77));
      vec3 mat=mix(vec3(.287,.284,.159),vec3(.74,.617,.354),gold);
      mat*=clamp(1.+1.162*soil.g+.75*weather,.463,1.49);
      base=mix(mat,vec3(.314,.304,.301),wallRock);
      base*=1.+wallRock*clamp(1.263*chalk+.912*soil.r,-.584,.71);
      base=mix(vec3(.681,.59,.481)*(.98+soil.b),base,smoothstep(4.07,4.82,p.x+soil.r*.58));
    }else base*=.711+.93*chalk+.85*soil.b;
    if(era==6){
      vec3 fine=texture(stoneBed,p*.716).rgb-.5;
      n=normalize(n+vec3(soil.r,fine.b,soil.b)*.94);
      base*=1.+.85*fine.r+.458*fine.g;
    }
  }
  if(pavement){
    if(id!=LINE){
      base*=1.+(id==GRASS?.83:id==VERGE?.96:.55)*tone;
      base*=1.+.25*(texture(relief,uv*.27).g-.5);
      if(id==GRASS)base*=mix(vec3(.495,.57,.404),vec3(1.202,1.273,1.29),mixTex.g);
    }
    if(id==ROAD){
      base*=1.-.083*(1.-smoothstep(.03,.37,abs(abs(world.x)-.657)));
      if(era>=5){
        float tar=texture(stoneBed,uv*vec2(.515,.48)).b-.5;
        float chips=texture(stoneBed,uv*vec2(2.18,2.532)).b-.5;
        base*=.985+.612*tar+.718*chips;
      }
    }
  }
  if(crag){
    float layer=texture(relief,uv*2.462).g;
    float height=id==SNOW?.22:id==STONE?1.21:.92;
    base*=1.+height*((layer-.5)*.61+.96*tone);
    if(id==STONE&&world.y<9.)base=mix(base,vec3(.224,.28,.192),.78*smoothstep(.564,.71,layer));
  }
  if(id==FIR){
    base*=.61+.66*texture(relief,uv*2.).r;
    if(era==6)base*=.72+.58*texture(relief,world.xy*vec2(2.,4.)+uv*.384).r;
  }
  if(id==TAIL)base*=.8+.27*texture(relief,uv*3.).b;
  if(id==HIDE)base*=.825+.3*texture(relief,uv*4.).r;
  if(id==TYRE)base*=.73+.46*texture(relief,vec2(world.y,length(world.xz)-distanceRun)*2.).r;
  if(id==PLATE)base=texture(numberPlate,uv).rgb;
  if(era==6&&(crag||pavement||id==FIR||id==HIDE)){
    vec2 q=uv*(crag?2.82:4.3);
    if(id==LINE)q=vec2(world.x,world.z-distanceRun);
    vec2 slope=texture(relief,q).ba*2.-1.;
    float gain=id==FIR?.61:id==SNOW?.174:crag?.48:id==HIDE?.16:.24;
    if(id==ROAD)gain*=1.-smoothstep(9.,58.,d);
    vec3 g=abs(n.y)>.6?vec3(slope.x,0.,slope.y):vec3(slope.y,slope.x,0.);
    n=normalize(n+g*gain);
  }
  vec3 col=base;
  if(era>=5){
    if(era==6&&crag){
      vec2 ridge=vec2(world.x+world.y*.44,world.y*.66-world.z*.16);
      float chisel=texture(relief,ridge*.036).g-.5;
      float vein=texture(relief,ridge*.07+vec2(chisel*.28)).g-.5;
      n=normalize(n+vec3(chisel,vein,chisel*.21)*.84);
      base*=.957+.418*chisel+.372*vein;
    }
    float light=max(dot(n,sun),0.);
    float shade=era==6?visibility(n):1.;
    vec3 ambient=mix(vec3(.345,.329,.356),vec3(.495,.574,.681),n.y*.5+.5);
    if(crag)ambient*=.91;
    if(era==6)ambient*=.64+.36*shade;
    vec3 lit=ambient+vec3(.63,.553,.471)*light*shade;
    col=lit*base;
    if(coated){
      vec3 ray=reflect(-v,n);
      vec3 env=textureLod(environment,ray,id==PAINT?.8:0.).rgb;
      float f=pow(1.-max(0.,dot(n,v)),4.);
      float gloss=id==CHROME?.87:id==GLASS?.55+.34*f:.079+.49*f;
      float highlight=pow(max(dot(ray,sun),0.),id==CHROME?178.:74.)*shade;
      col=mix(col,env,gloss)+vec3(highlight);
      if(id==GLASS){
        // Window tint, two seat backs and the view through the front
        // screen. The specular image comes from the alpine cube.
        float behind=smoothstep(.84,1.29,world.z);
        float y=world.y-.044-.039*world.z-.011*world.x;
        float x=abs(abs(world.x-.052)-.309);
        float squab=1.-smoothstep(.183,.206,x+.61*max(0.,y-1.01));
        float seat=squab*(1.-smoothstep(1.05,1.088,y));
        float rest=length(max(abs(vec2(x,y-1.145))-vec2(.104,.026),0.));
        seat=max(seat,1.-smoothstep(.037,.045,rest));
        float posts=step(abs(x-.074),.006)*(1.-smoothstep(1.097,1.107,y));
        seat=max(seat,posts);
        vec2 ahead=vec2(world.x-.053,y-1.125);
        float trim=1.-smoothstep(.503,.637,abs(ahead.x)+.733*max(0.,ahead.y));
        float aperture=trim*smoothstep(.982,1.034,y)*(1.-smoothstep(1.209,1.261,y));
        vec3 transmission=textureLod(environment,normalize(vec3(ahead.x*.75-.023,ahead.y*1.19-.044,-1.)),.77).rgb;
        vec3 cabin=mix(vec3(.072,.056,.05),transmission*.51+.088,aperture*(1.-seat));
        float edge=smoothstep(.147,.185,x)*(1.-smoothstep(.186,.197,x));
        cabin+=vec3(.104,.081,.062)*edge*seat;
        cabin+=.104*behind*(1.-smoothstep(.94,1.03,y));
        col=cabin+env*vec3(.273,.29,.327)*(.478+f*.947);
        col+=.049*smoothstep(1.03,1.366,world.y);
      }
      if(id==CHROME&&world.z>1.38&&world.y>.77&&abs(world.x)<.431){
        col=mix(vec3(.137,.166,.224),vec3(.329,.346,.395),.41+.24*cos(world.z*293.));
      }
      if(id==PAINT){
        float sweep=clamp(2.*n.y-.22,0.,1.);
        col*=.981+.087*sweep;
        col+=.048*light;
        col=mix(col,base*.838+env*.114,.24);
      }
    }
    if(id==TAIL){
      col=col*.86+vec3(.193,.032,.031)*(.67+.49*mixTex.b);
      col*=.919+.12*cos(world.y*618.);
    }
    if(id==BLADES){
      float slat=.5+.5*cos((uv.y-1.618)*392.6991);
      float shelf=mix(slat,.38,smoothstep(.005,.013,fwidth(uv.y)));
      float crossbar=1.-smoothstep(.001,.009,abs(fract(uv.x*5.+.5)-.5)*.2);
      col=mix(vec3(.086,.107,.144),vec3(.276,.321,.376),.564*shelf+.247*crossbar);
    }
    if(id==TYRE&&d<13.)col*=.77;
    if(id==PLATE)col=base;
    float fog=1.-exp(-d*(era==5?.00065:.00036));
    col=mix(col,vec3(.683,.798,.916),fog);
  }
  if(pavement){
    // The first textured generation projects a simple ellipse.
    vec2 p=world.xz/vec2(1.286,2.872);
    float ao=1.-smoothstep(.445,1.08,length(p));
    if(era>=5){
      vec2 tyre=abs(world.xz)-vec2(.677,1.134);
      float contact=1.-smoothstep(.12,.422,length(tyre));
      float core=1.-smoothstep(.6,1.08,max(abs(world.x),abs(world.z)*.494));
      ao=max(ao,max(1.35*contact,1.14*core));
    }
    col*=1.-ao*(era==4?.67:era==5?.651:.56);
  }
  if(id==WATER){
    col=base*(.961+.127*texture(relief,uv*vec2(.747,7.)).g);
    if(era==5){
      col=mix(col,vec3(.508,.671,.748),smoothstep(142.,1331.,d));
      col+=.073*(textureLod(relief,uv*vec2(.43,1.26)+phase*.033,2.).g-.5);
    }
    if(era==6){
      vec2 p=uv*vec2(.73,1.96);
      float wind=phase*.036;
      vec2 waves=textureLod(relief,p+vec2(wind,wind*.7),1.3).ba-.5;
      vec2 chop=textureLod(relief,p*3.28-vec2(wind*.85,wind*.26),1.76).ba-.5;
      vec2 ripples=waves+.69*chop;
      vec2 view=gl_FragCoord.xy/resolution;
      float power=smoothstep(0.,.12,abs(v.y));
      vec2 pos=view+ripples*vec2(.061,.237)*(.48+.646*power);
      vec3 m=texture(mountainReflection,pos).rgb;
      vec3 water=mix(vec3(.623,.766,.77),vec3(.308,.609,.637),power);
      col=mix(water,m,.21+.216*pow(1.-abs(v.y),6.));
      vec3 ray=reflect(-v,normalize(vec3(ripples.x*.375,1.,ripples.y*.69)));
      float beacon=max(dot(ray,normalize(vec3(.416,.138,-1.))),0.);
      float glitter=pow(beacon,133.)*.053+pow(beacon,1586.)*.53;
      col+=vec3(.112,.145,.139)+glitter+.338*ripples.x;
    }
  }
  if(era==4){
    // Four-by-four ordered colour quantisation, applied after sampling.
    ivec2 q=ivec2(gl_FragCoord.xy)&3;
    float dither=float(((q.x^q.y)&1)*8+(q.y&1)*4+((q.x^q.y)&2)+(q.y>>1));
    col=floor(col*31.+dither/16.)/31.;
  }
  pixel=vec4(col,1.);
}`
export const print=preamble+`
in vec2 coord;
uniform sampler2D negative;
uniform highp sampler2D filmDepth;
out vec4 pixel;
void main(){
  vec2 stepUV=1./resolution;
  vec3 col=texture(negative,coord).rgb;
  if(era>=5){
    float z=texture(filmDepth,coord).r;
    float focus=min(1.,abs(z-.943)*21.);
    float radius=era==5?.0026*resolution.y:.789+.0013*focus*resolution.y;
    vec3 blur=vec3(0.);
    for(int j=0;j<10;j++){
      float a=float(j)*2.39996323;
      vec2 offset=stepUV*vec2(cos(a),sin(a))*sqrt((float(j)+1.)*.10);
      blur+=texture(negative,coord+offset*radius).rgb;
    }
    blur*=.1;
    if(era==6)col=mix(col,blur,.48+focus*.247);
    col+=max(vec3(0.),blur-.76)*(era==5?.79:.32);
    vec2 b=(coord-.5)*vec2(resolution.x/resolution.y,1.);
    if(era==5){
      vec2 sun=vec2(.465,.45);
      col+=vec3(.94,.586,.261)*.54*exp(-5.*length(b-sun));
      for(int i=0;i<5;i++){
        float k=float(i),t=fract(k*.322);
        vec2 p=b-sun*(1.-k*.55);
        float r=.076+.036*cos(k*3.);
        float disk=smoothstep(r*.43,r,length(p))*(1.-smoothstep(r,r+.007,length(p)));
        col+=disk*.125*vec3(.945-t*.84,.607,t);
      }
    }
    col*=1.-.126*dot(b,b);
  }
  pixel=vec4(col,1.);
}`
