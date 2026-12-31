export const mod=(n,d)=>n-d*Math.floor(n/d)
export const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v))
export const mix=(a,b,k)=>a+(b-a)*k
export const smooth=(a,b,x)=>{let v=clamp((x-a)/(b-a));return v*v*(3-2*v)}
export const band=(a,b,c,d,x)=>smooth(a,b,x)*smooth(d,c,x)
export const relax=(x,to,k,dt)=>mix(x,to,1-Math.exp(-k*dt))
const {floor}=Math
export function hash(n){
  n=Math.imul(n^n>>>16,0x7feb352d)
  n=Math.imul(n^n>>>15,0x846ca68b)
  return ((n^n>>>16)>>>0)/4294967296
}
export function noise(x,z){
  let i=floor(x),j=floor(z),a=x-i,b=z-j
  a=a*a*(3-2*a);b=b*b*(3-2*b)
  let k=i+j*2783
  return mix(mix(hash(k),hash(k+1),a),mix(hash(k+2783),hash(k+2784),a),b)
}
export function rng(seed){return ()=>hash(++seed)}
