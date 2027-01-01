import {checkAbort} from './platform.js'
import {allocationFailure} from './gpu-allocation.js'

// Only the build's versioned media may enter this cache. The browser
// handles the document, Vite modules, worker scripts and cover as usual.
const files=typeof __LONGWAY_MEDIA__==='undefined'?{}:__LONGWAY_MEDIA__
const base=import.meta.env?.BASE_URL||'/'
export const mediaPath=(path,version)=>'media/'+version+'/'+path
const url=path=>{
  if(import.meta.env?.PROD&&!files[path])throw new Error('Missing media manifest entry for '+path)
  return base+(import.meta.env?.PROD?mediaPath(path,files[path].version):path)
}
export const hasMedia=path=>Object.prototype.hasOwnProperty.call(files,path)
export const mediaSize=path=>{
  const entry=files[path]
  if(!entry)throw new Error('Missing media manifest entry for '+path)
  return entry.bytes
}
export const compactPath=path=>files[path]?.compact??path
export const previewPath=path=>files[path]?.preview??path

async function openCache(){
  if(!import.meta.env?.PROD)return
  try{
    const cache=await caches.open('longway-media-v1')
    const current=new Set(Object.keys(files).map(path=>new URL(url(path),location.href).href))
    for(const key of await cache.keys())if(!current.has(key.url))cache.delete(key).catch(()=>{})
    return cache
  }catch{
    // Private browsing, storage policy or quota can disable Cache Storage.
  }
}
let storage

// Keep native progress events. Chrome can spool a "blob" response to a
// temporary file and fail mid-transfer on a low-space device, even when
// HTTP caching is available. Build the decoder's Blob from memory instead.
function download(path,progress,signal){
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest()
    xhr.open('GET',url(path))
    xhr.responseType='arraybuffer'
    // Time out an interrupted transfer, never a slow but active one.
    let timeout
    function renew(){
      clearTimeout(timeout)
      timeout=setTimeout(()=>xhr.abort(),90000)
    }
    xhr.onloadstart=renew
    xhr.onprogress=e=>{renew();progress?.(e.loaded)}
    const abort=()=>xhr.abort()
    signal?.addEventListener('abort',abort,{once:true})
    xhr.onloadend=()=>{
      clearTimeout(timeout)
      signal?.removeEventListener('abort',abort)
    }
    const fail=()=>reject(new Error('Could not load '+path+'. Check your connection and try again.'))
    xhr.onerror=xhr.onabort=fail
    xhr.onload=()=>{
      const bytes=xhr.response,type=xhr.getResponseHeader('Content-Type')||''
      if(xhr.status!==200||!bytes?.byteLength||/^text\/html/i.test(type))return fail()
      if(import.meta.env?.PROD&&bytes.byteLength!==mediaSize(path))return fail()
      resolve(new Blob([bytes],{type}))
    }
    xhr.send()
  })
}
export async function media(path,decode,progress,signal){
  const cache=await (storage??=openCache())
  checkAbort(signal)
  if(cache){
    try{
      const hit=await cache.match(url(path))
      if(hit?.ok){
        const blob=await hit.blob()
        if(blob.size===mediaSize(path)){
          progress?.(blob.size,true)
          return await decode(blob)
        }
      }
    }catch(error){
      checkAbort(signal)
      if(allocationFailure(error))throw error
      // Even a full-length entry may be corrupt. Try a fresh copy once.
      progress?.(0)
      await cache.delete(url(path)).catch(()=>{})
    }
  }
  checkAbort(signal)
  const blob=await download(path,progress,signal)
  progress?.(blob.size)
  const result=await decode(blob)
  // Only persist usable media. Don't block startup on disk writes.
  if(cache)cache.put(url(path),new Response(blob)).catch(()=>{})
  return result
}
