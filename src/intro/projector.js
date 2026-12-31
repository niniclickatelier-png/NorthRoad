import {phosphor} from './phosphor.js'
import {terminal} from './terminal.js'
import {raster} from './raster.js'
import {rasterHeight} from './inks.js'
import {boot,chapter,eras,prepareAt} from './timeline.js'

const speed=18.36
const travel=seconds=>Math.max(0,seconds-boot)*speed
const loadScene=(...args)=>import('./polygons.js').then(({polygons})=>polygons(...args))
// The worker hands its canvas to the document at the end of a rendering
// step. One more callback confirms the new surface has been submitted.
const transfer=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))

export function projector(plot,solid,createScene=loadScene,compact=false,report){
  // Leave the HTML prompt behind this transparent layer until 1976.
  // WebKit can present the transferred surface before its first pixels.
  // Every completed 2D frame paints its entire background.
  const ctx=plot.getContext('2d',{desynchronized:true})
  let width,height,draw,glass,current,geometry,preview
  function resize(w,h){
    width=w;height=h;current=geometry=preview=null
  }
  function prepare(t){
    if(t>=prepareAt.polygons&&!glass&&solid){
      glass=createScene(solid,compact,report).then(scene=>{
        // Allocate and present the first wireframe behind the raster.
        // A newly mounted WebGL surface can otherwise flash a blank
        // backing store before the first draw reaches the compositor.
        if(t<eras[3].at){
          scene.resize(width,height,3)
          scene.draw(3,eras[3].at,travel(eras[3].at))
          geometry=3
          preview=transfer()
        }
        return scene
      })
    }
    return glass
  }
  async function render(t,seconds,rehearse=false){
    const index=chapter(t),change=current!==index
    const motion=travel(seconds)
    if(index>=3&&solid){
      const scene=await prepare(t)
      if(rehearse&&index>=5)await scene.packing
      if(geometry!==index){
        preview=null
        scene.resize(width,height,index)
        geometry=index
      }
      scene.draw(index,t,motion)
    }else{
      if(change){
        const aspect=width/height
        const h=index<1?height:Math.round((index===1?1:2)*rasterHeight(aspect))
        plot.width=Math.round(h*aspect)
        plot.height=h
        draw=index<0?terminal:index===0?phosphor:raster(plot.width,h,index===1)
      }
      // The vector plotter finishes the car before the sprite cut.
      draw(ctx,index===0?14*(t-boot)/(eras[1].at-boot):t,motion)
    }
    current=index
    return index>=3&&solid?solid:plot
  }
  // A normal cut can uncover the wireframe already behind the raster.
  // Seeks and resized buffers must wait for their own pixels.
  function presented(canvas,hold){
    if(!hold&&canvas===solid&&preview)return preview
    return transfer()
  }
  return {render,resize,prepare,presented,dispose(){return glass?.then(scene=>scene.dispose(),()=>{})}}
}
