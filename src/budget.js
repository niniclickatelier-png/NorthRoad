// The frame clock and shutter stay fixed. If the device falls behind,
// lighten off-screen views first. A measured GPU duration is usually
// available one frame late, so also watch outstanding submissions.
export class ViewBudget{
  constructor(){
    this.face=0
    this.reserve=0
    this.heat=0
    this.recovery=0
    this.serial=0
    this.work=0
    this.lastWing=-Infinity
    this.detail=0
    this.calm=0
    this.stagger=0
  }
  sample(ms){
    if(!Number.isFinite(ms))return
    // About two seconds of sustained pressure, insensitive to one cut.
    this.heat+=.022*(Math.min(52,ms)-this.heat)
    if(ms>52)this.reserve=Math.max(this.reserve,15)
    if(ms>79)this.recovery=10
  }
  next(scale,pending,cut,refresh,cockpit){
    const frame=this.serial++
    const full=refresh||frame===0
    if(pending>=2)this.recovery=10
    if(pending>0)this.reserve=Math.max(this.reserve,6)
    const surge=this.recovery>0||this.reserve>0
    // Stagger the two costs of recovery. Moving from 50% to 60% width
    // alone adds 44% more samples. Let that settle before doubling the
    // number of reflection updates.
    if(full||scale>=.66)this.stagger=0
    if(scale<.56)this.stagger=40
    const base=scale<.56||this.stagger?3:scale<.78?2:scale<.95?1:0
    if(this.stagger&&scale>=.56)this.stagger--
    const work=full?0:Math.max(base,this.recovery?3:this.reserve?2:this.heat>25.8?1:0)
    this.recovery=Math.max(0,this.recovery-1)
    this.reserve=Math.max(0,this.reserve-1)
    this.work=work
    // Dropping a single helper refresh is invisible. Changing thousands
    // of silhouettes with the same signal is very visible. Only simplify
    // the main view after a real change of sampling density, then give
    // the device time to recover before restoring distant props.
    const target=scale<.61?2:scale<.82?1:0
    if(target>=this.detail||full){
      this.detail=target;this.calm=0
    }else if(++this.calm>=40){
      this.detail=target;this.calm=0
    }
    // Preserve an independent counter for cube faces. A 2 or 3 frame
    // stride through the frame numbers alone would starve entire faces.
    let probe=true,water=true,mirror=true,wing=!(frame%2)
    if(work===0){
      if(cockpit)water=!wing
    }else if(work===1){
      probe=frame%3!==1
      water=!!(frame%2)
      wing=frame%3===1
    }else if(work===2){
      probe=frame%2===0
      water=!probe
      if(surge)mirror=!!(frame%2)
      wing=surge?probe:!!(frame%2)
    }else{
      probe=frame%4===(cockpit?3:2)
      mirror=frame%2===0
      wing=!mirror
      water=frame%4===1
    }
    // Each view has a full visibility pass. Under pressure alternate
    // the two mirrors. Bound the interval through phase changes and
    // always expose both on the first frame after a cut.
    if(cockpit&&frame-this.lastWing>=3)wing=true
    if(full||cut)mirror=water=wing=true
    // A switch into the cabin already updates two mirrors and the lake.
    // Keep the next cube face for the following opportunity.
    if(cut&&cockpit)probe=false
    if(cockpit&&wing)this.lastWing=frame
    const face=!full&&probe?this.face++%6:null
    return {work,detail:this.detail,full,face,water,mirror:cockpit&&mirror,wing:cockpit&&wing}
  }
}
