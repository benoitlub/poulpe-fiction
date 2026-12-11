import { missionAssets } from './gerard-ema-mail-studio.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
export const mission = {messageId:'1a264ea7643d32cd',subject:'Mission — Nouveaux décors Blacklace Island — transfert Publisher / Metaverse Creator'};
export async function intake({load=missionAssets,output=resolve('blacklace-asset-intake')}={}) {
 const source=await load(mission);
 if(source.publicationEnabled!==false || source.missionNumber!==24 || source.assets.length!==1)throw Error('unexpected-mission');
 const asset=source.assets[0];
 if(asset.extension!=='zip'||!Buffer.isBuffer(asset.bytes)||asset.bytes.length<4||asset.bytes.length>20*1024*1024||asset.bytes.readUInt32LE(0)!==0x04034b50)throw Error('invalid-zip');
 const sha256=createHash('sha256').update(asset.bytes).digest('hex');
 await mkdir(output,{recursive:true,mode:0o700});
 const filename=sha256+'.zip';
 await writeFile(join(output,filename),asset.bytes,{mode:0o600});
 const receipt={contract:'blacklace-asset-receipt-v1',status:'download-verified',source:'gerard-mail',messageId:source.messageId,missionNumber:24,destination:'metaverse-creator',filename,sha256,size:asset.bytes.length,publicationEnabled:false,storage:'local-runner',transferConfirmed:false};
 await writeFile(join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{mode:0o600});
 return receipt;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)intake().then(()=>console.log('ZIP received for local verification.')).catch(e=>{console.error(String(e.message).slice(0,150));process.exitCode=1;});
