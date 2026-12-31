// The field is shared by the visible deck, the sun shadow receiver and the
// indirect light probes. One chart is 32.4 km. Filtered levels 4 and 6 of
// the density texture integrate the soft edges cast across the valley.
import {wgslFn} from 'three/tsl'

// Origin of the weather chart in km and advection in metres/second.
// The volume marcher and both shadow evaluations follow the same track.
export const weatherX=.8703*32.4+1.047,weatherZ=.6376*32.4+9.25
export const windX=-2.7,windZ=1.18
export const cloudProfile=`
fn shadowInAir(p:vec3f,sun:vec3f,advection:vec2f,clouds:texture_2d<f32>,sm:sampler)->f32{
  let height=max(0.,2830.-p.y);
  let spot=(p.xz+sun.xz*(height/max(.107,sun.y)))/32400.+advection;
  let density=textureSampleLevel(clouds,sm,spot,5.71).rgb;
  let detail=textureSampleLevel(clouds,sm,spot*3.+vec2f(.23,.32),4.57).g;
  let water=dot(density,vec3f(.807,.344,.139))+.116*(detail-.5);
  let altitude=smoothstep(.024,.392,sun.y)*smoothstep(.0,780.,height);
  return 1.-.823*smoothstep(.731,.981,water)*altitude;
}`
export const shadeClouds=wgslFn(cloudProfile)
