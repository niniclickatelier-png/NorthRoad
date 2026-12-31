import {angles,trip} from './angles.mjs'
import sharp from 'sharp'
import {chromium} from 'playwright'
import {writeFileSync,mkdirSync} from 'node:fs'
const width=+(process.env.W||1920),height=Math.round(width*9/16)
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 const page=await browser.newPage({viewport:{width,height}})
 await page.routeWebSocket(/./,()=>{})
 const errors=[]
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()!=='debug')console.log(m.type(),m.text().slice(0,2000))})
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)})
 await page.goto((process.env.URL_BASE||'http://localhost:4178/')+'?film&w='+width+'&h='+height)
 await page.waitForFunction(()=>window.ready!==undefined,null,{timeout:30000})
 await page.evaluate(()=>window.ready)
 if(errors.length)throw new Error(errors[0])
 const publish=process.argv.includes('--film')
 const shots=publish?[...angles,...trip]:process.env.SHOTS?JSON.parse(process.env.SHOTS):process.env.PASS?angles:[{s:305,name:'opening'}]
 for(const options of shots){
   const n=+process.env.N||(process.argv.includes('--film')?32:1)
   const url=await page.evaluate(o=>window.film.expose(o),{n,...options})
   if(errors.length)throw new Error(errors[0])
   const dir=process.env.PASS?'.cache/passes/'+process.env.PASS:process.argv.includes('--film')?'film':'.cache/shots'
   mkdirSync(dir,{recursive:true})
   const negative=Buffer.from(url.split(',')[1],'base64')
   const name=options.name||options.s
   writeFileSync(dir+'/'+name+'.png',negative)
   if(publish){
     mkdirSync('film',{recursive:true})
     await sharp(negative).jpeg({quality:95,chromaSubsampling:'4:4:4'}).toFile('film/'+name+'.jpg')
   }
 }
 await page.waitForTimeout(180)
 if(errors.length)process.exitCode=1
}finally{await browser.close()}
