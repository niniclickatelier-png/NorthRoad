// Measure the packed car in a neutral studio. No game camera, rack,
// driver or road camber. The orthographic views share the same scale.
import {chromium} from 'playwright'
import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import profiles from './profiles.json' with {type:'json'}

const out=process.argv[2]||'.cache/coach/views'
const model=process.argv[3]||'public/models/targa.glb'
const frames=process.argv[4]?JSON.parse(await fs.readFile(process.argv[4],'utf8')):[
  {name:'side',eye:[-8,.66,.07],w:1840,h:720},
  {name:'front',eye:[0,.66,-8],w:840,h:720},
  {name:'rear',eye:[0,.66,8],w:840,h:720},
  {name:'top',eye:[0,8,.07],up:[1,0,0],w:1840,h:800},
  {name:'nose',eye:[-5.5,1.53,-6.8],w:1672,h:874,fov:14.6},
  {name:'tail',eye:[-5.5,1.53,6.94],w:1672,h:874,fov:14.6}
]
// Fit no parameters here. Both cars must use the same camera, image size
// and observations. Measure from the top for profiles and from both
// sides for head-on views, omitting samples obscured by the mirror.
async function score(frame,mask){
  const {w,h,profile,name}=frame
  const alpha=await sharp(mask).greyscale().raw().toBuffer()
  function edge(line,which){
    const top=which==='top',step=which==='right'?-1:1
    const n=top?h:w
    for(let i=step===1?0:n-1;i>=0&&i<n;i+=step){
      const opacity=alpha[top?i*w+line:line*w+i]
      if(opacity>128)return i+step*(.5-opacity/255)
    }
    throw new Error('No silhouette in '+name+' at '+which+' sample '+line)
  }
  const offsets=[]
  function sample(at,expected,which){
    if(expected===null)return
    const k=Math.floor(at),t=at-k
    offsets.push((1-t)*edge(k,which)+t*edge(k+1,which)-expected)
  }
  for(const [at,a,b] of profiles[profile]){
    if(b===undefined)sample(at,a,'top')
    else{
      sample(at,a,'left')
      sample(at,b,'right')
    }
  }
  const mean=offsets.reduce((a,b)=>a+Math.abs(b),0)/offsets.length
  const rms=Math.sqrt(offsets.reduce((a,b)=>a+b*b,0)/offsets.length)
  console.log(name,offsets.length+' samples',mean.toFixed(2)+' px mean absolute error',rms.toFixed(2)+' px RMS')
}

await fs.mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
try{
  // Resolve every module and the mesh locally, with no running server.
  const page=await browser.newPage()
  const root=path.resolve('node_modules/three')+path.sep
  const base='http://localhost/'
  const html='<link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>'
  await page.route('**/*',route=>{
    const url=route.request().url()
    if(!url.startsWith(base))return route.abort()
    const name=url.slice(base.length)
    if(!name)return route.fulfill({body:html,contentType:'text/html'})
    if(name==='targa.glb')return route.fulfill({path:model})
    const file=path.resolve(root,name)
    if(!file.startsWith(root)||!file.endsWith('.js'))return route.abort()
    return route.fulfill({path:file,contentType:'application/javascript'})
  })
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.goto(base)
  await page.evaluate(async ()=>{
    const T=await import('three')
    const {GLTFLoader}=await import('/examples/jsm/loaders/GLTFLoader.js')
    const {MeshoptDecoder}=await import('/examples/jsm/libs/meshopt_decoder.module.js')
    const {RoomEnvironment}=await import('/examples/jsm/environments/RoomEnvironment.js')
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const scene=new T.Scene()
    scene.add((await loader.loadAsync('/targa.glb')).scene)
    const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=.92
    const env=new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(),.023)
    scene.environment=env.texture
    scene.environmentIntensity=.66
    scene.environmentRotation.y=.45
    const palette={
      ivory:[0xe5dfd3,.285,.06],steel:[0xa9a7a0,.36,.76],
      rubber:[0x191818,.67],wood:[0x83442c,.39],shut:[0x291c14,.65],
      rim:[0xc6c1b6,.26,.82],chrome:[0xe3e1df,.142,1],mirror:[0xffffff,.08,1],
      grilleSilver:[0xb9b5ac,.28,.91],enamel:[0x181818,.35,.22],
      leather:[0x272421,.58],hide:[0x342e27,.8],top:[0x242325,.56],
      amber:[0xd56712,.28,.26],ruby:[0x9e1010,.23,.21],prism:[0xc6c0b3,.2,.45],
      badge:[0x79512a,.35,.48],reflector:[0x9d110b,.24],disc:[0x504942,.45,.61],
      tyre:[0x191817,.73],sidewall:[0x1e1c1a,.81],tread:[0x202020,.77],
      windows:[0x7799a5,.117,.32,.39],headlamp:[0xe0e4e5,.34,.23,.36],
      bowl:[0xbcc2c1,.29,.76],bulb:[0xffeed4,.1,.34]
    }
    scene.traverse(obj=>{
      if(!obj.isMesh)return
      const name=obj.material.name
      const [color,roughness,metalness=0,opacity=1]=palette[name]||[0x151414,.59]
      const glass=opacity<1
      const material=new T.MeshStandardMaterial({
        color,roughness,metalness,opacity,transparent:glass,depthWrite:!glass,
        side:glass?T.DoubleSide:T.FrontSide
      })
      // Vertex RGB carries different visibility terms in the game.
      // Use neutral occlusion so the test finish reveals each curve.
      const ao=obj.geometry.attributes.color
      if(ao&&!glass){
        const occ=new Float32Array(ao.count*3)
        for(let i=0;i<ao.count;i++){
          const v=.23+.41*ao.getX(i)+.36*ao.getZ(i)
          occ.fill(v,3*i,3*i+3)
        }
        obj.geometry.setAttribute('color',new T.BufferAttribute(occ,3))
        material.vertexColors=true
      }
      obj.material=material
    })
    const key=new T.DirectionalLight(0xfffaf1,1.37)
    key.position.set(-4,5,-3)
    scene.add(key,new T.HemisphereLight(0xe1ecff,0xb0a696,.63))
    window.renderView=({eye,up=[0,1,0],name,w,h,fov,aim=[0,.66,.07],matrix,shift=0,scale=400,open=false})=>{
      const cam=fov?new T.PerspectiveCamera(fov,w/h,.02,100):
        new T.OrthographicCamera(-w/(2*scale),w/(2*scale),h/(2*scale),-h/(2*scale),.02,100)
      if(shift)cam.setViewOffset(w,h,-shift,0,w,h)
      if(matrix){
        cam.matrixAutoUpdate=false
        cam.matrix.fromArray(matrix)
        cam.updateMatrixWorld(true)
      }else{
        cam.position.fromArray(eye)
        cam.up.fromArray(up)
        cam.lookAt(...aim)
      }
      scene.getObjectByName('panel').visible=!open
      renderer.setSize(w*2,h*2,false)
      renderer.render(scene,cam)
      return renderer.domElement.toDataURL().split(',')[1]
    }
  })
  for(const frame of frames){
    if(!/^[\w-]+$/.test(frame.name))throw new Error('Invalid frame name')
    const data=await page.evaluate(f=>window.renderView(f),frame)
    if(errors.length)throw new Error(errors.join('\n'))
    const img=sharp(Buffer.from(data,'base64')).resize(frame.w,frame.h)
    const file=path.join(out,frame.name)
    const alpha=await img.clone().resize(32).extractChannel('alpha').raw().toBuffer()
    if(!alpha.some(value=>value>128))throw new Error('No visible body in '+file)
    const mask=await img.clone().extractChannel('alpha').png().toBuffer()
    await fs.writeFile(file+'-mask.png',mask)
    if(frame.profile)await score(frame,mask)
    await img.flatten({background:'#687276'}).jpeg({quality:97,chromaSubsampling:'4:4:4'}).toFile(file+'.jpg')
    console.log(file)
  }
}finally{await browser.close()}
