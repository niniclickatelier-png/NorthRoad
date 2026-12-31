import {listeners} from './platform.js'
import {chapters,chapterAt,mod} from './route.js'

const notes=[
  ['opening','Leave Karaj and begin the northbound drive into the Alborz foothills.'],
  ['lake','Pass the Karaj Dam reservoir, with the water and steep valley beside the road.'],
  ['lake','Follow the river through Asara and its tight mountain bends.'],
  ['forest','Reach Gachsar, where the road bends through the green Alborz foothills.'],
  ['forest','Pass the Dizin turnoff and continue towards the high valleys of the Chalus road.'],
  ['forest','Approach the Kandovan Tunnel, cut through the Alborz range.'],
  ['forest','Continue through the forested highlands around Siah Bisheh.'],
  ['forest','Follow the tight Hezar Cham bends above the river valley.'],
  ['forest','Descend past Hoseinabad as the humid northern forest grows denser.'],
  ['forest','Reach Valiabad, where the road turns towards the Caspian lowlands.'],
  ['dusk','The descent eases into the lowland plain around Marzanabad.'],
  ['dusk','Arrive in Chalus and follow the final stretch towards the Caspian shore.'],
  ['dusk','Complete the northbound drive as the road reaches the Caspian Sea and the coastal plain opens around Chalus.']
]
const still=name=>new URL('./stills/'+name+'.webp',import.meta.url).href
const arrow='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7"/></svg>'

export function routeNotes(root,start,signal){
  const on=listeners(signal)
  const landscape=root.querySelector('#landscape'),cover=root.querySelector('#cover')
  const title=root.querySelector('#journal h2'),copy=root.querySelector('#journal p')
  const index=root.querySelector('#folio b'),strip=root.querySelector('#stills')
  let current,pending,touch
  const buttons=chapters.map(({name},i)=>{
    const button=document.createElement('button')
    button.type='button'
    button.setAttribute('aria-label','Preview '+name)
    const image=new Image()
    image.alt=''
    image.src=still(notes[i][0]+'-small')
    button.append(image)
    on(button,'click',()=>select(i))
    strip.append(button)
    return button
  })
  function select(i){
    if(i===current)return
    current=i
    const [name,note,focus]=notes[i]
    index.textContent=String(i+1).padStart(2,'0')
    title.textContent=chapters[i].name
    copy.textContent=note
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
    pending?.removeAttribute('src')
    pending=null
    const previous=landscape.lastElementChild
    if(i===0&&previous===cover)return
    const image=pending=new Image()
    image.alt=''
    image.src=i===0?cover.src:still(name)
    if(focus)image.style.setProperty('--focus',focus+'%')
    image.decode().then(()=>{
      if(signal.aborted||pending!==image)return
      pending=null
      landscape.append(image)
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        image.animate([{opacity:0},{opacity:1}],{duration:600,easing:'ease-out'})
      }
      if(previous!==cover)setTimeout(()=>previous.remove(),620)
    }).catch(()=>{})
  }
  function step(inc){select(mod(current+inc,chapters.length))}
  for(const [id,inc] of [['previous-note',-1],['next-note',1]]){
    const button=root.querySelector('#'+id)
    button.innerHTML=arrow
    on(button,'click',()=>step(inc))
  }
  on(window,'keydown',e=>{
    if(e.target.matches('select')||e.ctrlKey||e.metaKey||e.altKey)return
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault()
      step(e.key==='ArrowRight'?1:-1)
      if(strip.contains(e.target))buttons[current].focus({preventScroll:true})
    }
  })
  on(root,'pointerdown',e=>{
    if(e.isPrimary&&e.pointerType!=='mouse'&&!e.target.closest('button,label'))touch=e
  })
  on(root,'pointerup',e=>{
    if(touch?.pointerId!==e.pointerId)return
    const dx=e.clientX-touch.clientX,dy=e.clientY-touch.clientY
    if(Math.abs(dx)>45&&Math.abs(dx)>1.5*Math.abs(dy))step(dx<0?1:-1)
    touch=null
  })
  on(root,'pointercancel',()=>{touch=null})
  select(chapterAt(start))
}
