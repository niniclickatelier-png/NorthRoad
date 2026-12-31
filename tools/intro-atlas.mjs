// The old graphics cards fit a bank of milled surface luminances and
// four branch / grass cutouts. Share the drive's CC-licensed originals.
import sharp from 'sharp'

const source=name=>sharp('public/textures/'+name+'.webp')
const tiles=[
  ['sprays',0,0,768],['sprays',0,768,768],
  ['scrub',0,0,640],['flora',512,0,512]
]
const small=272
const sheet=Buffer.alloc(small*small*4*3)
for(const [index,[name,left,top,width]] of tiles.entries()){
  const tile=await source(name).extract({left,top,width,height:width})
    .resize(small,small).raw().toBuffer()
  for(let y=0;y<small;y++)for(let x=0;x<small;x++){
    const i=4*(x+y*small)
    // Branches point up in the atlas. The source shoots point down.
    const a=x+index%2*small,b=(index===3?y:small-1-y)+Math.floor(index/2)*small
    const j=3*(a+b*small*2)
    sheet[j]=tile[i+1]
    sheet[j+1]=Math.min(255,tile[i+3]*(index===3?1.75:1.19))
    sheet[j+2]=tile[i]
  }
}
const jpeg={quality:88,chromaSubsampling:'4:4:4',mozjpeg:true}
await sharp(sheet,{raw:{width:small*2,height:small*2,channels:3}}).jpeg(jpeg).toFile('src/intro/shoots.jpg')

// Centre all three luminances around .5 so a neutral texel also works
// if the higher-detail cards must run without the optional textures.
const width=640,packing=Buffer.alloc(width*width*3)
for(const [k,name] of ['rock','meadow','asphalt'].entries()){
  const samples=await source(name).resize(width,width).removeAlpha().raw().toBuffer()
  const c=k===1?2:1
  const length=samples.length
  let mean=0
  for(let i=c;i<length;i+=3)mean+=samples[i]
  mean/=width*width
  for(let i=0;i<length;i+=3){
    const value=128+(samples[i+c]-mean)*[2.05,1.32,1.43][k]
    packing[i+k]=Math.max(0,Math.min(255,Math.round(value)))
  }
}
await sharp(packing,{raw:{width,height:width,channels:3}}).jpeg(jpeg).toFile('src/intro/slate.jpg')
