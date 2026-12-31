import {webgl} from './render-path.js'

// A rotated phone can have a wider viewport than a laptop window. Pick
// one memory budget for the entire drive, including landscape and iPadOS
// with a trackpad. Never swap the terrain set on a live quality change.
export function appleSystem(agent,points,platform){
  if(/iPhone|iPod/i.test(agent))return 'iOS'
  if(/iPad/i.test(agent))return 'iPadOS'
  if(points>0&&(/Macintosh/i.test(agent)||platform==='MacIntel'&&!/Android|Windows|Linux/i.test(agent)))return 'iPadOS'
}
export function touchDevice(coarse,agent,points,platform){
  return coarse||/Android/i.test(agent)||!!appleSystem(agent,points,platform)
}
export const mobile=typeof window!=='undefined'&&touchDevice(
  matchMedia('(pointer: coarse)').matches,navigator.userAgent,navigator.maxTouchPoints,navigator.platform)

// Keep a reduced memory budget for this device's whole lifetime, even
// after the loader clears the retry marker. Input still follows mobile.
export const compactGraphics=webgl||mobile||new URLSearchParams(globalThis.location?.search).has('gpuRetry')

// Limit both the display history and the primary colour, motion and depth
// buffers. Still photographs use every display pixel even at reduced scale.
const compact={
  low:   {shown:360000, drawn:184000, sampling:.72,cube:128,sun:768,sky:768},
  medium:{shown:900000, drawn:620000, sampling:.91,cube:192,sun:1536,sky:1536},
  high:  {shown:1440000,drawn:1060000,cube:256,sun:2048,sky:2304}
}
const desktop={
  low:   {shown:2100000,drawn:1250000,sampling:.74,cube:256,sun:2048,sky:2048},
  medium:{shown:3700000,drawn:2100000,sampling:.88,cube:384,sun:3072,sky:4096},
  high:  {shown:5200000,drawn:3700000,cube:512,sun:4096,sky:5120},
  film:  {cube:512,sun:4096,sky:6144}
}
export function picture(quality,small=compactGraphics){
  return (small&&quality!=='film'?compact:desktop)[quality]
}
