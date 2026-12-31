// Accelerated route audit. Stop near every tile boundary with the natural
// camera schedule, then repeat on another lap. For real pacing see performance.
import {chromium} from 'playwright'
import fs from 'node:fs'
const {W=1184,N=3,NAME='traverse',LAPS=1,START=0,STEP=1,CAPTURE='1',GC='',SNAP=''}=process.env
const width=+W,height=Math.round(width*9/16)
const browser=await chromium.launch({channel:'chrome'})
const folder='.cache/passes/'+NAME
fs.mkdirSync(folder,{recursive:true})
try{
 const p=await browser.newPage({viewport:{width,height}})
 const errors=[]
 await p.routeWebSocket(/./,()=>{})
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()!=='debug'&&errors.length<8)console.log(m.type(),m.text().slice(0,542))})
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,480))})
 await p.goto('http://localhost:4178/?lab&w='+width+'&h='+height+'&quality=high')
 await p.waitForFunction(()=>window.ready!==undefined)
 await p.evaluate(()=>window.ready)
 await p.evaluate(async()=>{
   const {Director}=await import('/src/director.js')
   const {Drive}=await import('/src/drive.js')
   const {TILE}=await import('/src/route.js')
   const director=new Director(),drive=new Drive()
   window.visit=async({id,n,capture})=>{
     const s=(id+.81)*TILE
     drive.seek(s)
     director.reset()
     const {world}=lab
     const start=performance.now()
     await lab.stream(s)
     const load=performance.now()-start
     const rows=[]
     let photo
     for(let j=0;j<n;j++){
       const v=drive.state
       const {shot,id}=director.frame(v,1/24,16/9)
       const done=lab.render(v,shot,1/24,j===0,j===0)
       if(j===n-1&&capture)photo=document.querySelector('canvas').toDataURL('image/jpeg',.92)
       rows.push({...await done,view:id,w:lab.profile.w,draws:lab.profile.draws})
       drive.tick(1/24)
     }
     const mem=world.renderer.info.memory
     return {photo,row:{id,s,load,frames:rows,tiles:world.corridor.size,active:world.props.active.length,
       js:performance.memory?.usedJSHeapSize,geometries:mem.geometries,textures:mem.textures}}
   }
 })
 const heap=GC?await p.context().newCDPSession(p):null
 if(heap)await heap.send('HeapProfiler.enable')
 const stats=[]
 const end=+START+180*(+LAPS)
 for(let id=+START;id<end;id+=+STEP){
    if(heap&&!((id-START)%15)){
      await heap.send('HeapProfiler.collectGarbage')
      const heapStats=await heap.send('Runtime.getHeapUsage')
      console.log('Reachable',id,...Object.entries(heapStats).map(([k,v])=>[k,Math.round(v/1048576)].join('=')))
    }
    const {photo,row}=await p.evaluate(o=>visit(o),{id,n:+N,capture:+CAPTURE>0})
    if(photo)fs.writeFileSync(folder+'/'+id+'.jpg',Buffer.from(photo.split(',')[1],'base64'))
    if(!((id-START)%15))console.log('Tile',id,row.s,row.tiles,row.geometries,row.textures,(row.js/1048576).toFixed(0)+' MiB JS')
    stats.push(row)
    if(heap&&SNAP&&+SNAP===id){
      const dst=fs.createWriteStream(folder+'/example.heapsnapshot')
      heap.on('HeapProfiler.addHeapSnapshotChunk',r=>dst.write(r.chunk))
      await heap.send('HeapProfiler.takeHeapSnapshot',{reportProgress:false})
      dst.end()
    }
    if(row.tiles>18||errors.length)throw new Error(JSON.stringify({id,count:row.tiles,errors:errors.length}))
    if(!(id%15))fs.writeFileSync(folder+'/times.json',JSON.stringify(stats))
 }
 fs.writeFileSync(folder+'/times.json',JSON.stringify(stats))
}finally{await browser.close()}
