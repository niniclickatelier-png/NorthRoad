import {wgslFn,vec2,texture} from 'three/tsl'
import {period,bend} from './strata.js'

// Distance to the boundary between the nearest two fracture centres in a
// dipping stratum. Weathering opens only parts of each joint. The texture
// channels displace the edge and break it up into flaked and intact rock.
export const fissures=wgslFn(`
fn weathering(p:vec3f,vein:vec3f,rough:vec3f,fold:vec3f,range:f32)->vec3f{
  // An integral cell count across a texture rebase keeps the fracture
  // phase and the seed for each neighbour identical on either side.
  let axis=vec2f(p.z+.591*p.x-.462*p.y,p.y+(778./3519.)*p.z+.167*p.x);
  let skew=axis*vec2f(.212,.391)+(vein.rb-.48)*.181+(rough.gb-.451)*.052+(fold.bg-.5)*.292;
  let id=floor(skew);
  let unit=fract(skew);
  var near=vec2f(12.);
  var value=0.;
  for(var i=-1;i<=1;i++){for(var j=-1;j<=1;j++){
    let neighbor=vec2f(f32(i),f32(j));
    let period=vec2f(1908.,778.);
    let cell=id+neighbor;
    let key=fract((cell-floor(cell/period)*period)*vec2f(.1031,.10309));
    let m=key+dot(key,key.yx+33.33);
    let seed=fract(vec2f((m.x+m.y)*m.y,(m.x+m.y)*m.x));
    let delta=neighbor+.114+seed*.772-unit;
    let d=dot(delta,delta);
    if(d<near.x){value=seed.x;near.y=near.x;near.x=d;}
    else{near.y=min(near.y,d);}
  }}
  let r=sqrt(near.y)-sqrt(near.x);
  let scatter=smoothstep(.34,.71,vein.r*.59+fold.b*.46+.235*rough.b);
  let edge=(1.-smoothstep(.004,.028,r))*scatter;
  let lip=(1.-smoothstep(.01,.111,r))*scatter;
  let step=1.-.61*edge-.23*lip+.256*(value-.5);
  let mineral=vec3f(1.,.95,.897)+vec3f(-.026,.091,.157)*value;
  return mix(vec3f(1.),step*mineral,range);
}`)

// World projected microrelief on an outcrop uses the same metres as
// the wall. This is a gradient, so the tangent plane to a tilted facet
// can change without the flow of the beds turning at the edge.
export function stratumSamples(a,p){
  const z=p.z.negate()
  const v=p.y.add(z.mul(bend).sin().mul(1.54)).add(z.mul(3*bend).add(p.y.mul(.183)).sin().mul(1.047))
  const primary=vec2(z,v.mul(2)).mul(period)
  const cross=z.add(p.x.mul(.583)).add(p.y.mul(.155))
  // A rational shear keeps the cross joints in phase on a rebase too.
  const flake=vec2(cross.mul(1541/9000),p.y.sub(p.x.mul(.667)).mul(1541/9000).sub(z.mul(359/9000)))
  return [texture(a.beds,primary).bias(-.383).rgb,texture(a.splits,flake).bias(-.446).rgb]
}

// The large plane guides the silhouette, while the smaller and oblique
// sets of cracks remain visible at the bottom of a vertical cut. Suppress
// the flat projection on the tops, where soil and lichen accumulate.
export const rockFace=wgslFn(`
fn outcrop(beds:vec3f,splits:vec3f,n:vec3f,pattern:vec3f)->vec4f{
  let dip=1.-smoothstep(.37,.96,abs(n.y));
  let across=abs(n.x);
  let broad=(.21+.79*across)*dip*(.48+.52*smoothstep(.1,.767,pattern.g));
  let mineral=clamp(1.+2.831*(beds.r-.489)*broad+2.156*(splits.r-.496)*(.58+.4*dip),.236,1.837);
  let flake=(splits.gb-.5)*1.963;
  let plate=(beds.gb-.5)*1.816*broad;
  let v=vec3f(.583*flake.x-.667*flake.y,flake.y+.155*flake.x,-flake.x+.233*flake.y);
  let normal=vec3f(0.,plate.y,-plate.x)+v*(.36+.51*dip);
  return vec4f(normal-n*dot(normal,n),mineral);
}`)
