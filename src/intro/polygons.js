import {centre,right,up,axis,focus,dice,roll} from './bend.js'
import {eras} from './timeline.js'
import {assembly,stride,normalize,cross} from './mesh.js'
import {bitmap} from './sprite.js'
import {landscape,movingVerge,waterHeight} from './valley.js'
import {targa} from './targa.js'
import * as shader from './arcade-shaders.js'

function noise(size){
  const pixels=new Uint8Array(size*size*4)
  const heights=new Float32Array(size*size)
  const at=(x,y)=>roll(x,size)+roll(y,size)*size
  const grid=Uint8Array.from({length:size*size},(_,i)=>Math.floor(dice(i)*255))
  function value(x,y,n){
    const i=Math.floor(x/n),j=Math.floor(y/n)
    const s=t=>t*t*(3-2*t)
    const u=s(x/n-i),v=s(y/n-j)
    const get=(i,j)=>grid[at(roll(i,size/n),roll(j,size/n))]
    return ((1-u)*get(i,j)+u*get(i+1,j))*(1-v)+((1-u)*get(i,j+1)+u*get(i+1,j+1))*v
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const p=at(x,y)
    const h=value(x,y,4)*.27+grid[p]*.45+value(x,y,16)*.28
    heights[p]=h
    pixels[4*p]=h
    pixels[4*p+1]=value(x,y,16)*.57+value(x,y,8)*.26+value(x,y,2)*.17
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const p=at(x,y)
    pixels[p*4+2]=128+(heights[at(x+1,y)]-heights[at(x-1,y)])*.49
    pixels[p*4+3]=128+(heights[at(x,y+1)]-heights[at(x,y-1)])*.49
  }
  return pixels
}

const xyz=(x,y,z)=>new Float32Array([x[0],y[0],z[0],x[1],y[1],z[1],x[2],y[2],z[2]])
const eye=xyz(right,up,axis)
const reflect=([x,y,z])=>[x,-y,z]
const lakeEye=xyz(reflect(right),reflect(up),reflect(axis))
const lakeOrigin=[centre[0],2*waterHeight-centre[1],centre[2]]
const dome=[
  [[0,0,-1],[0,-1,0],[1,0,0]],[[0,0,1],[0,-1,0],[-1,0,0]],
  [[1,0,0],[0,0,1],[0,1,0]],[[1,0,0],[0,0,-1],[0,-1,0]],
  [[1,0,0],[0,-1,0],[0,0,1]],[[-1,0,0],[0,-1,0],[0,0,-1]]
].map(q=>xyz(...q))
export async function polygons(canvas,compact=false,report){
  // These files share the link with the main loader. Report their
  // contribution to throughput, without making them a barrier to Skip.
  let loaded=0,transferred=0,last=0
  const load=url=>new Promise(resolve=>{
    const xhr=new XMLHttpRequest()
    xhr.open('GET',url)
    xhr.responseType='arraybuffer'
    let seen=0
    function count(bytes,finished=false){
      const now=performance.now()
      const cached=finished&&!seen&&performance.getEntriesByName(url.href).pop()?.transferSize===0
      loaded+=bytes-seen
      if(!cached)transferred+=bytes-seen
      seen=bytes
      if(finished||now-last>=100){
        report?.({loaded,transferred})
        last=now
      }
    }
    xhr.onprogress=e=>{if(e.loaded<e.total||!e.lengthComputable)count(e.loaded)}
    xhr.onloadend=()=>{
      const data=xhr.status===200?xhr.response:null
      if(data)count(data.byteLength,true)
      resolve(data)
    }
    xhr.send()
  })
  // The first two generations of polygons have no network dependency.
  // A slow optional survey must never delay the wireframe flash.
  let data,terrain,packed=false,disposed=false
  const uploads=[]
  function sheet(url,small){
    const item={loaded:false}
    uploads.push(item)
    item.ready=load(url).then(bytes=>bytes&&
      createImageBitmap(new Blob([bytes],{type:'image/jpeg'}),{colorSpaceConversion:'none',...compact&&small}))
      .then(image=>{if(disposed)image?.close();else item.image=image}).catch(()=>{})
    return item
  }
  const chart=sheet(new URL('./firn.jpg',import.meta.url),{resizeWidth:960,resizeHeight:704})
  const shoots=sheet(new URL('./shoots.jpg',import.meta.url))
  const slate=sheet(new URL('./slate.jpg',import.meta.url))
  const packing=Promise.all([
    load(new URL('./touring.bin',import.meta.url)).then(bytes=>{data=bytes}),
    load(new URL('./divide.bin',import.meta.url)).then(bytes=>{terrain=bytes}),
    ...uploads.map(v=>v.ready)
  ]).then(()=>{packed=true})
  const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,depth:true,powerPreference:'low-power'})
  if(!gl)throw Error('WebGL 2 is unavailable on the loading canvas')
  const {
    ARRAY_BUFFER,STATIC_DRAW,DYNAMIC_DRAW,TRIANGLES,FLOAT,UNSIGNED_BYTE,UNSIGNED_INT,RGBA,RGBA8,TEXTURE_2D:T,TEXTURE_CUBE_MAP:CUBE,
    LINEAR,NEAREST,CLAMP_TO_EDGE:CLAMP,TEXTURE_MIN_FILTER:MIN,TEXTURE_MAG_FILTER:MAG,TEXTURE_WRAP_S:S,TEXTURE_WRAP_T:V,
    FRAMEBUFFER:F,COLOR_ATTACHMENT0:RGB,DEPTH_ATTACHMENT:Z,DEPTH_COMPONENT24:Z24,DEPTH_COMPONENT:DEPTH
  }=gl
  const release=[]
  function own(name){
    const item=gl['create'+name]()
    release.push(()=>gl['delete'+name](item))
    return item
  }
  function program(vertex,fragment){
    const p=own('Program')
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const s=gl.createShader(type)
      gl.shaderSource(s,source)
      gl.compileShader(s)
      gl.attachShader(p,s)
      gl.deleteShader(s)
    }
    gl.linkProgram(p)
    return p
  }
  const main=program(shader.shape,shader.material)
  const heaven=program(shader.plane,shader.sky)
  const depth=program(shader.cast,shader.depth)
  const post=program(shader.plane,shader.print)

  const locations=new Map()
  let programInUse
  function use(p){
    programInUse=p
    gl.useProgram(p)
  }
  const uniform=k=>{
    const table=locations.get(programInUse)
    return table[k]??(table[k]=gl.getUniformLocation(programInUse,k))
  }
  function batch(group,usage=STATIC_DRAW){
    const vao=own('VertexArray')
    gl.bindVertexArray(vao)
    const vbo=own('Buffer')
    gl.bindBuffer(ARRAY_BUFFER,vbo)
    let offset=0,vertices=0,k=0
    for(const n of [3,3,3,1,2]){
      gl.enableVertexAttribArray(k)
      gl.vertexAttribPointer(k++,n,FLOAT,false,4*stride,4*offset)
      offset+=n
    }
    const indices=usage===DYNAMIC_DRAW?own('Buffer'):null
    if(indices){
      gl.bindBuffer(ARRAY_BUFFER,indices)
      gl.enableVertexAttribArray(5)
      gl.vertexAttribPointer(5,1,gl.UNSIGNED_SHORT,false,0,0)
    }
    gl.bindVertexArray(null)
    const upload=(b,ids)=>{
      vertices=b.triangles*3
      gl.bindBuffer(ARRAY_BUFFER,vbo)
      gl.bufferData(ARRAY_BUFFER,b.bytes(),usage)
      if(indices){
        gl.bindBuffer(ARRAY_BUFFER,indices)
        gl.bufferData(ARRAY_BUFFER,ids,usage)
      }
    }
    if(group)upload(group)
    return {upload,dispose(){
      gl.deleteVertexArray(vao)
      gl.deleteBuffer(vbo)
    },draw(){
      gl.bindVertexArray(vao)
      gl.drawArrays(TRIANGLES,0,vertices)
    }}
  }
  const passingBy=batch(null,DYNAMIC_DRAW)
  const verge=movingVerge(),shifts=texture()
  gl.texParameteri(T,MIN,NEAREST)
  gl.texParameteri(T,MAG,NEAREST)
  gl.texStorage2D(T,1,gl.RGBA32F,verge.shifts.length/4,1)
  const locationsByEra=new Map()
  function texture(target=T,edge=CLAMP){
    const map=own('Texture')
    gl.bindTexture(target,map)
    gl.texParameteri(target,MIN,LINEAR);gl.texParameteri(target,MAG,LINEAR)
    gl.texParameteri(target,S,edge);gl.texParameteri(target,V,edge)
    return map
  }
  function storage(t,w,h,z=false){
    gl.bindTexture(T,t)
    gl.texImage2D(T,0,z?Z24:RGBA8,w,h,0,z?DEPTH:RGBA,z?UNSIGNED_INT:UNSIGNED_BYTE,null)
    if(z){
      gl.texParameteri(T,MIN,NEAREST)
      gl.texParameteri(T,MAG,NEAREST)
    }
  }
  function target(rgb,depth){
    const frame=own('Framebuffer')
    gl.bindFramebuffer(F,frame)
    if(rgb)gl.framebufferTexture2D(F,RGB,T,rgb,0)
    else{gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE)}
    if(depth)gl.framebufferTexture2D(F,Z,T,depth,0)
    return frame
  }
  const plate=bitmap(96,32),c=plate.getContext('2d')
  c.fillStyle='#181927'
  c.fillRect(0,0,96,32)
  c.translate(48,16);c.scale(1,-1)
  c.strokeStyle=c.fillStyle='#f8eac4';c.lineWidth=2
  c.strokeRect(-47,-15,94,30)
  c.font='bold 21px monospace';c.textAlign='center'
  c.fillText('LW1969',0,7)
  const tag=texture()
  gl.texImage2D(T,0,RGBA,RGBA,UNSIGNED_BYTE,plate)
  const grain=texture(T,gl.REPEAT)
  gl.texImage2D(T,0,RGBA,128,128,0,RGBA,UNSIGNED_BYTE,noise(128))
  gl.generateMipmap(T)
  const photo=texture(),zPlane=texture(),picture=target(photo,zPlane)
  const lake=texture(),bed=texture(),mirror=target(lake,bed)
  storage(lake,1,1)
  const shadow=texture(),shadowSize=compact?768:1536
  storage(shadow,shadowSize,shadowSize,true)
  gl.texParameteri(T,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE)
  gl.texParameteri(T,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL)
  gl.texParameteri(T,MIN,LINEAR);gl.texParameteri(T,MAG,LINEAR)
  const sunPass=target(null,shadow)
  const reflections=texture(CUBE),cubeSize=compact?128:256
  const lakeWidth=compact?384:768,lakeHeight=compact?256:512
  for(let i=0;i<6;i++)gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,RGBA,cubeSize,cubeSize,0,RGBA,UNSIGNED_BYTE,null)
  const probe=own('Framebuffer')
  gl.bindFramebuffer(F,probe)
  const cubeDepth=own('Renderbuffer')
  gl.bindRenderbuffer(gl.RENDERBUFFER,cubeDepth)
  gl.renderbufferStorage(gl.RENDERBUFFER,Z24,cubeSize,cubeSize)
  gl.framebufferRenderbuffer(F,Z,gl.RENDERBUFFER,cubeDepth)
  gl.bindFramebuffer(F,null)
  const empty=texture(CUBE)
  for(let i=0;i<6;i++)gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,RGBA,1,1,0,RGBA,UNSIGNED_BYTE,new Uint8Array([96,140,210,255]))
  for(const item of uploads){
    item.map=texture(T,item===slate?gl.REPEAT:CLAMP)
    gl.texImage2D(T,0,RGBA,1,1,0,RGBA,UNSIGNED_BYTE,new Uint8Array([128,128,128,255]))
  }
  for(const p of [main,heaven,depth,post]){
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)){
      const errs=gl.getAttachedShaders(p).map(s=>gl.getShaderInfoLog(s)).join(' ')
      throw Error(gl.getProgramInfoLog(p)+' '+errs)
    }
    locations.set(p,{})
  }
  function* build(era){
    const valley=batch(yield* landscape(era,terrain))
    yield
    const car=batch(yield* targa(era,data))
    return {valley,car}
  }
  function meshes(era){
    if(!locationsByEra.has(era))locationsByEra.set(era,assembly(build(era)))
    return locationsByEra.get(era)
  }
  meshes(3).finish()
  let w,h,record,sun,lightFrame,skyFor
  function resize(width,height,index){
    // These are the raster heights of the original machines. The user's
    // aspect ratio is retained, even on a tall phone.
    const aspect=width/height
    const raster=[0,0,0,504,270,530,1080][index]
    const scale=Math.sqrt(Math.max(1,1.28/aspect))
    h=canvas.height=Math.min(height,Math.round(scale*raster))
    w=canvas.width=Math.round(h*aspect)
    gl.activeTexture(gl.TEXTURE0)
    storage(photo,w,h)
    storage(zPlane,w,h,true)
    if(record&&record.index!==index){
      record.valley.dispose()
      record.car.dispose()
      locationsByEra.delete(record.index)
    }
    record=meshes(index).finish()
    record.index=index
    if(index===6){
      storage(lake,lakeWidth,lakeHeight)
      storage(bed,lakeWidth,lakeHeight,true)
      skyFor=null
    }
    if(index>=5)for(const item of uploads){
      if(!item.image)continue
      gl.bindTexture(T,item.map)
      gl.texImage2D(T,0,RGBA,RGBA,UNSIGNED_BYTE,item.image)
      gl.generateMipmap(T)
      gl.texParameteri(T,MIN,gl.LINEAR_MIPMAP_LINEAR)
      item.image.close()
      item.image=null
      item.loaded=true
    }
    gl.bindTexture(T,grain)
    gl.texParameteri(T,MIN,index===4?gl.NEAREST_MIPMAP_NEAREST:gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(T,MAG,index===4?NEAREST:LINEAR)
  }
  function image(slot,name,map,target=T){
    gl.activeTexture(gl.TEXTURE0+slot)
    gl.bindTexture(target,map)
    gl.uniform1i(uniform(name),slot)
  }
  function screen(){
    gl.bindVertexArray(null)
    gl.drawArrays(TRIANGLES,0,3)
  }
  function draw(index,t,motion){
    if(gl.isContextLost())throw Error('Loading graphics disconnected')
    const time=2*(t-eras[index].at)
    sun=normalize([.77+.036*sinTime(t),.84,-.63])
    const horizontal=normalize(cross([0,1,0],sun))
    lightFrame=xyz(horizontal,cross(sun,horizontal),sun)
    verge.update(index,motion,shoots.loaded,passingBy.upload)
    gl.activeTexture(gl.TEXTURE0+8)
    gl.bindTexture(T,shifts)
    gl.texSubImage2D(T,0,0,0,verge.shifts.length/4,1,RGBA,FLOAT,verge.shifts)
    function bind(p,rotation=eye,optics=[2*focus(w/h)*h/w,2*focus(w/h)],pos=centre,inside=false,planar=false){
      use(p)
      gl.uniform1i(uniform('era'),index)
      gl.uniform1f(uniform('phase'),time)
      gl.uniform2f(uniform('resolution'),w,h)
      gl.uniform1f(uniform('distanceRun'),motion)
      gl.uniform3fv(uniform('sun'),sun)
      gl.uniform3fv(uniform('origin'),pos)
      gl.uniformMatrix3fv(uniform('eye'),false,rotation)
      gl.uniformMatrix3fv(uniform('lightFrame'),false,lightFrame)
      gl.uniform2fv(uniform('optics'),optics)
      if(p===main){
        image(0,'relief',grain)
        image(1,'environment',inside?empty:reflections,CUBE)
        image(2,'shadowMap',shadow)
        image(3,'numberPlate',tag)
        image(4,'survey',chart.map)
        image(5,'stoneBed',slate.map)
        image(7,'mountainReflection',planar?tag:lake)
        gl.uniform1i(uniform('planar'),planar?1:0)
        gl.uniform1i(uniform('mapped'),chart.loaded?1:0)
      }
      if(p===main||p===depth){
        image(6,'shoots',shoots.map)
        gl.uniform1i(uniform('shifts'),8)
      }
    }
    function expose(i=-1){
      const inside=i>=0
      const lens=p=>inside?bind(p,dome[i],[1,1],[0,1.1,0],true):bind(p)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.disable(gl.DEPTH_TEST)
      lens(heaven)
      screen()
      gl.enable(gl.DEPTH_TEST)
      lens(main)
      record.valley.draw()
      passingBy.draw()
      if(!inside)record.car.draw()
    }
    if(index===6){
      gl.bindFramebuffer(F,sunPass)
      gl.enable(gl.DEPTH_TEST)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.viewport(0,0,shadowSize,shadowSize)
      bind(depth)
      passingBy.draw()
      record.car.draw()
    }
    if(index===6&&skyFor!==index){
      // The ridges are static in this era. Mirror the real lens about
      // the lake plane once and perturb that image with moving normals.
      gl.bindFramebuffer(F,mirror)
      gl.viewport(0,0,lakeWidth,lakeHeight)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.disable(gl.DEPTH_TEST)
      bind(heaven,lakeEye,undefined,lakeOrigin,true,true)
      screen()
      gl.enable(gl.DEPTH_TEST)
      bind(main,lakeEye,undefined,lakeOrigin,true,true)
      record.valley.draw()
    }
    if(index>=5&&skyFor!==index){
      gl.bindFramebuffer(F,probe)
      gl.viewport(0,0,cubeSize,cubeSize)
      for(let i=0;i<6;i++){
        gl.framebufferTexture2D(F,RGB,gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,reflections,0)
        expose(i)
      }
      gl.bindTexture(CUBE,reflections)
      gl.generateMipmap(CUBE)
      gl.texParameteri(CUBE,MIN,gl.LINEAR_MIPMAP_LINEAR)
      skyFor=index
    }
    gl.viewport(0,0,w,h)
    gl.bindFramebuffer(F,index>=5?picture:null)
    expose()
    if(index>=5){
      gl.disable(gl.DEPTH_TEST)
      gl.bindFramebuffer(F,null)
      bind(post)
      image(0,'negative',photo)
      image(1,'filmDepth',zPlane)
      screen()
    }
    // The detailed surveys and body unpack over about two seconds.
    // Only stage once the optional files have arrived or fallen back.
    if(packed&&index>=4&&index<6&&time>3)meshes(index+1).step()
  }
  return {resize,draw,packing,dispose(){
    disposed=true
    for(const item of uploads)item.image?.close()
    for(const dispose of release.reverse())dispose()
    release.length=0
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }}
}
const sinTime=t=>Math.sin(.21*t)
