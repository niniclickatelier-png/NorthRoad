// Indices are stored in longway.prefs. Keep the original two paints first.
// These are estimates of the base coats under the Targa's gloss varnish,
// before the sky reflection, dust, exposure and film response. The
// two darker pigments have daylight chips for the unlit HUD.
export const swatches=[
  {name:'Light Ivory',code:'6804',rgb:0xe5dfd3},
  {name:'Sand Beige',code:'6807',rgb:0xb78e63},
  {name:'Rubystone Red (Ruby Star)',code:'82N',rgb:0x830266,chip:0xd12681,wishes:true,ink:.8125},
  {name:'Ultraviolet',code:'M4A',rgb:0x4c2277,chip:0x804bb8,wishes:true,ink:.875}
]
export function available(index,wishes){
  return Number.isInteger(index)&&!!swatches[index]&&(!swatches[index].wishes||wishes===true)
}

export function paintwork(v,prefs,tab){
  v.wishes=prefs.wishes===true
  let ordinary=available(prefs.ordinaryColor,false)?prefs.ordinaryColor:0
  v.color=available(prefs.color,v.wishes)?prefs.color:ordinary
  if(!swatches[v.color].wishes)ordinary=v.color

  // Offer pink once per tab. Even tapping the current swatch counts
  // as a deliberate choice. Storage may be disabled in private tabs.
  const key='longway.rubyOffered'
  let offer=!v.wishes
  try{if(tab.sessionStorage.getItem(key))offer=false}catch{}
  function chosen(){
    offer=false
    try{tab.sessionStorage.setItem(key,'1')}catch{}
  }
  if(v.wishes)chosen()
  function choose(index){
    if(!available(index,v.wishes))return
    if(!swatches[index].wishes)ordinary=index
    v.color=index
    chosen()
  }
  return {
    prefs:()=>({wishes:v.wishes,color:v.color,ordinaryColor:ordinary}),choose,
    toggle(){
      v.wishes=!v.wishes
      v.wishTime=0
      if(!v.wishes)v.color=ordinary
      else if(offer)choose(2)
    }
  }
}
