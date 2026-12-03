import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
const exec=promisify(execFile);
const hash=b=>createHash('sha256').update(b).digest('hex');
const spec=JSON.parse(await readFile(process.argv[2]||'skills/motion-design/ema-pilot.json','utf8'));
const out=path.resolve(process.argv[3]||'motion-output');
if(spec.durationSeconds!==20||spec.fps!==30||spec.width!==1080||spec.height!==1920||spec.bpm!==120||spec.shots.length!==5)throw Error('unsupported-recipe');
const cover=await readFile(spec.cover.path);
if(hash(cover)!==spec.cover.sha256)throw Error('cover-hash-mismatch');
await mkdir(out,{recursive:true});
await writeFile(path.join(out,'cover.jpg'),cover);
const {chromium}=await import('playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1080,height:1920}});
try{
await page.setContent('<canvas width="1080" height="1920"></canvas>');
await page.evaluate(async ({shots,cover})=>{
 const c=document.querySelector('canvas'),g=c.getContext('2d');const img=new Image();img.src=cover;await img.decode();
 const spring=x=>1-Math.exp(-7*Math.max(0,x))*Math.cos(10*Math.max(0,x));
 window.seek=t=>{
 const i=Math.min(4,Math.floor(t/4)),u=t-i*4;
 g.fillStyle='#101827';g.fillRect(0,0,1080,1920);
 g.fillStyle='#f6c65b';
 if(i<3){for(let j=0;j<35;j++){let x=160+(j%5)*190,y=250+Math.floor(j/5)*155;let k=i===0?0:spring(u)*Math.sin(j*2.7)*85;g.save();g.translate(x+k,y+(i===0?0:k*.7));g.rotate(i===0?0:k/180);g.fillRect(-28,-28,56,56);g.restore();}}
 else{let w=650*Math.min(1.05,.75+.25*spring(u)),h=w*img.height/img.width;g.drawImage(img,(1080-w)/2,180,w,h);}
 g.fillStyle='#ffffff';g.font='bold 76px sans-serif';g.textAlign='center';let lines=[],line='';
 for(const word of shots[i].text.split(' ')){let next=(line+' '+word).trim();if(g.measureText(next).width>900&&line){lines.push(line);line=word}else line=next;}if(line)lines.push(line);
 lines.forEach((s,j)=>g.fillText(s,540+(1-spring(u))*160,1450+j*90));
 g.fillStyle='#f6c65b';g.fillRect(90,1770,900*(t/20),8);
 };
},{shots:spec.shots,cover:'data:image/jpeg;base64,'+cover.toString('base64')});
for(let n=0;n<600;n++){await page.evaluate(t=>window.seek(t),n/30);await page.screenshot({path:path.join(out,'frame-'+String(n).padStart(4,'0')+'.png')});}
}finally{await browser.close()}
await exec('ffmpeg',['-v','error','-y','-framerate','30','-i','frame-%04d.png','-f','lavfi','-i','aevalsrc=0.12*sin(2*PI*110*t)*exp(-12*mod(t\\,0.5))+0.04*sin(2*PI*220*t)*exp(-8*mod(t\\,0.5)):s=48000','-t','20','-c:v','libx264','-preset','fast','-pix_fmt','yuv420p','-c:a','aac','-ac','2','short.mp4'],{cwd:out,timeout:180000});
await exec('ffmpeg',['-v','error','-y','-i','short.mp4','-vf','fps=1,scale=180:320,tile=4x5','-frames:v','1','contact.jpg'],{cwd:out});
await exec('ffmpeg',['-v','error','-xerror','-i','short.mp4','-f','null','-'],{cwd:out,timeout:120000});
const probe=JSON.parse((await exec('ffprobe',['-v','error','-show_streams','-show_format','-of','json','short.mp4'],{cwd:out})).stdout);
const v=probe.streams.find(s=>s.codec_type==='video'),a=probe.streams.find(s=>s.codec_type==='audio');
if(v?.width!==1080||v.height!==1920||v.r_frame_rate!=='30/1'||!a||Math.abs(Number(probe.format.duration)-20)>.1)throw Error('render-verification-failed');
await writeFile(path.join(out,'report.json'),JSON.stringify({status:'awaiting-creative-review',sha256:hash(await readFile(path.join(out,'short.mp4'))),frames:600,publicationApproved:false,scores:null},null,2));
