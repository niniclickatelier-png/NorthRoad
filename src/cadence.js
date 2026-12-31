import {picture} from './picture.js'

// Film cadence follows elapsed time, not the display's nominal frequency.
// A fixed ten 240 Hz steps per normal presentation avoids the 3:2 cadence
// of a 60 Hz screen showing up as a speed change in the drive itself.
export const FPS=24, DT=1/FPS

export class Cadence {
  constructor(){this.reset()}
  get deadline(){
    return this.last===null?Infinity:this.last+1000*(DT-this.elapsed)
  }
  reset(){
    this.last=null
    this.elapsed=0
    this.consumed=0
    this.start=0
    this.frames=0
    this.fps=0
    this.drops=0
  }
  step(t,drive,controls,paint){
    if(this.last===null){
      this.start=this.last=t
      return
    }
    const seconds=Math.max(0,Math.min(.24,(t-this.last)*.001))
    this.last=t
    this.elapsed+=seconds
    // A delayed wake need not drop a photograph. Debt of at most one
    // exposure is recovered on the next pulse. Larger stalls use real time.
    const due=Math.floor((this.elapsed+.0008)/DT)
    const frames=due===2?1:due
    if(frames){
      const dt=DT*frames
      drive.tick(dt-this.consumed,controls)
      this.elapsed-=dt
      this.drops+=frames-1
      if(paint(dt)===false)this.drops++
      else this.frames++
      if(t-this.start>=998){
        this.fps=this.frames*1000/(t-this.start)
        this.start=t;this.frames=0
      }
      this.consumed=0
    }
    if(this.elapsed>this.consumed&&this.elapsed<DT){
      drive.tick(this.elapsed-this.consumed,controls)
      this.consumed=this.elapsed
    }
  }
}

export function pixels(w,h,dpr,quality,small){
  const {shown,drawn,sampling=1}=picture(quality,small)
  const dpi=Math.min(dpr,Math.sqrt(shown/(w*h)))
  const width=Math.max(4,2*Math.round(w*dpi/2))
  const height=Math.max(4,2*Math.round(h*dpi/2))
  // On a 1x display all three pixel budgets can exceed the size of the
  // window. A relative limit still saves work at Low and Medium while
  // preserving full-resolution history and stationary photographs.
  const scale=Math.min(sampling,Math.sqrt(drawn/(width*height)))
  return {width,height,scale}
}
export class Adaptive{
  constructor(scale){this.reset(scale)}
  reset(scale){
    this.scale=this.cap=scale
    // Pressure is relative to this preset's primary sample budget. A
    // fixed 50% or 70% of the display made all tiers identical on 1x.
    this.minimum=Math.max(.5,scale*2/3)
    this.relief=Math.max(this.minimum,scale*5/6)
    this.slow=0;this.fast=0;this.surge=0;this.count=0;this.total=0;this.ahead=0
  }
  // A sustained stall becomes visible in queue age well before a
  // hardware timestamp resolves. Reduce the next sample in two steps.
  relieve(age,opening=false){
    const q=this.scale
    // The first few dozen frames can be much faster than the sustained
    // rate. If even that burst is backlogged, protect the first cut as
    // soon as GPU timing confirms the pressure.
    const next=age>=158||opening?this.minimum:Math.min(q,this.relief)
    if(q<=next+.001)return
    this.reset(this.cap)
    this.surge=q
    return this.scale=next
  }
  sample(ms){
    this.count++;this.total+=Math.min(66,ms)
    this.slow+=+(ms>38.5)
    this.fast+=+(ms<29)
    // A few consecutive overloaded frames call for an earlier correction.
    if(this.count<18&&!(this.count>=5&&this.slow>=4))return
    const down=this.slow>3||this.total/this.count>34.5
    if(this.fast>=15)this.ahead+=this.total<396&&this.scale<this.surge-.01&&this.scale<.76?2:1
    else this.ahead=0
    const q=this.scale
    if(down){this.scale=Math.max(this.minimum,q-this.cap*.1);this.surge=0}
    else if(this.ahead>=4){this.scale=Math.min(this.cap,q+this.cap*.1);this.ahead=0}
    this.total=this.count=this.slow=this.fast=0
    if(Math.abs(this.scale-q)>.001)return this.scale
  }
}

// Keep at most two additional frames queued behind a running exposure.
// During a stall leave just one. Ordered tickets make the age test robust
// to out-of-order mapAsync completions and quality changes mid-flight.
export class ExposureQueue{
  constructor(){this.entries=[];this.until=0}
  get length(){return this.entries.length}
  age(now,gpu=0){
    if(!this.length)return 0
    const age=now-this.entries[0].time
    // A late browser callback can leave a single ticket outstanding.
    // Act early only when the last GPU interval confirms the pressure.
    // Without hardware timing, wait for a second overdue exposure.
    const slow=age>=36&&gpu>=38||age>=50&&gpu>=35
    if(!slow&&(this.length<2||age<108))return 0
    if(age>=158)this.until=now+185
    return age
  }
  full(now){return this.length>=(now<this.until?2:3)}
  submit(now){
    const ticket={time:now}
    this.entries.push(ticket)
    return ()=>{
      const i=this.entries.indexOf(ticket)
      if(i>=0)this.entries.splice(i,1)
    }
  }
}
