// Small equivalents for the shared drive and both animation threads.
// Older WebKit predates Promise.withResolvers, throwIfAborted and findLastIndex.
export function deferred(){
  let resolve,reject
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no})
  return {promise,resolve,reject}
}
export function checkAbort(signal){
  if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError')
}
export function lastMatch(items,predicate){
  for(let i=items.length-1;i>=0;i--)if(predicate(items[i]))return i
  return -1
}
export const clockOrigin=globalThis.performance?.timeOrigin??Date.now()-(globalThis.performance?.now()||0)
export const focusSelector=globalThis.CSS?.supports?.('selector(:focus-visible)')?':focus-visible':':focus'

// WebKit 15 can accept {signal} without detaching the listener on abort.
// Explicit teardown prevents a replay from leaving a second steering or
// film clock listener on the same window, canvas or message port.
export function listeners(signal){
  return (target,type,handle)=>{
    if(signal.aborted)return
    target.addEventListener(type,handle)
    signal.addEventListener('abort',()=>target.removeEventListener(type,handle),{once:true})
  }
}
