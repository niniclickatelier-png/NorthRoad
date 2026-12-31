// Water crosses the ledge once before the final free fall. The same
// impact points feed the water mesh, froth and ballistic spray.
import {noise,rng,smooth,TILE,cataracts,LENGTH} from './route.js'

const stage=[
  {lip:20.89,end:13.12,top:.965,bottom:.249},
  {lip:12.32,end:6.57,top:.312,bottom:0}
]

// Three sites, from sheets over granite to a narrower snowmelt chute.
// Stations across the lip and foot are expressed in widths of the channel.
export function streams(site,tier){
  const random=rng(site.s*421+tier*1903)
  const lines=[]
  const shelf=stage[tier],turn=.75*site.bend
  const source=tier?turn:0,mouth=tier?0:turn
  const drop=(shelf.top-shelf.bottom)*site.height+(tier?.31:0)
  const mir=site.bend>0?-1:1
  const shape=site.s===13054?1:site.s===18408?2:0
  const parts=[
    [[-.28,-.403,.082,.42],[-.171,-.113,.19,.84],[-.03,-.041,.145,1.],
      [.083,.098,.152,.87],[.185,.277,.084,.78],[.244,.391,.067,.39]],
    [[-.241,-.391,.048,.54],[-.087,-.158,.12,.93],[-.034,-.094,.171,1.],
      [.024,-.018,.087,.71],[.178,.261,.126,.59],[.286,.401,.057,.48]],
    [[-.232,-.337,.115,.74],[-.153,-.235,.148,.88],[-.051,.092,.083,.42],
      [.118,.231,.185,1.],[.15,.123,.136,.95],[.306,.425,.063,.47]]
  ][shape]
  for(const [x,y,span,mass] of parts){
    const shift=tier?0:.039*(random()-.5)
    const from=source+mir*(x*(tier?1.18:.62)+shift)*site.width
    const to=mouth+mir*(y*(tier?1.06:.861)+shift)*site.width
    // A notch in the lake-side lip releases two slower tongues next
    // to the rock. Their cross-stream momentum differs from the fast
    // central jet. Keep all landings in the eroded part of the pool.
    const offset=tier&&shape===0?[1.263,.823,-.274,-.114,-.334,-.462][lines.length]:0
    const reach=shelf.end+(tier?1.323:1.649)*(random()-.5)+offset
    lines.push({from,to,reach,tier,lip:shelf.lip+random()*.45-.19+offset*.34,
      height:site.height*shelf.top,drop,span:span*site.width*(tier?1.12:.91),mass,
      fan:.89+random()*1.03,phase:21*random(),duration:Math.sqrt(2*drop/9.81)})
  }
  return lines
}

export function fallPoint(flow,t,u){
  const {phase,span,from,to}=flow
  const spread=.851+.418*t+flow.fan*1.57*t*t
  const slip=(noise(phase,4.6*t)-.5)*t*.537
  const splay=.218*Math.sin(phase+7*t)*u
  const z=from+(to-from)*t+span*(u*spread+splay)+slip
  const lobe=(.216+.543*t)*span*(3.1*u*u-.367)
  const kink=noise(phase+4.823*u,7.86*t)-.5
  // A stream hitting a ledge at speed splits at the lip. Independent
  // exit angles distribute the free fall in depth as well as in width.
  const finger=.211*Math.sin(phase+u*7.14)+.14*Math.cos(2.1*phase+u*13.6)
  const ledge=flow.tier?2.07*smooth(.193,0,t):0
  const x=flow.lip+(flow.reach-flow.lip)*t+lobe+.604*u+(.082+.53*t)*kink+t*finger+ledge
  return {z,x,y:flow.height-flow.drop*t*t}
}

// Both emitter passes and the churning core of the pool sample the same
// bent path. The lower outlet is just above the level of still water.
export function impact(flow,site){
  const height=flow.tier?-.04:.324*site.height
  return fallPoint(flow,Math.sqrt((flow.height-height)/flow.drop),0)
}

export function waterLevel(delta,reach){
  // Shallow current along the drainage slot. Sink the margins below
  // the actual terrain before the channel becomes gravel again.
  return -.16-.883*smooth(7.4,14,Math.abs(delta))-.36*smooth(.89,1.649,Math.abs(reach-6.41))
}

// The road beside the pool is wettest at the left fog line. Drops get
// carried down the lane by passing air. Do not wet an entire rock cut.
export function wetRoad(r,off){
  if(!r.cataract)return 0
  const delta=r.d-r.cataract.s
  const extent=smooth(47,6,Math.abs(delta-4))
  const jet=smooth(19,2,Math.abs(delta-2.4))
  const shelter=smooth(3.16,-3.51,off+.53*Math.sin(delta*.42))
  return Math.min(1,(.641*extent+.694*jet)*(.097+.911*shelter))
}

export function plungeRocks({id,base},seat,place){
  const start=id*TILE
  for(const c of cataracts){
    const station=c.s+Math.round((start+.5*TILE-c.s)/LENGTH)*LENGTH
    if(station<start-33||station>start+TILE+33)continue
    const random=rng(c.s*1961)
    const mass=(s,d,w,h,b,angle)=>{
      const key='stone'+(4+Math.floor(random()*4))
      const tilt=.55*(random()-.5),shade=.56+.26*random()
      if(s<start||s>=start+TILE)return
      const {x,y}=seat(s,-d)
      place(key,x,y-.43*h,base-s,w,h,b,angle,tilt,shade)
    }
    for(let i=0;i<84;i++){
      const q=random()-.5
      const s=station+q*25
      const scale=.251+1.031*random()**2
      const edge=i%2===0
      const d=edge?4.95+random()*.62:7.49+random()*.651
      const w=edge?Math.min(.83,scale):scale*1.34
      mass(s,d,w,scale*(edge?.82:1.08),scale*(edge?.84:1.41),random()*2.71)
    }
    // Gravel tongues projecting from the weathered shoulder into the pool.
    for(let i=0;i<12;i++){
      const at=station+(random()-.5)*23,reach=4.8+random()*.917
      for(let j=0;j<19;j++){
        const h=.059+.316*random()**2
        mass(at+random()+random()-1,reach+.694*(random()-.5),1.323*h,h,1.67*h,random()*3.11)
      }
    }
    for(const side of [-1,1]){
      const breakAt=c.width*(.425+.087*random())
      for(let i=0;i<8;i++){
        const h=1.32+3.78*random()
        const d=7.8+.294*random()
        const s=station+side*(breakAt+.321*h+5.736*random())
        mass(s,d,h*.774,h,h*(.57+.36*random()),.68*random()-.34)
      }
      for(let i=0;i<18;i++){
        const h=.391+.9*random()
        const d=5.317+2.21*random()
        const s=station+side*(5.82+8.2*random())
        mass(s,d,h*.882,h*.952,h*(.61+.44*random()),random()-.5)
      }
    }
  }
}
