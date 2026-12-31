import sharp from 'sharp';

const out='public/textures/';
const source='.cache/raw/';
const convert=(name,size,q,outfile=name)=>sharp(source+name+'_2k.jpg').resize(size).webp({quality:q}).toFile(out+outfile+'.webp')
for(const [name,size,id] of [
 ['asphalt_02',2048,'asphalt'],['rocky_terrain_02',1024,'ground'],['marble_cliff_05',1536,'rock'],
 ['withered_grass',1024,'grass'],['aerial_grass_rock',1024,'meadow'],['rock_face_03',1024,'shale']
]){
 // Use the spare channel for the Canterbury pasture footprint. Keeping
 // it here costs no extra sampler on the already layered ground material.
 if(id==='meadow'){
   await sharp(source+name+'_diff_2k.jpg').resize(size)
     .joinChannel('.cache/fans/hummocks.png')
     .webp({quality:90,alphaQuality:95}).toFile(out+'meadow.webp')
 }else await convert(name+'_diff',size,90,id)
 if(!['meadow','ground','grass'].includes(id)) await convert(name+'_nor_gl',size,88,id+'-n')
}
// Foliage is baked separately by sprays, scrub, treeline and tussock.
for(let [name,sz,outfile] of [['tarred_gravel',2048,'chip'],['gravel_ground_01',1024,'scree'],['snow_01',1024,'powder']]){
  await convert(name+'_diff',sz,92,outfile)
  if(outfile==='scree'){
    // This texture is sampled for the same gravel's normal and
    // luminance on every roadside tile. Share one sampler and fetch.
    const grit=await sharp(out+'scree.webp').extractChannel('green').png().toBuffer()
    await sharp(source+name+'_nor_gl_2k.jpg').resize(sz)
      .joinChannel(grit).webp({quality:91,alphaQuality:93}).toFile(out+'scree-n.webp')
  }else await convert(name+'_nor_gl',sz,91,outfile+'-n')
}
await convert('brown_leather_nor_gl',1024,91,'hide')
