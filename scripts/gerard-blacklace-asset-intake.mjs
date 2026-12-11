import { missionAssets } from './gerard-ema-mail-studio.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
export function selectMission(env=process.env){
 const subject=env.BLACKLACE_MISSION_SUBJECT??'',messageId=env.BLACKLACE_MESSAGE_ID??'';
 const match=/^Mission #([1-9][0-9]{0,8}) — (?:Décors Blacklace Island|Nouveaux décors Blacklace Island)(?: — [^\r\n]{1,100})?$/u.exec(subject);
 const legacy=subject==='Mission — Nouveaux décors Blacklace Island — transfert Publisher / Metaverse Creator';
 if((!match&&!legacy)||!/^[a-f0-9]{10,32}$/.test(messageId))throw Error('invalid-mission-selection');
 return {subject,messageId,missionNumber:legacy?24:Number(match[1])};
}
const formats={'image/png':'png','image/jpeg':'jpg','application/zip':'zip','application/x-zip-compressed':'zip'};
function validHeader(bytes,ext){
 if(ext==='png')return bytes.length>=33&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&bytes.toString('ascii',12,16)==='IHDR';
 if(ext==='jpg')return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 return bytes.length>=22&&bytes.readUInt32LE(0)===0x04034b50;
}
export async function intake({load=missionAssets,output=resolve('blacklace-asset-intake'),env=process.env}={}){
 const {missionNumber,...mission}=selectMission(env);
 const source=await load(mission);
 if(source.publicationEnabled!==false||source.missionNumber!==missionNumber||!/^[a-f0-9]{10,32}$/.test(source.messageId??'')||!Array.isArray(source.assets)||source.assets.length<1||source.assets.length>10)throw Error('unexpected-mission');
 let total=0;const files=[],seen=new Set();
 for(const asset of source.assets){
  const ext=formats[asset.mimeType];
  if(!ext||asset.extension!==ext||!Buffer.isBuffer(asset.bytes)||asset.bytes.length>20*1024*1024||!validHeader(asset.bytes,ext))throw Error('invalid-asset');
  total+=asset.bytes.length;if(total>25*1024*1024)throw Error('asset-total-limit');
  const sha256=createHash('sha256').update(asset.bytes).digest('hex');
  if(seen.has(sha256))throw Error('duplicate-asset');seen.add(sha256);
  files.push({filename:sha256+'.'+ext,sha256,size:asset.bytes.length,mimeType:asset.mimeType});
 }
 const expected=env.BLACKLACE_EXPECTED_SHA256?.trim();
 if(expected&&(!/^[a-f0-9]{64}$/.test(expected)||files.length!==1||files[0].sha256!==expected))throw Error('expected-hash-mismatch');
 await mkdir(output,{recursive:false,mode:0o700});
 for(const [i,file] of files.entries())await writeFile(join(output,file.filename),source.assets[i].bytes,{mode:0o600,flag:'wx'});
 const receipt={contract:'blacklace-asset-receipt-v2',status:'download-verified',source:'gerard-mail',messageId:source.messageId,missionNumber,destination:'metaverse-creator',files,publicationEnabled:false,storage:'local-runner',transferConfirmed:false};
 await writeFile(join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{mode:0o600,flag:'wx'});
 return receipt;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)intake().then(r=>console.log(JSON.stringify({status:r.status,count:r.files.length,missionNumber:r.missionNumber,transferConfirmed:false}))).catch(e=>{console.error(String(e.message).slice(0,150));process.exitCode=1;});
