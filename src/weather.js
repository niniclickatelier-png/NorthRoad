import {clamp,smooth,mix,mod} from './math.js'

const phases=[
  {at:0,kind:'sunny',cloud:0.12,fog:0.02,rain:0,day:1},
  {at:4700,kind:'cloudy',cloud:0.68,fog:0.08,rain:0,day:0.94},
  {at:9200,kind:'rain',cloud:0.94,fog:0.24,rain:0.82,day:0.72},
  {at:14500,kind:'mist',cloud:0.82,fog:0.76,rain:0.08,day:0.68},
  {at:19700,kind:'clearing',cloud:0.42,fog:0.22,rain:0,day:0.76},
  {at:24900,kind:'sunset',cloud:0.36,fog:0.12,rain:0,day:0.48},
  {at:28200,kind:'blue-hour',cloud:0.54,fog:0.18,rain:0,day:0.2},
  {at:31200,kind:'night',cloud:0.48,fog:0.12,rain:0,day:0.035}
]
export function weatherAt(station){
  const s=mod(station,32400)
  let i=0
  while(i<phases.length-1&&s>=phases[i+1].at)i++
  const a=phases[i],b=phases[Math.min(i+1,phases.length-1)]
  const span=Math.max(1,b.at-a.at),t=smooth(0.12,0.88,(s-a.at)/span)
  const blend=key=>mix(a[key],b[key],t)
  return {kind:t<.5?a.kind:b.kind,cloud:clamp(blend('cloud')),fog:clamp(blend('fog')),rain:clamp(blend('rain')),day:clamp(blend('day'))}
}
export const weatherPhases=phases.map(({at,kind})=>({at,kind}))
