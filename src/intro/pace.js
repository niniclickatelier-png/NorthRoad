import {eras,chapter,modern,length,limit,preroll} from './timeline.js'
import {Estimate} from '../load-progress.js'

// Leave the disk, the initial point and the synchronised lens/key cues
// on a 1x clock. At the fastest cut each early card still gets about
// three seconds at full contrast. All times here exclude hidden tabs.
const lead=eras[0].ink,quick=1.35
const firstCut=lead+(modern-preroll-lead)/quick+preroll
const tail=length-modern
const artworkBytes=typeof __LONGWAY_TITLE_BYTES__==='number'?__LONGWAY_TITLE_BYTES__:0

export class IntroPace {
  constructor(grace=0){
    this.grace=grace
    this.elapsed=0
    this.rate=1
    this.remaining=null
    this.lakeBytes=0
    this.artworkLeft=artworkBytes
    this.setup=2.5
  }
  // The loader predicts when the player can skip. A full viewing also
  // needs the lake survey and a warm camera, neither of which gates Skip.
  estimate(seconds,bandwidth,lakeBytes=0){
    this.drive=seconds==null?null:this.elapsed+seconds
    this.bandwidth=bandwidth
    this.lakeBytes=lakeBytes
  }
  ready(){
    this.playable=true
    this.drive=this.elapsed
  }
  artwork(loaded){
    this.artworkLeft=Math.max(0,artworkBytes-loaded)
  }
  survey(data){
    const e=this.surveyRate??=new Estimate()
    e.download(data,this.elapsed)
    this.lakeBytes=data.total-data.loaded
    this.changed=this.elapsed
  }
  camera(fraction){
    this.lakeBytes=0
    this.cameraAt??=this.elapsed
    const spent=this.elapsed-this.cameraAt
    const duration=fraction>.15?spent/fraction:this.setup
    this.setup=Math.max(.15,duration*(1-fraction))
    this.changed=this.elapsed
  }
  preparing(){
    // A new pass can begin long after the last survey byte. Never count
    // time spent deliberately waiting for its cue as a network stall.
    this.changed=this.elapsed
  }
  step(t,dt,prepared){
    this.elapsed+=dt
    const now=this.elapsed
    if(t>=modern){
      this.remaining=length-t
      return this.rate=1
    }
    const stalled=this.playable?!prepared&&this.changed!=null&&now-this.changed>7&&t>eras[3].at:
      this.drive==null&&now>7
    // A quick arrival earns a shorter cut. As the estimate moves past
    // the normal edit, distribute the extra time over the *remaining*
    // eras. Never map a revised estimate straight to a picture index.
    const drive=this.drive??modern
    const normal=firstCut+(modern-firstCut)*limit(drive/(modern-6))
    const rate=this.surveyRate?.rate??this.bandwidth
    const transfer=rate?(this.lakeBytes+(this.playable?0:this.artworkLeft))/rate:0
    const available=Math.max(now,drive+this.grace)+transfer+this.setup
    const desired=prepared||this.drive==null?normal:Math.max(normal,available)
    const left=modern-t
    // When even the first packet is late, the normal cut is a useful
    // starting speed but a poor ETA. Start with the first measurement
    // and only filter subsequent changes to that absolute finish time.
    const earlier=desired+3<this.due
    const response=prepared||earlier ? .45 : 1.2
    if(now<=lead||this.remaining==null)this.due=desired
    else if(!stalled)this.due+=(desired-this.due)*(1-Math.exp(-dt/response))
    const leadLeft=Math.max(0,lead-t)
    const editable=Math.max(0,left-leadLeft-preroll)
    // The sprite and 3D cards have enough reading time to catch up
    // after a slow start. Keep the normal fast edit less hurried.
    const fastest=t<eras[1].at?quick:1.58
    const seconds=Math.max(this.due-now,leadLeft+editable/fastest+preroll)
    this.remaining=stalled||this.drive==null?null:tail+(left<=preroll&&prepared?left:seconds)
    if(t<lead||left<=preroll+.0001)return this.rate=1
    // Even a missing first packet should get the car onto the raster
    // road. Finish a wireframe sweep or fade before holding a style.
    const hold=stalled&&t>=eras[1].at+1&&t-eras[chapter(t)].at>.7
    const aim=hold?0:limit(editable/Math.max(.01,seconds-preroll),0,fastest)
    // Ease changes in projection speed while the road continues at its
    // physical speed. A long transfer never rebuilds a time debt.
    this.rate+=(aim-this.rate)*(1-Math.exp(-dt/.38))
    return this.rate
  }
}
