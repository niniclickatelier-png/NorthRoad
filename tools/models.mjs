// Pack the two suitcase scans. Keep attribution in the resulting GLBs.
import {createHash} from 'node:crypto'
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, join, flatten, meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
 'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder
});
const manifest=JSON.parse(fs.readFileSync(new URL('models.json',import.meta.url)));
fs.mkdirSync('.cache/raw',{recursive:true});
fs.mkdirSync('public/models',{recursive:true});
for (const [name,info] of Object.entries(manifest)){
 const path='.cache/raw/'+name+'.glb';
 if(!fs.existsSync(path))execFileSync('curl',['-fsSL',info.mesh_source,'-o',path]);
 const hash=createHash('sha256').update(fs.readFileSync(path)).digest('hex');
 if(hash!==info.sha256)throw new Error('Check the source of '+path);
 const doc=await io.read(path);
 const root=doc.getRoot();
 if(name==='honey'){
   for(const node of root.listNodes()){
     if(['Props.','Ground'].includes(node.getMesh()?.listPrimitives()[0]?.getMaterial()?.getName()))node.dispose();
   }
 }
 const size=768;
 await doc.transform(prune(),dedup(),flatten(),join(),textureCompress({encoder:sharp,targetFormat:'webp',resize:[size,size],quality:87}),meshopt({encoder:MeshoptEncoder,level:'medium',quantizePosition:16,quantizeNormal:12}));
 root.setExtras({credits:info});
 await io.write('public/models/'+name+'.glb',doc);
 console.log(name,fs.statSync('public/models/'+name+'.glb').size);
}
