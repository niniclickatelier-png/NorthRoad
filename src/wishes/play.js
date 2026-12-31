import {band,clamp,smooth} from '../math.js'

// Animation and audio read the same fixed-step clock. Taking a photo,
// jumping chapters or rendering another mirror never advances the puppy.
export function play({wishTime:time=0,speed=0}){
  const trip=Math.floor(time/22)
  const t=time-22*trip
  const end=trip%2?13.1:10.9
  const lean=band(3.2,5.52,end,end+2.34,t)*smooth(.35,5.8,speed)
  const wind=smooth(.64,.96,lean)*clamp(speed/26)
  // Only some trips earn a woof. Vary the timing and the take, with
  // an especially quiet outing after the third.
  const age=t-[6.24,8.46,7.13][Math.floor(trip/2)%3]
  const outing=trip%2===0&&trip%8!==6
  const cue=outing&&age>=0&&age<.26
  const glance=outing?band(.23,1.63,2.66,4.06,age)*lean:0
  return {time,t,trip,lean,wind,cue,call:cue&&lean>.97,glance,age,take:Math.floor(trip/2)%3}
}
