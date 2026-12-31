// Prepare the pine bark and litter surveys for the two existing atlases.
// 2K CC0 scans from Poly Haven. The original RGB is in sRGB. Normals
// and occlusion are linear. Bake a scalar albedo and retain relief.
import {mkdir,access} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import sharp from 'sharp'

async function survey(name,size){
  const root='.cache/timber'
  await mkdir(root,{recursive:true})
  const maps=await Promise.all(['diff','nor_gl','ao'].map(async kind=>{
    const file=root+'/'+name+'_'+kind+'.jpg'
    try{await access(file)}catch{
      const link='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/'+name+'/'+name+'_'+kind+'_2k.jpg'
      execFileSync('curl',['--retry','3','-fLsS',link,'-o',file])
    }
    return sharp(file).toColourspace('srgb').removeAlpha().resize(size,size).raw().toBuffer()
  }))
  const [rgb,n,ao]=maps
  const base=new Float32Array(size*size)
  let mean=0,ss=0
  for(let i=0;i<size*size;i++){
    const t=i*3
    const tone=(.27*rgb[t]+.61*rgb[t+1]+.12*rgb[t+2])/255
    const value=tone*(.423+.577*ao[t]/255)
    base[i]=value
    mean+=value
    ss+=value*value
  }
  mean/=base.length
  const sd=Math.sqrt(ss/base.length-mean*mean)
  for(let i=0;i<base.length;i++)base[i]=(base[i]-mean)/sd
  return {base,n}
}
const q=x=>Math.min(251,Math.max(6,Math.round(x)))

// The bark cell uses the same intensity channel as the branch clusters.
// Unpack x and y in the azimuth/vertical tangent frame at render time.
export async function pineBark(size){
  const {base,n}=await survey('pine_bark',size)
  const out=Buffer.alloc(size*size*3)
  for(let i=0;i<base.length;i++){
    out[i*3]=n[i*3]
    out[i*3+1]=q(114+base[i]*37.4)
    out[i*3+2]=n[i*3+1]
  }
  return sharp(out,{raw:{width:size,height:size,channels:3}}).png().toBuffer()
}

// The alpha of the tussock survey was unused. Resolve the scattered twigs
// and moss here, leaving RGB and its world projection intact. Store a
// little micro-occlusion on the shaded side of individual needles.
export async function forestFloor(size){
  const {base,n}=await survey('forrest_ground_01',size)
  const out=Buffer.alloc(size*size)
  for(let i=0;i<base.length;i++){
    const cavity=1-n[i*3+2]/255
    out[i]=q(133+base[i]*35.6-127*cavity)
  }
  return out
}
