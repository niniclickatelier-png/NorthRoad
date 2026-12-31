import {deferred} from './platform.js'
import {lakes} from './basin.js'
import {LENGTH,TILE,tunnels} from './route.js'
import {waterReach} from './route-assets.js'

export const portalReach=1670

// Plan from the same list for prefetch and for actual installation.
// The coast crosses station zero. Choose by basin centre, not car lap.
export function neighborhood(s,arrival=false){
  const jobs=[]
  for(const [water,[from,to]] of lakes.entries()){
    const middle=(from+to)*.5
    const lap=Math.round((s-middle)/LENGTH)
    // The portrait lens can see water up to 1840 m away. Allow a
    // complete tile before regular streaming takes over, including
    // the previous lap's coastline behind a stationary start.
    const reach=arrival?waterReach+TILE:3850
    if(Math.abs(s-middle-lap*LENGTH)-(to-from)*.5>reach)continue
    jobs.push({water,lap,key:'water'+water+'/'+lap})
  }
  const id=Math.floor(s/TILE)
  for(let i=id-4;i<=id+11;i++)jobs.push(i)
  for(const [bore,[from,to]] of tunnels.entries()){
    const delta=s-(from+to)/2
    const distance=Math.abs(delta-Math.round(delta/LENGTH)*LENGTH)
    if(distance<portalReach+(arrival?TILE:940))jobs.push({bore,key:'bore'+bore})
  }
  return jobs
}

// Keep one pending request per tile or basin. Worker start and decode
// failures can precede the first request. Remember them for new callers
// too so the loading screen never waits on an abandoned promise.
export function requests(worker,install){
  const pending=new Map()
  let failure
  function stop(message){
    if(failure)return
    failure=new Error(message||'The terrain worker failed.')
    worker.terminate()
    for(const job of pending.values())job.reject(failure)
    pending.clear()
  }
  worker.onerror=e=>stop(e.message)
  worker.onmessageerror=()=>stop('Could not read the terrain data.')
  function finish(key,job,data){
    function complete(){
      pending.delete(key)
      job.resolve()
    }
    function fail(err){
      pending.delete(key)
      job.reject(err)
    }
    try{
      const result=install(data)
      if(result?.then)result.then(complete,fail)
      else complete()
    }catch(err){fail(err)}
  }
  worker.onmessage=({data})=>{
    const key=data.key??data.id,job=pending.get(key)
    if(!job)return
    if(job.wanted)finish(key,job,data)
    else job.result=data
  }
  function enqueue(data,wanted){
    if(failure)return Promise.reject(failure)
    const key=data.key??data
    let job=pending.get(key)
    if(!job){
      job=deferred()
      job.wanted=wanted
      pending.set(key,job)
      try{worker.postMessage(data)}
      catch(err){stop(err.message)}
    }else if(wanted&&!job.wanted){
      job.wanted=true
      if(job.result)finish(key,job,job.result)
    }
    return job.promise
  }
  const request=data=>enqueue(data,true)
  request.stop=stop
  // Stage only transferables until the scene and its materials exist.
  // stop() keeps early failures for the first consumer.
  request.prefetch=data=>{enqueue(data,false).catch(()=>{})}
  return request
}
