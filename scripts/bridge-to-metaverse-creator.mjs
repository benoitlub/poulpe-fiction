import {readFile,mkdtemp,rm,mkdir,copyFile,lstat} from "node:fs/promises";
import {createHash} from "node:crypto";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {execFileSync} from "node:child_process";
const target=process.env.METAVERSE_CREATOR_REPOSITORY;
const targetBranch=process.env.METAVERSE_CREATOR_BRANCH||"main";
async function main(){
 if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(target??"")||! /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(targetBranch)||targetBranch.includes(".."))throw Error("invalid configured destination");
 const token=process.env.METAVERSE_CREATOR_PUSH_TOKEN;
 if(!token)throw Error("missing private repository credential");
 const response=await fetch("https://api.github.com/repos/"+target,{headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json"},redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error("destination authentication failed");
 const meta=await response.json();
 if(meta.full_name!==target||meta.private!==true||meta.default_branch!==targetBranch)throw Error("destination not confirmed private");
 const source=resolve("blacklace-asset-intake");
 const r=JSON.parse(await readFile(join(source,"receipt.json"),"utf8"));
 if(r.contract!=="blacklace-asset-receipt-v2"||r.status!=="content-verified"||r.publicationEnabled!==false||r.transferConfirmed!==false||r.destination!=="metaverse-creator"||!Number.isSafeInteger(r.missionNumber)||r.missionNumber<1||!Array.isArray(r.files)||r.files.length<1||r.files.length>10)throw Error("invalid receipt");
 let total=0;const names=new Set();
 for(const f of r.files){
 if(!/^[a-f0-9]{64}$/.test(f.sha256)||!["png","jpg","zip"].some(x=>f.filename===f.sha256+"."+x)||names.has(f.filename)||!Number.isSafeInteger(f.size)||f.size<1||f.size>20*1024*1024)throw Error("invalid file");
 const p=join(source,f.filename),s=await lstat(p);
 if(!s.isFile()||s.size!==f.size||createHash("sha256").update(await readFile(p)).digest("hex")!==f.sha256)throw Error("digest mismatch");
 names.add(f.filename);total+=f.size;
 }
 if(total>25*1024*1024)throw Error("size limit");
 const id="gerard_"+createHash("sha256").update(JSON.stringify([r.missionNumber,r.files.map(f=>f.sha256).sort()])).digest("hex").slice(0,32);
 const temp=await mkdtemp(join(tmpdir(),"metaverse-private-"));
 const env={...process.env,GIT_TERMINAL_PROMPT:"0",GIT_CONFIG_COUNT:"1",GIT_CONFIG_KEY_0:"http.https://github.com/.extraheader",GIT_CONFIG_VALUE_0:"Authorization: Basic "+Buffer.from("x-access-token:"+token).toString("base64")};
 const git=(args,cwd=temp)=>execFileSync("git",args,{cwd,env,stdio:["ignore","pipe","pipe"],timeout:90000}).toString().trim();
 try{
 git(["clone","--depth=1","--branch="+targetBranch,"https://github.com/"+target+".git","repo"]);
 const checkout=join(temp,"repo"),rel="incoming/blacklace/"+id,dir=join(checkout,rel);
 const exists=git(["ls-tree","HEAD",rel],checkout);
 if(exists){const old=JSON.parse(await readFile(join(dir,"receipt.json"),"utf8"));if(old.missionNumber!==r.missionNumber||JSON.stringify(old.files.map(f=>f.sha256).sort())!==JSON.stringify(r.files.map(f=>f.sha256).sort()))throw Error("existing package mismatch");console.log(JSON.stringify({status:"already-delivered",operationId:id,acceptanceConfirmed:false}));return;}
 await mkdir(dir,{recursive:true});
 for(const f of r.files)await copyFile(join(source,f.filename),join(dir,f.filename));
 await copyFile(join(source,"receipt.json"),join(dir,"receipt.json"));
 git(["add","--",rel],checkout);
 git(["-c","user.name=Gerard","-c","user.email=41898282+github-actions[bot]@users.noreply.github.com","commit","-m","Deliver verified private Blacklace mission "+r.missionNumber],checkout);
 const check=await fetch("https://api.github.com/repos/"+target,{headers:{Authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!check.ok||(await check.json()).private!==true)throw Error("privacy check failed");
 git(["push","origin","HEAD:"+targetBranch],checkout);
 console.log(JSON.stringify({status:"delivered",operationId:id,missionNumber:r.missionNumber,acceptanceConfirmed:false}));
 }catch(e){throw Error("private delivery failed: "+(e.code??"check or git operation failed"))}finally{await rm(temp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
