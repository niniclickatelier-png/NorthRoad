import {FPS} from './cadence.js'

const key='endlessroad.follow'
const threshold=300*FPS

// Count whole simulation frames so 24 steps add exactly one second.
// Merge only this tab's unsaved time, leaving another tab's claim intact.
export function followPrompt(tab){
  let pending=0,ready=false,done=false
  function save(opening=false){
    if(done||(!opening&&!pending))return false
    try{
      const storage=tab.localStorage
      const saved=storage.getItem(key)
      if(saved==='shown'){done=true;return false}
      const frames=Math.min(threshold,Math.round((Number(saved)||0)*FPS)+pending)
      ready=frames>=threshold
      if(opening&&ready){
        storage.setItem(key,'shown')
        done=true
      }else if(pending)storage.setItem(key,String(frames/FPS))
      pending=0
      return done
    }catch{
      // Don't keep asking if the browser can't remember the answer.
      done=true
      return false
    }
  }
  function drive(dt){
    if(done||ready)return
    pending+=Math.round(dt*FPS)
    if(pending>=15*FPS)save()
  }
  return {drive,save:()=>save(),claim:()=>save(true)}
}
