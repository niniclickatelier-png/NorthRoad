import {appleSystem} from './picture.js'

export {webGPUMissing} from './render-path.js'

export function browserAdvice({userAgent:agent,maxTouchPoints,platform,standalone},secure=true){
  const os=appleSystem(agent,maxTouchPoints,platform)
  const embedded=/Twitter|\bX\/\d|Telegram|Instagram|FBAN|FBAV|MicroMessenger|Line\/|TikTok|; wv\b/i.test(agent)||
    os&&!standalone&&/AppleWebKit/i.test(agent)&&!/Safari\/|CriOS|FxiOS|EdgiOS/i.test(agent)
  if(!secure)return {
    label:'Secure connection',title:'Open over HTTPS',
    detail:'WebGL 2 couldn’t start. WebGPU needs a secure connection. Open the HTTPS link in a current version of Chrome or Safari.'
  }
  if(os){
    // Safari 26 freezes the OS token at 18.6.x. A Safari sheet can also
    // share the full browser's user agent, even on a desktop-style iPad.
    const version=Number(agent.match(/\bVersion\/(\d+)/i)?.[1])
    const [,major,minor]=agent.match(/\bOS (\d+)(?:[_.](\d+))?/i)||[]
    const outdated=version?version<26:+major<18||+major===18&&+minor<6
    const flags='If listed, enable WebGPU in Safari → Advanced → Feature Flags → WebGPU.'
    if(outdated)return {
      label:'Browser update',title:'Update '+os,safari:true,
      detail:'WebGL 2 couldn’t start. For WebGPU, update to '+os+' 26 or later in Settings → General → Software Update. '+flags+' Or try Chrome or Safari on another device.'
    }
    return {
      label:os+' 26 or later',title:'Drive in Safari',safari:true,
      detail:(embedded?'This in-app browser can’t start the drive.':'WebGL 2 and WebGPU are unavailable here.')+
        ' Tap the compass in the toolbar or open the link in Safari. Already there? Update to '+os+' 26 or later. '+flags
    }
  }
  return {
    label:'Browser support',title:'Graphics unavailable',
    detail:embedded?'This in-app browser can’t run WebGL 2 or WebGPU. Copy the link and open it in Chrome.':
      'WebGL 2 and WebGPU are unavailable in this window. Try the latest Chrome or Safari with hardware acceleration enabled.'
  }
}

export function driveLink(href){
  const url=new URL(href)
  url.protocol='https:'
  url.username=url.password=''
  url.searchParams.delete('gpuRetry')
  url.searchParams.delete('gpuCut')
  url.searchParams.delete('renderer')
  return url.href
}

export function showBrowserHelp(){
  const help=browserAdvice(navigator,window.isSecureContext)
  const link=driveLink(location.href)
  const root=document.querySelector('#loader')
  const journal=root.querySelector('#journal'),heading=journal.querySelector('h2')
  const folio=root.querySelector('#folio'),problem=document.querySelector('#problem')
  const retry=root.querySelector('#retry'),cover=root.querySelector('#cover')
  root.classList.add('failed','browser-help')
  root.setAttribute('aria-label','Browser support')
  journal.setAttribute('aria-labelledby','help-title')
  heading.id='help-title'
  heading.textContent=help.title
  folio.replaceChildren(folio.querySelector('svg'),help.label)
  problem.textContent=help.detail
  retry.hidden=false
  retry.onclick=()=>location.reload()
  root.append(retry)
  const actions=document.createElement('div')
  actions.id='browser-actions'
  actions.innerHTML=`
    <a id="open-safari">
      <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="m16.6 7.4-2.7 6.5-6.5 2.7 2.7-6.5zM10.1 10.1l3.8 3.8"/></svg>
      Open in Safari
    </a>
    <button type="button" id="copy-drive">
      <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="13" rx="2.5"/><path d="M5 16H4.5A1.5 1.5 0 0 1 3 14.5v-10A1.5 1.5 0 0 1 4.5 3h10A1.5 1.5 0 0 1 16 4.5V5"/></svg>
      Copy link
    </button>`
  const open=actions.querySelector('a'),copy=actions.querySelector('button')
  const feedback=document.createElement('div')
  feedback.id='copy-result'
  feedback.setAttribute('role','status')
  const address=document.createElement('input')
  address.type='text'
  address.readOnly=address.hidden=true
  address.setAttribute('aria-label','Drive link')
  address.value=link
  address.onclick=()=>address.select()
  journal.replaceChildren(folio,heading,problem,actions,feedback,address)
  document.querySelector('#leader')?.remove()
  cover.src=cover.dataset.src

  // A custom scheme has no success callback. Cancel the fallback when
  // leaving the page. Keep an explicit gesture for clipboard-restricted apps.
  let timer
  function cancel(){clearTimeout(timer)}
  async function copyLink(){
    cancel()
    try{
      await navigator.clipboard.writeText(link)
      address.hidden=true
      feedback.textContent=help.safari?'Link copied. Paste it into Safari.':'Link copied.'
    }catch{
      feedback.textContent='Select and copy the link below.'
      address.hidden=false
      address.select()
    }
  }
  copy.onclick=copyLink
  if(help.safari){
    open.href=link.replace(/^https:/,'x-safari-https:')
    open.onclick=()=>{
      cancel()
      timer=setTimeout(()=>{if(!document.hidden)copyLink()},1200)
    }
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()})
    window.addEventListener('pagehide',cancel)
  }else if(!window.isSecureContext&&location.protocol==='http:'){
    open.href=link
    open.textContent='Open secure link'
  }else open.remove()
}
