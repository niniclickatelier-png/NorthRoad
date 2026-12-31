import * as T from 'three/webgpu'
import {texture,sampler,uniform,uv,vec2,vec4,wgslFn} from 'three/tsl'
import {screen} from '../develop.js'
import {inks,rasterHeight} from '../intro/inks.js'

// Reuse the motion attachment's depth, car and water tags. Each plane
// gets its own small ramp, the way the sprite board allocates colours
// per tile. A global nearest-colour filter would turn the seal, body
// and mountains the same grey. Work at native cartridge resolution.
const palette=name=>'vec3f('+inks[name].slice(1).match(/../g).map(s=>parseInt(s,16)+'.').join(',')+')/255.'
const code=`
fn cartridge(image:texture_2d<f32>, linear:sampler, path:texture_2d<f32>, st:vec2f, grid:vec2f, sky:vec3f, ev:f32) -> vec3f {
  let size=vec2f(textureDimensions(path));
  let tag=textureLoad(path,vec2i(st*size),0).zw;
  let pixel=vec2u(st*grid);
  let p=.34/grid;
  let edge=p*vec2f(1.,-1.);
  let a=textureSampleLevel(image,linear,st,0.).rgb;
  let b=textureSampleLevel(image,linear,st+p,0.).rgb;
  let c=textureSampleLevel(image,linear,st-p,0.).rgb;
  let d=textureSampleLevel(image,linear,st+edge,0.).rgb;
  let e=textureSampleLevel(image,linear,st-edge,0.).rgb;
  let color=(a*.32+(b+c+d+e)*.17)*ev;
  let lum=vec3f(.25,.65,.10);
  let y=dot(color,lum);
  let tone=sqrt(y/(.57+y));
  let value=color/max(.001,y);
  let dash=dot(vec3f(st-.5,1.),sky);
  let row=f32((pixel.x^pixel.y)&1u)-.5;
  let v=tone+.027*row;
  if (tag.x<0. || tag.y< -.9) {
    // Ink the moving silhouette against the road one pixel in. The
    // windows and rear-view mirrors keep the scenery behind them.
    let side=vec2f(1.,0.)/grid;
    let up=vec2f(0.,1.)/grid;
    if(tag.x< -8. && (textureLoad(path,vec2i((st+side)*size),0).z>0. ||
        textureLoad(path,vec2i((st-side)*size),0).z>0. ||
        textureLoad(path,vec2i((st+up)*size),0).z>0. ||
        textureLoad(path,vec2i((st-up)*size),0).z>0.)){return $night;}
    if (tag.y==.5) {return $red;}
    if (tag.y==.625) {return $orange;}
    // The two solid colours get their own three inks on the extra dial.
    if (tag.y==.8125 || tag.y==.875) {
      let ruby=tag.y==.8125;
      if(v<.185){return select(vec3f(.22,.13,.37),vec3f(.53,.09,.29),ruby);}
      if(v<.52){return select(vec3f(.47,.31,.71),vec3f(.89,.12,.52),ruby);}
      return select(vec3f(.73,.64,.98),vec3f(1.,.57,.81),ruby);
    }
    if (tag.y==.75) {
      if (v<.139){return $steel;}
      if (v<.293){return $chrome;}
      return select($ivory,$white,v>.716);
    }
    if (y<.007) {return $night;}
    if (value.r>1.92 && value.b<.8) {return select($red,$orange,value.g>.68);}
    if (value.r>1.23 && value.b<.83) {
      if(v<.136){return $navy;}
      if(v<.37){return $case;}
      return select($orange,$gold,v>.59);
    }
    if (v<.184) {return $navy;}
    if (v<.297) {return $steel;}
    if (v<.414 || (value.b>1.28 && v<.63)) {return $chrome;}
    return select($ivory,$white,v>.794);
  }
  if (tag.y>1.5) {
    let wave=f32((pixel.y*37u+pixel.x/6u)%19u)*.004;
    if (tone+wave>.936) {return $paper;}
    return select($lake,$ice,tone+wave>.839);
  }
  if (tag.y>1.023) {
    let peak=dot(max(a,max(max(b,c),max(d,e))),lum)*ev;
    if (tone>.695 || (tag.x>25. && peak>.46 && peak>y*1.55)) {return $paper;}
    if (v<.18) {return $night;}
    if (tone<.31) {return $navy;}
    return $tar;
  }
  if (tag.x>19500.) {
    if(value.b<1.17 && v>.74){return $paper;}
    if(dash<.072){return $ice;}
    return select($sky,$air,dash<.14);
  }
  if (tag.x>490. || (tag.x>86. && value.b>1.04)) {
    if(v>.776){return $paper;}
    if(v>.676){return $ice;}
    if(v>.59){return $air;}
    if(v>.493){return $peak;}
    if(v>.405){return $moraine;}
    if(v>.285){return $ridge;}
    return $near;
  }
  if(v>.74){return $paper;}
  if(value.r>1.81){return $red;}
  if(v<.17){return $deep;}
  if(value.b>.91){
    if(v>.56){return $chrome;}
    return select($near,$shade,v>.28);
  }
  if (value.r>1.34) {return select($ochre,$stone,v>.48);}
  if (v<.325) {return $pine;}
  if (tone>.59) {return $sprig;}
  return select($field,$grass,v>.459);
}`
const map=wgslFn(code.replace(/\$(\w+)/g,(_,name)=>palette(name)))

export function arcadeDisplay(image,w,h,meter,motion){
  const rows=Math.round(rasterHeight(w/h)),columns=Math.round(w/h*rows)
  const tiles=new T.RenderTarget(columns,rows,{minFilter:T.NearestFilter,
    magFilter:T.NearestFilter,depthBuffer:false,generateMipmaps:false})
  const src=texture(image),path=texture(motion),sky=uniform(new T.Vector3())
  const shade=screen(vec4(map(src,sampler(src),path,uv(),vec2(columns,rows),sky,texture(meter,vec2(.5)).x),1))
  const blit=screen(texture(tiles.texture))
  return {
    show(renderer,camera,motion){
      path.value=motion
      const m=camera.matrixWorld.elements,k=2*Math.tan(camera.fov*Math.PI/360)
      sky.value.set(k*m[1]*camera.aspect,-k*m[5],-m[9])
      renderer.setRenderTarget(tiles)
      shade.render(renderer)
      renderer.setRenderTarget(null)
      blit.render(renderer)
    },
    dispose(){
      shade.material.dispose()
      blit.material.dispose()
      tiles.dispose()
    }
  }
}
