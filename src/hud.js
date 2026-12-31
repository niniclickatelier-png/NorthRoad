import {focusSelector} from './platform.js'
import {chapters,chapterAt,LENGTH,clamp,mod} from './route.js'
import {lenses} from './director.js'
import {swatches,available} from './paint.js'
import {icon} from './icons.js'
import {mobile} from './picture.js'
import {webgl} from './render-path.js'
import './style.css'

const shortcutList=[
  ['Steer','A D', '← →'],['Accelerate / brake','W S','↑ ↓'],['Scenic Cruise','R'],
  ['Shift down / up','Q','E'],['Select gear / neutral','1–5','0'],['Hold clutch','X'],
  ['Change camera','C'],['Roof control','G'],['Pause drive','Space'],
  ['Previous / next chapter','[ ]'],['Sound','M'],['Radio / next song','J','N'],
  ['Previous song','Shift N'],['Flash headlights','L'],['Horn','B'],
  ['Replay intro','I'],['Full screen','F'],['Show or hide controls','H'],['Performance','`']
]
const shortcutText=shortcutList.map(([title,...keys])=>`<div><span>${title}</span>${keys.map(k=>`<kbd>${k}</kbd>`).join('')}</div>`).join('')
const button=(id,label,symbol,body='',extra='')=>`<button type="button" id="${id}" aria-label="${label}" title="${label}" ${extra}>${icon(symbol)}${body}</button>`
const railStops=chapters.map((chapter,i)=>`<button type="button" aria-label="Travel to ${chapter.name}" data-chapter="${i}" style="left:${chapter.start*100/LENGTH}%"><span>${chapter.name}</span></button>`).join('')
const views=lenses.map((lens,i)=>`<button type="button" data-view="${i}">${lens}<small hidden></small>${icon('check')}</button>`).join('')
const colours=swatches.map(({name,code,rgb,chip=rgb,wishes},i)=>`<button type="button" data-colour="${i}" aria-label="${name}, paint code ${code}"${wishes?' class="special" hidden':''}>
  <i style="--swatch:#${chip.toString(16)}">${icon('check')}</i><span>${name}<small>${code}</small></span></button>`).join('')
const volume=(name,label)=>`<label>${label}<input type="range" id="${name}" min="0" max="100" step="1" aria-label="${label} volume"></label>`
const options=['low','medium','high'].map(n=>`<button type="button" data-quality="${n}">${n}</button>`).join('')
const profileLink='href="https://github.com/niniclickatelier-png/NorthRoad" target="_blank" rel="noopener noreferrer"'
const qualityCaption={
  low:'Lower resolution to save power',
  medium:'Balanced resolution and shadows',
  high:'Finer detail, shadows and reflections'
}
const gestures=`<div class="gestures">
  <span>${icon('sideways')}Steer</span>
  <span>${icon('up')}Accelerate</span>
  <span>${icon('down')}Brake</span>
</div>`
const touchHelp=`
  <section class="touch-help">
    <p>Drive in the lower half</p>
    ${gestures}
    <ul>
      <li>${icon('steering')}<span>Scenic Cruise resumes after you lift. For manual driving, tap the wheel before you drag.</span></li>
      <li>${icon('up')}<span>In manual, tap − or + beside the gear. From neutral (N), tap + for first. The driver operates the clutch.</span></li>
      <li>${icon('camera')}<span>Drag in the upper half to look around. Lift to centre the view while driving. When paused, tap the same camera view to reset it.</span></li>
      <li>${icon('horn')}<span>Tap the horn or headlight button when it appears. The wheel centre also sounds the horn.</span></li>
      <li>${icon('sound')}<span>Turn all sound on or off.</span></li>
      <li>${icon('radio')}<span>Tap the waves to pause the radio. In Driver view, turn your phone sideways and tap either end of the radio scale to tune.</span></li>
      <li>${icon('settings')}<span>Skip a song, adjust volume, ${webgl?'':'change picture quality '}or open the roof.</span></li>
      <li>${icon('pin')}<span>Tap a dot or drag along the route to travel to another spot.</span></li>
    </ul>
  </section>`
const template=`
  <header>
    <h1 class="signature">NorthRoad</h1>
    <nav aria-label="Drive settings">
      <div id="now" hidden>
        ${button('music','Pause radio (J)','radio','<span></span>')}
        ${button('skip','Next song (N)','next')}
      </div>
      ${button('sound','Sound on (M)','mute')}
      ${button('settings','Settings','settings','','aria-expanded="false" aria-controls="panel"')}
      ${button('guide','Touch controls','help','','aria-expanded="false" aria-controls="panel" hidden')}
      ${button('full','Full screen (F)','full')}
    </nav>
  </header>
  <aside id="touch-hint" hidden>
    <b>Drag in the lower half</b>
    ${gestures}
    <small>Look around in the upper half <i></i> ${icon('help')} for help</small>
  </aside>
  <div id="touch-point" aria-hidden="true"><i></i></div>
  <aside id="follow" class="glass" aria-labelledby="follow-title" hidden>
    <h2 id="follow-title">NorthRoad updates</h2>
    ${button('dismiss-follow','Dismiss follow suggestion','close')}
    <a ${profileLink} aria-label="Open NorthRoad source on GitHub">Open NorthRoad on GitHub ${icon('up')}</a>
  </aside>
  <div id="controls">
    <section aria-label="Location" id="place">
      <div id="part"><b>01</b><i></i>13</div>
      <h2>Karaj</h2>
    </section>
    <div id="middle" role="group" aria-label="Driving controls">
      ${button('playing','Pause drive (Space)','pause')}
      ${button('pilot','Toggle Scenic Cruise (R)','steering','<span>Scenic Cruise</span>')}
      <div class="divider"></div>
      ${button('lens','Camera (C)','camera','<span>Cinema</span>'+icon('arrow'),'aria-expanded="false" aria-controls="views"')}
    </div>
    <section id="speed" aria-label="Speed and gear">
      <div id="gears" role="group" aria-label="Five-speed gearbox">
        <button type="button" id="lower" title="Shift down (Q)" aria-label="Shift down (Q)">−</button>
        <output id="gear" aria-label="Gear"></output>
        <button type="button" id="higher" title="Shift up (E)" aria-label="Shift up (E)">+</button>
      </div>
      <b>65</b><small>km/h</small>
    </section>
  </div>
  <div id="track" role="group" aria-label="Route">
    <div id="rail"><div id="played"></div><i></i><em id="marker" hidden></em></div>
    ${railStops}
    <div id="hint" hidden></div>
  </div>
  <section id="views" class="glass" aria-label="Camera" hidden>${views}
    <div>${mobile?'Drag in the upper half':'Drag to look around'}<br><span id="centre"></span></div>
  </section>
  <section class="glass" id="panel" aria-labelledby="panel-title" hidden>
    <div class="title"><h2 id="panel-title">Settings</h2>${button('close','Close','close')}</div>
    <div id="setup">
      ${button('replay','Replay intro','play','<span>Replay intro</span>')}
      <button id="visitors" type="button" role="switch" aria-checked="true">Roadside encounters<span class="toggle"></span></button>
      <button id="wishes" type="button" role="switch" aria-checked="false" hidden>Optional passenger wishes<span class="toggle"></span></button>
      <hr>
      <p>Peugeot 207 · NorthRoad prototype</p>
      <div class="swatches">${colours}</div>
      <button id="top" type="button" role="switch" aria-checked="false" hidden>Roof control<span class="toggle"></span></button>
      <label>Vibration<input type="range" id="shake" min="0" max="100" step="1" aria-label="Chassis vibration"></label>
      <hr>
      <p>Sound</p>
      <div id="song">
        ${button('radio','Play radio','play')}<span>First Light</span>
        ${button('next','Next song','next')}
      </div>
      ${volume('gain','Master')}${volume('level','Radio')}${volume('nature','Road')}
      <hr>
      <p>Picture quality</p>
      <div class="presets">${options}</div>
      <div id="quality-caption" aria-live="polite"></div>
      <hr>
      ${button('keys','Driving controls',mobile?'help':'key','<span>Controls</span>'+icon('forward'))}
      <details id="about">
        <summary>About NorthRoad</summary>
        <div>NorthRoad is a driving prototype for the Karaj–Chalus corridor in northern Iran.</div>
        <div>The current vehicle is a procedural Peugeot 207-inspired blockout, not a factory scan.</div>
      </details>
    </div>
    <a id="subscribe" ${profileLink} title="Open NorthRoad source on GitHub">NorthRoad source ${icon('up')}</a>
    <div id="help" hidden>
      ${mobile?touchHelp:shortcutText+`
      <p>Five-speed manual</p>
      <div class="copy">Shift to take control. Select first with E or 1. Press 0 for neutral (N). The driver works the clutch unless you hold X. Press R to return to cruise.</div>
      <p>Look around</p>
      <div class="copy">Drag to orbit the car or turn your head. Release to centre the view. Pause to hold a view and press Esc to reset it.</div>
      <p>Drive with the mouse</p>
      <div class="copy">Hold Shift and drag sideways to steer, up to accelerate and down to brake. Release to let Scenic Cruise take the wheel.</div>`}
      <button type="button" id="back">${mobile?'Open settings':'Back to settings'}</button>
      <footer>
        <a href="./CREDITS.txt" target="_blank" rel="noopener">Credits</a>
        <a href="./THIRD-PARTY.txt" target="_blank" rel="noopener">Software licences</a>
      </footer>
    </div>
  </section>
`
const padded=n=>String(n).padStart(2,'0')
function glyph(b,id,label){
  const svg=b.querySelector('svg')
  if(svg.dataset.icon===id)return
  svg.outerHTML=icon(id)
  b.querySelector('svg').dataset.icon=id
  b.title=label;b.setAttribute('aria-label',label)
}
export function hud(app,claimFollow){
  const {drive,director,sound}=app
  const bar=document.createElement('div'),note=document.createElement('div'),debug=document.createElement('output')
  bar.id='ui';bar.innerHTML=template
  debug.id='performance';debug.hidden=true
  note.id='notice';note.setAttribute('role','status')
  // The loader covers the buttons, but keyboard focus would otherwise
  // reach them while the scene and preset controls are being created.
  bar.inert=!app.started
  const whisper=document.createElement('div')
  whisper.id='missed-wave'
  whisper.setAttribute('role','status')
  const signal=document.createElement('button')
  signal.id='signal'
  signal.hidden=true
  // Signal on contact. A second finger while steering doesn't generate
  // a click, and waiting for a release can miss an oncoming car. Keep
  // keyboard and assistive clicks without sending a second signal.
  signal.onclick=event=>{if(!event.detail)app.action(signal.dataset.key)}
  signal.onpointerdown=event=>{
    if(event.button!==0)return
    event.preventDefault()
    app.action(signal.dataset.key)
  }
  document.body.append(bar,note,debug,whisper,signal)
  const get=selector=>bar.querySelector(selector)
  const e=Object.fromEntries([...bar.querySelectorAll('[id]')].map(o=>[o.id,o]))
  const {views,panel}=e
  if(webgl)e.wishes.hidden=e.visitors.hidden=get('.presets').hidden=true
  const hint=e['touch-hint'],point=e['touch-point']
  if(mobile){
    bar.classList.add('touch')
    e.guide.hidden=false
    e.full.hidden=!document.fullscreenEnabled
    e.full.append(document.createElement('span'))
    e.setup.append(e.full)
  }
  const title=get('#place h2'),chapter=get('#part b'),speed=get('#speed b')
  const mode=get('#pilot span'),lens=get('#lens span')
  let visible=false,locked=false,hideTimer,noteTimer,hovered=false,dragging=false,tabFocus=false
  let lastPart=-1,active=null,displayed='',muted=false
  let missed=false
  function encounters(v){
    const events=v.visits
    const show=!!events&&!locked&&!bar.inert&&!active
    const since=v.time-events?.missed
    const visible=show&&since>.46&&since<3.61
    if(visible)whisper.classList.toggle('inside',!!v.cockpit)
    if(missed!==visible){
      missed=visible
      if(visible)whisper.textContent='You ignored a fellow air-cooled driver.'
      whisper.classList.toggle('show',visible)
    }
    // On phones, bring the one relevant control into thumb reach
    // without revealing the whole HUD or naming the encounter.
    let key
    if(show&&mobile&&!app.paused){
      if(events.other?.gap>3&&events.other.reply===null)key='KeyL'
      if(events.flock?.walking&&events.flock.yielding&&!events.flock.watched)key='KeyB'
    }
    if(!key){signal.hidden=true;return}
    if(signal.hidden||signal.dataset.key!==key){
      signal.dataset.key=key
      signal.innerHTML=icon(key==='KeyB'?'horn':'headlamp')
      signal.setAttribute('aria-label',key==='KeyB'?'Honk':'Flash headlights')
      signal.hidden=false
    }
  }
  let taught=false,hintTimer,arrival,steering=false,needsFirst=false
  function dismissHint(){
    if(hint.hidden||hint.hasAttribute('aria-hidden'))return
    clearTimeout(hintTimer)
    hint.classList.remove('show')
    hint.setAttribute('aria-hidden','true')
    hintTimer=setTimeout(()=>{hint.hidden=true},420)
    autoHide()
  }
  function teach(){
    if(!mobile||taught||locked||app.paused)return
    taught=true
    hint.hidden=false
    requestAnimationFrame(()=>{if(!hint.hasAttribute('aria-hidden'))hint.classList.add('show')})
    hintTimer=setTimeout(()=>{dismissHint();autoHide(1200)},7500)
  }
  // Only the road captures driving drags. Map the dot to the exact
  // dead zones and limits used by the simulation, including diagonals.
  function gesture(pointer){
    if(!pointer||app.paused||locked){
      if(steering){
        steering=false
        point.classList.remove('show')
        autoHide()
      }
      return
    }
    if(!steering){
      if(!pointer.x&&!pointer.speed)return
      dismissHint()
      steering=true
      clearTimeout(hideTimer)
      point.style.left=pointer.start+'px'
      point.style.top=pointer.y+'px'
      point.classList.add('show')
    }
    point.firstChild.style.transform='translate('+pointer.x*29+'px,'+(-pointer.speed*29)+'px)'
  }
  const notice=(text,symbol='')=>{
    if(locked||arrival&&symbol==='radio')return
    note.replaceChildren()
    if(symbol)note.innerHTML=icon(symbol)
    note.append(document.createTextNode(text))
    note.classList.add('show')
    clearTimeout(noteTimer)
    noteTimer=setTimeout(()=>note.classList.remove('show'),2200)
  }
  function setVisible(on){
    visible=on
    bar.classList.toggle('visible',on)
    document.body.classList.toggle('free',!on)
  }
  function autoHide(delay=3200){
    clearTimeout(hideTimer)
    // Keep the shift buttons reachable while the other thumb steers.
    if(mobile&&!drive.state.assistance)return
    if(!active&&!app.paused&&!hovered&&!dragging&&!steering&&!tabFocus&&
      (hint.hidden||hint.hasAttribute('aria-hidden')))hideTimer=setTimeout(()=>setVisible(false),delay)
  }
  function wake(delay=3200){
    if(locked||!app.started)return
    if(arrival){
      clearTimeout(arrival)
      arrival=null
      teach()
    }
    setVisible(true)
    autoHide(delay)
  }
  function toggleLock(){
    locked=!locked
    if(locked){
      close()
      note.classList.remove('show')
      setVisible(false)
    }else wake()
    encounters(drive.state)
  }
  function dismissFollow(){e.follow.hidden=true}
  e['dismiss-follow'].onclick=dismissFollow
  e.follow.querySelector('a').onclick=dismissFollow
  function offerFollow(settings){
    if(!claimFollow())return
    dismissHint()
    if(settings)e.setup.prepend(e.follow)
    e.follow.hidden=false
  }
  function close(){
    dismissFollow()
    if(active){
      active.hidden=true
      active=null
    }
    e.settings.setAttribute('aria-expanded','false')
    e.guide.setAttribute('aria-expanded','false')
    e.lens.setAttribute('aria-expanded','false')
    autoHide()
  }
  function open(box,help=false){
    dismissHint()
    const hide=box===active&&!help&&(box!==panel||e.help.hidden)
    close()
    if(hide)return
    locked=false
    active=box;box.hidden=false
    if(box===panel){
      e.setup.hidden=help;e.help.hidden=!help
      get('#panel h2').textContent=help?(mobile?'Touch controls':'Controls'):'Settings'
      const trigger=help&&mobile?e.guide:e.settings
      trigger.setAttribute('aria-expanded','true')
      if(!help)offerFollow(true)
      panel.scrollTop=e.setup.scrollTop=0
    }else e.lens.setAttribute('aria-expanded','true')
    wake()
  }
  function select(nodes,property,key) {
    for(const b of bar.querySelectorAll(nodes)){
      const value=b.dataset[property]===String(key)
      b.setAttribute('aria-pressed',value)
    }
  }
  function update(){
    const v=drive.state
    const stopped=!v.assistance&&v.speed<.3&&v.shift===1&&v.pedal<.1&&v.throttle>.24
    const wrongGear=stopped&&(!v.gear||v.gear>2)
    if(wrongGear&&!needsFirst)notice(v.gear?'Shift down to first':'Select first gear')
    needsFirst=wrongGear
    const d=mod(v.s,LENGTH)
    const part=chapterAt(d)
    encounters(v)
    if(lastPart!==part){
      lastPart=part
      chapter.textContent=padded(part+1)
      title.textContent=chapters[part].name
      for(const node of bar.querySelectorAll('[data-chapter]'))node.classList.toggle('past',+node.dataset.chapter<=part)
    }
    if(visible){
      speed.textContent=String(Math.round(v.speed*3.6))
      e.played.style.width=d/LENGTH*100+'%'
    }
    const openRoof=app.requestedRoof??v.open
    const id=[app.paused,app.quality,director.mode,openRoof,v.cruise,v.assistance,v.color,v.wishes,v.visits?.enabled,!!v.visits?.look,v.gear,v.shift<1,
      sound.enabled,sound.radio,sound.title,!!document.fullscreenElement].join('/')
    if(id===displayed)return
    displayed=id
    glyph(e.playing,app.paused?'play':'pause',(app.paused?'Resume':'Pause')+' drive (Space)')
    e.pilot.setAttribute('aria-pressed',v.cruise)
    mode.textContent=v.cruise?'Scenic Cruise':v.assistance?'Steering':'Manual'
    const gear=String(v.gear||'N')
    if(e.gear.textContent!==gear)e.gear.textContent=gear
    e.lower.hidden=e.higher.hidden=v.assistance
    e.lower.disabled=app.paused||v.shift<1||!v.gear
    e.higher.disabled=app.paused||v.shift<1||v.gear===5
    const view=director.active(v)
    lens.textContent=lenses[view]
    e.centre.textContent=app.paused?(mobile?'Reselect to centre':'Esc to centre'):'Release to centre'
    e.top.setAttribute('aria-checked',openRoof)
    e.visitors.setAttribute('aria-checked',v.visits?.enabled!==false)
    e.wishes.setAttribute('aria-checked',v.wishes)
    for(const b of bar.querySelectorAll('[data-colour]'))b.hidden=!available(+b.dataset.colour,v.wishes)
    select('[data-colour]','colour',v.color)
    for(const b of views.querySelectorAll('[data-view]')){
      const i=+b.dataset.view,tag=b.querySelector('small')
      b.setAttribute('aria-pressed',i===view)
      tag.hidden=director.active(v,i)===i
      tag.textContent=tag.hidden?'':i===director.mode?'Next cruise':'Cruise'
    }
    select('[data-quality]','quality',app.quality)
    e['quality-caption'].textContent=webgl?'WebGL 2 · Low quality for this browser':qualityCaption[app.quality]
    glyph(e.sound,sound.enabled?'sound':'mute',(sound.enabled?'Mute':'Sound on')+' (M)')
    e.now.hidden=!sound.enabled
    get('#song span').textContent=sound.title
    get('#music span').textContent=sound.radio?sound.title:'Radio off'
    glyph(e.music,sound.radio?'radio':'play',(sound.radio?'Pause':'Play')+' radio (J)')
    glyph(e.radio,sound.radio&&sound.enabled?'pause':'play',sound.radio&&sound.enabled?'Pause radio':'Play radio')
    glyph(e.full,document.fullscreenElement?'exit':'full',document.fullscreenElement?'Exit full screen (F)':'Full screen (F)')
    if(mobile)e.full.lastChild.textContent=document.fullscreenElement?'Exit full screen':'Full screen'
  }
  function readRail(event){
    const rect=e.track.getBoundingClientRect()
    const u=clamp((event.clientX-rect.left)/rect.width,0,.999999)
    const d=u*LENGTH
    const part=chapterAt(d)
    e.hint.hidden=!!event.target.closest('[data-chapter]')&&!dragging
    e.hint.textContent=chapters[part].name+'  ·  '+(d/1000).toFixed(1)+' km'
    e.hint.style.left=clamp(u*rect.width,75,rect.width-75)+'px'
    e.marker.hidden=e.hint.hidden;e.marker.style.left=u*100+'%'
    return d
  }
  function clearRail(){e.hint.hidden=true;e.marker.hidden=true}
  function onLap(distance){
    app.seek(Math.floor(drive.state.s/LENGTH)*LENGTH+distance)
  }
  e.track.onpointerdown=ev=>{
    if(ev.button!==0||ev.target.closest('button'))return
    dragging=true
    e.track.setPointerCapture(ev.pointerId)
    readRail(ev);wake()
  }
  e.track.onpointermove=readRail
  e.track.onpointerleave=()=>{if(!dragging)clearRail()}
  e.track.onpointerup=ev=>{
    if(!dragging)return
    dragging=false;onLap(readRail(ev));clearRail();wake()
  }
  e.track.onpointercancel=()=>{dragging=false;clearRail();wake()}
  const click={
    lower:()=>app.action('KeyQ'),higher:()=>app.action('KeyE'),
    full:()=>app.action('KeyF'),pilot:()=>app.action('KeyR'),playing:()=>app.action('Space'),
    sound:()=>app.action('KeyM'),top:()=>app.action('KeyG'),radio:()=>app.action('KeyJ'),
    music:()=>app.action('KeyJ'),next:()=>app.action('KeyN'),skip:()=>app.action('KeyN'),
    visitors:()=>app.action('encounters'),wishes:()=>app.action('wishes'),
    replay:()=>{close();app.action('KeyI')},
    close,keys:()=>open(panel,true),back:()=>{close();open(panel)},
    lens:()=>open(views),settings:()=>open(panel),
    guide:()=>active===panel&&!e.help.hidden?close():open(panel,true)
  }
  for(const [key,fn] of Object.entries(click))e[key].onclick=fn
  // A second touch while dragging the road doesn't produce a click.
  for(const key of ['lower','higher'])e[key].onpointerdown=ev=>{
    if(ev.pointerType==='touch'&&!ev.isPrimary&&!e[key].disabled){
      ev.preventDefault()
      click[key]()
    }
  }
  for(const b of bar.querySelectorAll('[data-view]'))b.onclick=()=>{app.camera(+b.dataset.view);close()}
  for(const b of bar.querySelectorAll('[data-chapter]'))b.onclick=()=>onLap(chapters[+b.dataset.chapter].start)
  for(const b of bar.querySelectorAll('[data-colour]'))b.onclick=()=>app.action('paint',+b.dataset.colour)
  e.about.ontoggle=()=>{if(e.about.open)e.about.scrollIntoView({block:'nearest'})}
  for(const b of bar.querySelectorAll('[data-quality]'))b.onclick=()=>app.preset(b.dataset.quality)
  const levels=['gain','level','nature']
  e.shake.oninput=()=>{
    drive.state.shake=Number(e.shake.value)/100
    e.shake.style.setProperty('--fill',e.shake.value+'%')
  }
  e.shake.onchange=()=>app.redraw()
  for(const key of levels){
    const control=e[key]
    control.oninput=()=>{
      if(!sound.enabled)sound.toggle(true)
      sound[key]=Number(control.value)/100
      control.style.setProperty('--fill',control.value+'%')
      sound.adjust();update()
    }
  }
  for(const zone of bar.querySelectorAll('nav,#track,#middle,#gears,.glass')){
    zone.addEventListener('pointerenter',ev=>{if(ev.pointerType==='mouse'){hovered=true;wake()}})
    zone.addEventListener('pointerleave',()=>{hovered=false;autoHide()})
  }
  window.addEventListener('pointermove',ev=>{if(ev.pointerType==='mouse')wake()},{passive:true})
  window.addEventListener('pointerdown',ev=>{
    tabFocus=false
    if(ev.target.closest('button'))dismissHint()
    if(active&&!active.contains(ev.target)&&!ev.target.closest('#lens,#settings,#guide'))close()
    if(ev.target!==signal)wake()
  })
  bar.addEventListener('focusin',ev=>{
    if(ev.target.matches(focusSelector)){
      tabFocus=true;locked=false;wake()
    }
  })
  bar.addEventListener('click',ev=>{
    const b=ev.target.closest('button')
    if(b&&ev.detail)b.blur()
    wake();update()
  })
  function resumeHud(){
    if(app.paused){
      locked=false
      if(!active)offerFollow(false)
    }else{
      dismissFollow()
      teach()
    }
    wake();update()
  }
  function diagnostics(p,stats) {
    if(debug.hidden)return
    debug.textContent=[
      stats.fps.toFixed(1)+' fps   '+(p.gpu?'GPU ':'')+(p.gpu||p.ms).toFixed(1)+' ms   CPU '+p.cpu.toFixed(1),
      p.w+'×'+p.h+' → '+p.width+'×'+p.height,
      (p.w*p.h/1e6).toFixed(2)+'M drawn   '+(p.width*p.height/1e6).toFixed(2)+'M shown',
      p.draws+' draws   bake '+p.paving.toFixed(2)+' ms'
    ].join('\n')
  }
  return {notice,wake,toggleLock,close,update,resumeHud,diagnostics,gesture,dismissHint,
    cover(){
      clearTimeout(arrival)
      arrival=null
      close()
      dismissHint()
      clearTimeout(hideTimer)
      note.classList.remove('show')
      setVisible(false)
      bar.inert=true
      encounters(drive.state)
      hovered=tabFocus=false
    },
    enable(clearView=0){
      e.shake.value=Math.round(drive.state.shake*100)
      e.shake.style.setProperty('--fill',e.shake.value+'%')
      for(const key of levels){
        e[key].value=Math.round(sound[key]*100)
        e[key].style.setProperty('--fill',e[key].value+'%')
      }
      bar.inert=false
      // Leave the windscreen clear for the first few metres after the
      // key turn. Keyboard, focus and pointer input wake it immediately.
      if(clearView)arrival=setTimeout(()=>wake(5400),clearView)
      else teach()
    },
    debug:()=>{debug.hidden=!debug.hidden},help:()=>open(panel,true),get active(){return !!active||!e.follow.hidden}}
}
