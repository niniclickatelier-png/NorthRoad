import {reserveDetail} from './gpu.js'

// Pull one strip at a time. This bounds both CPU copies in flight and
// GPU queue pressure on slow devices. Never publish a partially filled
// texture or replace the old survey until its mip chain is complete.
export async function uploadSurvey(renderer,map,blob,signal){
  signal.throwIfAborted()
  const worker=new Worker(new URL('./survey.worker.js',import.meta.url),{type:'module'})
  const {device}=renderer.backend
  const done=Promise.withResolvers()
  const abort=()=>done.reject(signal.reason)
  signal.addEventListener('abort',abort,{once:true})
  let timer
  try{
    worker.onerror=e=>done.reject(new Error(e.message))
    worker.onmessageerror=()=>done.reject(new Error('Invalid terrain strip'))
    worker.onmessage=async({data})=>{
      try{
        const {width,height,y,rows,pixels,error}=data
        if(error)throw new Error(error)
        if(!y){
          map.image={width,height}
          map.source.dataReady=false
          map.mipmapsAutoUpdate=false
          map.needsUpdate=true
          await reserveDetail(device,()=>renderer.initTexture(map))
          signal.throwIfAborted()
        }
        const {texture}=renderer.backend.get(map)
        device.queue.writeTexture({texture,origin:[0,y]},pixels,{bytesPerRow:4*width},[width,rows])
        if(y+rows===height){
          renderer.backend.generateMipmaps(map)
          done.resolve(device.queue.onSubmittedWorkDone())
        }else timer=setTimeout(()=>worker.postMessage(null),10)
      }catch(error){done.reject(error)}
    }
    worker.postMessage(blob)
    await done.promise
  }catch(error){
    map.dispose()
    throw error
  }finally{
    clearTimeout(timer)
    signal.removeEventListener('abort',abort)
    worker.terminate()
  }
}
