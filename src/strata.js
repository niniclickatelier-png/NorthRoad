// Both the cross sections in the worker and the lighting shader sample
// the same inclined beds. The main survey covers 34.62 by 17.31 metres.
// Its along-road period divides the floating texture datum exactly.
import {samples} from './bed-samples.js'
export const period=260/9000
export const bend=Math.PI*2*97/9000
const {floor,sin}=Math
export function layers(s,y){
  const u=period*96*s-.5
  const v=period*96*(y+1.54*sin(s*bend)+1.047*sin(s*(bend*3)+.183*y))-.5
  const i=floor(u),j=floor(v)
  const a=i-floor(i/96)*96,b=(a+1)%96
  const top=(j-floor(j/48)*48)*96,bottom=(top+96)%4608
  const x=u-i,t=v-j
  return ((1-t)*((1-x)*samples[top+a]+x*samples[top+b])+t*((1-x)*samples[bottom+a]+x*samples[bottom+b])-128)/64
}
