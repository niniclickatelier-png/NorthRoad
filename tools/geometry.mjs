// Read the actual compacted indirect draw counts after each view. Only for
// profiling, since calculating these on CPU at run time would stall a frame.
import {chromium} from 'playwright'
import {watchGPU} from './browser-checks.mjs'
import {LANE} from '../src/route.js'
const {W=1920,DRIVER='1',URL_BASE='http://localhost:4178/'}=process.env
const browser=await chromium.launch({channel:'chrome'})
try{
  const p=await browser.newPage({viewport:{width:+W,height:Math.round(W*9/16)}})
  const errors=[]
  await watchGPU(p)
  await p.routeWebSocket(/./,()=>{})
  p.on('console',m=>{
    if(m.type()==='error')errors.push(m.text())
    else if(m.type()!=='debug')console.log(m.text().slice(0,580))
  })
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(URL_BASE+'?lab')
  await p.waitForFunction(()=>window.ready!=null)
  await p.evaluate(()=>window.ready)
  await p.evaluate(async ({stations,driver,lane})=>{
    const {world}=lab
    const {scene,props,renderer}=world
    const {device}=renderer.backend
    const read=device.createBuffer({size:262144,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
    const begin=scene.onAfterRender
    let captures,offset,direct
    const tally=renderer.info.update
    renderer.info.update=function(obj,n,repeat){
      if(captures&&n>0){
        const label=obj.geometry.userData.lod?'ground':obj.name||obj.material.name||
          Object.keys(obj.geometry.attributes).join('/')
        direct[label]=(direct[label]||0)+n*repeat/3
      }
      tally.call(this,obj,n,repeat)
    }
    scene.onAfterRender=(r,sc,camera)=>{
      begin.call(sc,r,sc,camera)
      if(!captures)return
      const target=r.getRenderTarget()
      const view=target?.isCubeRenderTarget?'probe':target?.isPlanar?target.width===624?'water':'mirror':'lens'
      const enc=device.createCommandEncoder()
      const list=[]
      scene.traverseVisible(o=>{
        if(!o.isMesh||!o.geometry.indirect)return
        const arg=renderer.backend.get(o.geometry.indirect).buffer
        const shape=props.active.find(v=>v.levels.some(l=>l.mesh===o))
        const label=o.name||Object.keys(o.geometry.attributes).join('/')
        enc.copyBufferToBuffer(arg,0,read,offset,16)
        list.push({offset,label,total:shape?.count[0]})
        offset+=16
      })
      device.queue.submit([enc.finish()])
      captures.push({view,list,direct})
      direct={}
    }
    for(const s of stations){
      await lab.stream(s)
      const draw=first=>lab.render({s,speed:18,time:s/18,travel:s,offset:lane,color:0},driver?{cockpit:true}:{back:8,side:2,height:1.8,tilt:.02,fov:35},1/24,first,first)
      await draw(true)
      if(lab.profile.frame%2)await draw(false)
      captures=[];offset=0;direct={}
      await draw(false)
      await read.mapAsync(GPUMapMode.READ)
      const data=new Uint32Array(read.getMappedRange())
      console.log('station',s,'VRAM',Math.round(renderer.info.memory.total/1048576)+' MiB','other triangles',Math.round(renderer.info.render.triangles/1e3)+'k')
      for(const shot of captures){
        let sum=0
        const detail=[]
        for(const {offset,label,total} of shot.list){
          const tris=data[offset/4]/3,instances=data[offset/4+1]
          const n=tris*instances
          sum+=n
          if(n>10000)detail.push(label+' '+instances+'x'+tris+' '+Math.round(n/1000)+'k')
        }
        console.log(shot.view,Math.round(sum/1e3)+'k',detail.join(', '))
        const fixed=Object.entries(shot.direct).sort((a,b)=>b[1]-a[1])
        console.log(shot.view,'direct',Math.round(fixed.reduce((a,b)=>a+b[1],0)/1000)+'k',
          fixed.slice(0,9).map(([k,n])=>k+' '+Math.round(n/1000)+'k').join(', '))
      }
      read.unmap()
      captures=null
    }
  },{lane:LANE,stations:(process.env.POSITIONS||'305,6949,7910,8140,13700,17220').split(',').map(Number),driver:+DRIVER})
  if(errors.length)throw Error(errors[0])
}finally{await browser.close()}
