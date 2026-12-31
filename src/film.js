import {exposure,optics,pupilSample} from './optics.js'
import {contactPass} from './contact.js'
import * as T from 'three/webgpu'
import {texture,vec4,float,uv,uniform} from 'three/tsl'
import {prepare} from './world.js'
import {develop,screen,target,halton,sunSample} from './develop.js'
import {frameCar} from './lens.js'
import {LANE} from './route.js'

export async function cinema(canvas,width,height){
  const world=await prepare(canvas,width,height)
  const {scene,camera,renderer}=world
  const hdr=target(width,height,true),composite=target(width,height)
  hdr.depthTexture=new T.DepthTexture(width,height,T.FloatType)
  const contact=contactPass(renderer).create(hdr)
  const weight=uniform(1)
  const summation=screen(vec4(texture(contact.texture,uv()).rgb.mul(weight),1))
  Object.assign(summation.material,{blending:T.AdditiveBlending,transparent:true})
  const developFilm=develop(composite.texture,width,height)
  async function expose({s=305,n=32,shot={},color=0,open=false,speed=18,offset=LANE,wheel=0,rpm,brake=0,lamps}={}){
    const start=performance.now()
    await world.stream(s)
    const state={s,offset,speed,color,open,wheel,rpm,brake,lamps,cockpit:!!shot.cockpit}
    world.update(state,s/18)
    frameCar(camera,state,shot)
    world.reflect()
    world.reflect()
    world.auto.dash.reflect(renderer,scene)
    world.reflection.draw(camera)
    const lens=optics(shot,width/height)
    weight.value=1/n
    for(let i=1;i<=n;i++){
      const moment=n===1?0:((i-.5)/n-.5)*exposure
      state.s=s+speed*moment
      world.update(state,s/18+moment,sunSample(i))
      frameCar(camera,state,shot)
      if(n!==1)pupilSample(camera,lens,width,height,i-1,n,halton(i,2)-.5,halton(i,3)-.5)
      renderer.setRenderTarget(hdr)
      renderer.render(scene,camera)
      contact.draw(camera,i)
      camera.clearViewOffset()
      renderer.setRenderTarget(composite)
      renderer.autoClear=i===1
      summation.render(renderer)
      renderer.autoClear=true
      if(i%4===0)await renderer.backend.device.queue.onSubmittedWorkDone()
    }
    developFilm.show(renderer)
    const url=canvas.toDataURL('image/png')
    await renderer.backend.device.queue.onSubmittedWorkDone()
    console.log('Recorded',n,'exposures,',Math.round(performance.now()-start),'ms, sun casters',world.sun.stats.draws,Math.round(world.sun.stats.triangles/1000)+'k')
    return url
  }
  return {world,expose,developFilm}
}
