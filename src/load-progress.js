import {clamp,mix} from './math.js'

// Only the requested view gates the drive. A Driver start has two
// additional reflection passes. Optional work never moves the meter.
const outside={chunks:0,probe:.06,shaders:.36,frame:.94}
const inside={chunks:0,probe:.04,rear:.14,wing:.43,shaders:.64,frame:.94}
const compatibility={chunks:0,shaders:.48,frame:.94}
export function viewProgress(cockpit,phase,loaded=0,total=0,webgl=false){
  const steps=webgl?compatibility:cockpit?inside:outside
  const next=Object.values(steps).find(value=>value>steps[phase])??1
  const fraction=mix(steps[phase],next,total?clamp(loaded/total):0)
  return mix(68,98,fraction)
}

export function downloadProgress({loaded,total,decoded,count}){
  return 2+45*clamp(loaded/total)+3*clamp(decoded/count)
}

// Estimate seconds from bytes in flight, then from the pace of the actual
// preflight. Cache hits count towards completion but never network speed.
export class Estimate {
  constructor(previous){
    this.setPrior(previous)
    this.progress=0
  }
  setPrior(previous){
    // Fresh profiles now prepare one camera. A measured visit at this
    // quality takes precedence over the initial allowance.
    this.prior=Number.isFinite(previous)&&previous>0&&previous<300?previous:3.5
  }
  download({loaded,total,cached},now,parallel=0){
    this.bytesLeft=total-loaded
    const bytes=loaded-cached+parallel
    if(!bytes||bytes===this.lastBytes)return
    this.lastBytes=bytes
    // Waiting for the first packet (or for a connection to recover)
    // doesn't tell us how fast the rest of the data can travel.
    if(this.sampleAt===undefined||now-this.lastByteAt>7){
      this.sampleAt=this.sliceAt=now
      this.sampleBytes=this.sliceBytes=bytes
      this.rates=[]
      this.rate=this.seconds=this.window=undefined
    }
    this.lastByteAt=now
    // Decoding a block can advance the progress of a large model by
    // hundreds of KB in one callback. Measure shorter intervals too so
    // that burst doesn't set the ETA for all the remaining textures.
    const span=now-this.sliceAt
    if(span>=.15){
      if(span>.5)this.rates.length=0
      else if(bytes>this.sliceBytes){
        this.rates.push((bytes-this.sliceBytes)/span)
        if(this.rates.length>12)this.rates.shift()
      }
      this.sliceAt=now
      this.sliceBytes=bytes
    }
    const elapsed=now-this.sampleAt
    if(elapsed>=1&&bytes>this.sampleBytes){
      const prior=this.window
      let rate=(bytes-this.sampleBytes)/elapsed
      if(this.rates.length>=4){
        const sorted=this.rates.slice().sort((a,b)=>a-b)
        const typical=sorted[Math.floor((sorted.length-1)/2)]
        if(rate>typical*1.25&&sorted[sorted.length-1]>typical*1.6)rate=typical
      }
      const received=rate*elapsed
      // A link change can flush several queued responses at once. If
      // two subsequent windows agree on a very different speed, measure
      // across that pair instead of waiting for the burst to decay.
      const shifted=rate<this.rate*.5||rate>this.rate*2
      if(shifted&&prior&&Math.abs(rate-prior.rate)<rate*.35)
        this.rate=(received+prior.received)/(elapsed+prior.elapsed)
      else this.rate=this.rate?mix(this.rate,rate,1-Math.exp(-elapsed/2)):rate
      this.window={rate,received,elapsed}
      this.sampleAt=now
      this.sampleBytes=bytes
    }
  }
  compile(loaded,total,now){
    if(!total)return
    this.shaders??={start:now,first:loaded}
    const s=this.shaders
    const done=loaded-s.first
    if(done>0&&now>s.start){
      s.remaining=(now-s.start)*(total-loaded)/done
      s.weight=clamp(done/Math.max(4,total*.25))
    }
  }
  measure(progress,now){
    this.began??=now
    if(progress>this.progress){
      this.progress=progress
      this.lastChange=now
    }
    if(progress>=50&&this.warmAt===undefined){
      this.warmAt=now
      this.seconds=undefined
    }
  }
  remaining(now){
    if(this.progress>=100)return 0
    const stale=now-(this.lastChange??this.began??now)
    if(stale>7)return null
    let target
    if(this.warmAt===undefined){
      if(!this.rate&&this.bytesLeft!==0)return null
      target=this.prior+(this.bytesLeft?this.bytesLeft/this.rate:0)
    }else{
      const fraction=clamp((this.progress-50)/50)
      const elapsed=now-this.warmAt
      // Don't extrapolate the first texture upload across every shader.
      const pace=elapsed/Math.max(.1,fraction)
      const duration=mix(this.prior,pace,clamp((fraction-.1)*2.5))
      target=duration*(1-fraction)
      // Once a representative batch has finished compiling, use the
      // measured cost of the outstanding objects plus the final draw.
      if(this.shaders?.weight&&this.progress<98)
        target=mix(target,this.shaders.remaining+duration*.09,this.shaders.weight)
      target=Math.max(.2,target)
    }
    // Smooth a predicted finish time, not a countdown detached from work.
    const dt=now-(this.updated??now)
    this.updated=now
    // Throughput already averages a full sampling window. When most of
    // the wait disappears, retire the old estimate before the film has
    // to rush through the last few cards. Keep small variations damped.
    const recovered=target<this.seconds*.6
    const response=this.warmAt!==undefined ? .5 : recovered ? .65 : 1.65
    this.seconds=this.seconds===undefined?target:
      mix(Math.max(.2,this.seconds-dt),target,1-Math.exp(-dt/response))
    return this.seconds
  }
  label(now,seconds=this.remaining(now)){
    if(this.progress>=100)return 'Ready'
    if(seconds===null){
      if(now-(this.lastChange??this.began)>7)return Math.floor(now-this.began)+'s elapsed'
      return 'Estimating…'
    }
    if(this.progress>=98||this.progress>=91&&seconds<4)return 'Almost ready'
    if(seconds>=120)return '~'+Math.round(seconds/60)+' min left'
    const step=seconds>=45?10:seconds>=15?5:1
    return '~'+Math.max(3,Math.round(seconds/step)*step)+'s left'
  }
}
