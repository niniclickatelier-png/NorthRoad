// Check the actual distribution file, including the frame clock and
// soundtrack. Decode once for both continuity and a contact print.
import {execFileSync,spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import sharp from 'sharp'
import {FPS} from '../src/cadence.js'
import {edit} from './edit.mjs'

const file=process.env.OUT||'film/Endless Road.mp4'
const probe=JSON.parse(execFileSync('ffprobe',['-loglevel','error','-show_packets','-show_streams',
  '-show_entries','stream=index,codec_type,width,height,avg_frame_rate,duration,channels,sample_rate:packet=stream_index,pts_time',
  '-of','json',file],{maxBuffer:4*1024*1024}))
const [video,audio]=['video','audio'].map(type=>probe.streams.find(s=>s.codec_type===type))
const pts=probe.packets.filter(p=>p.stream_index===video.index).map(p=>Number(p.pts_time)).sort((a,b)=>a-b)
const W=Number(process.env.W||1920)
assert.deepEqual([video.width,video.height,video.avg_frame_rate],[W,Math.round(W*9/32)*2,FPS+'/1'])
assert.deepEqual([audio.channels,Number(audio.sample_rate)],[2,48000])
const frames=edit.reduce((n,[,length])=>n+length,0)
assert.equal(pts.length,frames)
for(const [i,seconds] of pts.entries())assert.ok(Math.abs(seconds-i/FPS)<1e-5,'Irregular picture timing at '+i)
assert.ok(Math.abs(Number(audio.duration)-frames/FPS)<.001,'Audio out of sync')

const width=400,height=225,columns=3
const cuts=new Set(),sample=new Map(),print=[]
let start=0
for(const [row,[s,n]] of edit.entries()){
  cuts.add(start)
  for(let col=0;col<columns;col++)sample.set(start+Math.floor(n*(.15+col*.35)),{row,col})
  const note=(s/1000).toFixed(2)+' km    /    '+(start/FPS).toFixed(2)+' s'
  print.push({input:Buffer.from(`<svg width="360" height="22"><text x="5" y="16" font-family="monospace" font-size="13" fill="#ecedec">${note}</text></svg>`),
    left:0,top:row*(height+25)})
  start+=n
}
const proc=spawn('ffmpeg',['-nostdin','-loglevel','error','-threads','2','-i',file,'-an',
  '-filter_threads','1','-vf',`scale=${width}:${height}:flags=area`,'-f','rawvideo','-pix_fmt','rgb24','-'],
  {stdio:['ignore','pipe','inherit']})
const done=once(proc,'close')
let prior,frame=0,stored=0
const bytes=width*height*3
let rgb=Buffer.allocUnsafe(bytes)
const changes=[]
for await (const data of proc.stdout){
  for(let offset=0;offset<data.length;){
    const n=data.copy(rgb,stored,offset,offset+bytes-stored)
    stored+=n;offset+=n
    if(stored!==bytes)continue
    if(prior){
      let delta=0
      for(let j=1;j<bytes;j+=9)delta+=Math.abs(rgb[j]-prior[j])
      changes.push({frame,delta:delta*9/bytes,cut:cuts.has(frame)})
    }
    if(sample.has(frame)){
      const {col,row}=sample.get(frame)
      print.push({input:rgb,raw:{width,height,channels:3},left:col*(width+3),top:row*(height+25)+22})
    }
    prior=rgb;stored=0;frame++
    rgb=Buffer.allocUnsafe(bytes)
  }
}
assert.equal((await done)[0],0)
assert.equal(frame,frames)
assert.equal(stored,0)
mkdirSync('.cache/reel',{recursive:true})
await sharp({create:{width:(width+3)*columns-3,height:edit.length*(height+25),channels:3,background:'#111418'}})
  .composite(print).jpeg({quality:94,chromaSubsampling:'4:4:4'}).toFile('.cache/reel/playback.jpg')
const motion=changes.filter(c=>!c.cut).sort((a,b)=>a.delta-b.delta)
console.log({frames,seconds:frames/FPS,slow:motion.slice(0,3),fast:motion.slice(-3)})
assert.ok(motion[0].delta>0,'Repeated picture')
const level=spawnSync('ffmpeg',['-hide_banner','-nostdin','-i',file,'-vn','-filter_threads','1',
  '-af','ebur128=peak=true:framelog=verbose','-f','null','-'],{encoding:'utf8'})
assert.equal(level.status,0,level.stderr.slice(-600))
const summary=level.stderr.split('Summary:').at(-1)
console.log(summary)
const loudness=Number(summary.match(/I:\s*(-?[\d.]+) LUFS/)?.[1])
const peak=Number(summary.match(/Peak:\s*(-?[\d.]+) dBFS/)?.[1])
assert.ok(loudness>-40&&peak<0,'Silent or clipped recording')
