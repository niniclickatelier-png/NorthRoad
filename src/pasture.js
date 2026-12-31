import {maritime} from './coastal-flora.js'
import {noise,smooth} from './route.js'

// The same drainage channels guide the ground colour, grass height,
// distribution of scrub and the shingle left by the receding glacier.
// Values are continuous at the ends of each streamed tile.
export function pasture(r,off){
  const nz=smooth(10940,9490,r.d)+smooth(31560,32397,r.d)
  if(r.coast>0&&r.d<=31560){
    const a=Math.abs(off)
    const cover=maritime(r.x+off,r.s)
    const salt=off<0?smooth(6.,23.+.66*r.shore,a):0
    const humid=smooth(.187,.621,cover+.132*smooth(8,74,a)-.23*salt)
    const shelf=smooth(.336,.718,.439*salt+.71*(1-humid)+.19*cover)
    return [shelf,humid,cover,r.coast*smooth(4.073,10.,a)]
  }
  if(nz<=0)return [0,0,0,0]
  const s=r.s,x=r.x+off,a=Math.abs(off)
  const contour=.0092*x+.0143*s
  const fold=noise(.025*x-.0041*s,.0126*s+.0093*x)
  const tuft=noise(.196*x,.237*s)
  const bank=noise(.0137*x+.0072*s,.0086*s)
  const water=noise(.043*x-.019*s,contour*5.62+.369*fold)
  const outer=smooth(4.1,7.25,a)
  const terrace=off<0?r.pasture*smooth(11,53,a):0
  const channel=.53*water+.21*tuft+.26*fold
  const gravel=outer*smooth(.483,.827,channel+.023*terrace-.061*bank)
  const moisture=.51*bank+.346*fold+.144*noise(.087*x-.029*s,.085*s)
  const shrub=outer*smooth(.384,.779,moisture+.293*terrace+.119*r.lake)*(1.-.81*gravel)
  return [gravel,shrub,moisture,nz]
}
