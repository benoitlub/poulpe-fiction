import test from 'node:test';
import assert from 'node:assert/strict';
import {publisherSource,sourceMailbox} from '../scripts/gerard-ema-mail-studio.mjs';
const source=()=>({contract:'gerard-ema-studio-source-v1',publicationEnabled:false,messageId:'1a238c702a4a502e',message:{id:'1a238c702a4a502e'},attachment:{id:'attachment',size:12,url:'https://temp.abcd.r2.cloudflarestorage.com/source.mp4'}});
test('obtains short-lived identity and never forwards it to the attachment host',async()=>{
 const calls=[];
 const result=await publisherSource({env:{PUBLISHER_URL:'https://publisher.example',ACTIONS_ID_TOKEN_REQUEST_URL:'https://github.example/token',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'request-token'},request:async(url,init)=>{
  calls.push(String(url));
  if(calls.length===1){assert.equal(new URL(url).searchParams.get('audience'),'blacklace-publisher-gerard-owner-test');return Response.json({value:'short-lived-token'});}
  assert.equal(init.headers.Authorization,'Bearer short-lived-token');assert.equal(init.method,'POST');return Response.json(source());
 }});
 assert.equal(result.messageId,source().messageId);
 const gmail=await sourceMailbox(result,{request:async(url,init)=>{assert.equal(init.headers,undefined);assert.equal(init.redirect,'error');return new Response(Buffer.from('0000ftypisom'));}});
 assert.equal((await gmail('messages/'+result.messageId+'/attachments/attachment',{id:'attachment',size:12})).data,Buffer.from('0000ftypisom').toString('base64url'));
});
test('rejects arbitrary download hosts, unlisted attachments and truncated downloads',async()=>{
 await assert.rejects(sourceMailbox({...source(),attachment:{...source().attachment,url:'https://evil.example/clip'}}),/host-unexpected/);
 const gmail=await sourceMailbox(source(),{request:async()=>new Response('short')});
 await assert.rejects(gmail('messages/x/attachments/other',{id:'other',size:12}),/not-in-source/);
 await assert.rejects(gmail('messages/'+source().messageId+'/attachments/attachment',{id:'attachment',size:12}),/truncated/);
});
