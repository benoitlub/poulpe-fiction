import {createRequire} from "node:module";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {preparePublisherTools} from "./gerard-tool-preparation.mjs";
import {reviewScene} from "./metaverse-local-review.mjs";
const source="https://raw.githubusercontent.com/benoitlub/metaverse-creator/main/state/blacklace-missions.json";
export function selectMissions(state){
 if(state?.version!==1||!Array.isArray(state.missions))throw Error("Invalid Metaverse state");
 return state.missions.filter(m=>{
 if(m?.observed!==true||m.status!=="waiting-executor"||m.dispatched!==false||!Array.isArray(m.authorizedResources)||m.authorizedResources.length!==0||m.requiredCapabilities?.length!==1||!["image.generate","asset.verify"].includes(m.requiredCapabilities[0]))return false;
 try{
 const p=JSON.parse(m.prompt);
 if(typeof p.scene!=="string"||! /^[a-z0-9-]+$/.test(p.scene)||!Array.isArray(p.missing)||p.missing.some(f=>!["north","south","east","west","ceiling","floor"].includes(f)))return false;
 const id="mvc_"+createHash("sha256").update(JSON.stringify([p.scene,m.requiredCapabilities[0],[...new Set(p.missing)].sort()])).digest("hex").slice(0,32);
 return m.operationId===id&&m.context?.id===id;
 }catch{return false;}
 }).slice(0,100);
}
// Reuse the canonical mentor contract; candidates never grant execution rights.
export async function prepareMetaverseTools(m,{submit,previous,now}={}){
 return preparePublisherTools({seedId:m.operationId,parcelId:m.operationId,title:m.title,objective:m.objective,firstHarvest:m.requiredCapabilities[0],templates:[]},{kind:"metaverse",submit,previous,now});
}
export async function intake(pool,state,{review=reviewScene}={}){
 const missions=selectMissions(state);
 await pool.query("CREATE TABLE IF NOT EXISTS gerard_metaverse_requests (id text PRIMARY KEY, payload jsonb NOT NULL, received_at timestamptz NOT NULL DEFAULT now())");
 await pool.query("ALTER TABLE gerard_metaverse_requests ADD COLUMN IF NOT EXISTS local_review jsonb");
 const outcomes=[];
 for(const m of missions){
 await pool.query("INSERT INTO gerard_metaverse_requests(id,payload) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING",[m.operationId,JSON.stringify(m)]);
 // Inspect existing assets even for incomplete scenes; never mark generation complete.
 try{
 const result=await review(m);
 await pool.query("UPDATE gerard_metaverse_requests SET local_review=$2::jsonb WHERE id=$1",[m.operationId,JSON.stringify(result)]);
 outcomes.push({id:m.operationId,status:result.status,assets:result.assets.length});
 }catch(e){outcomes.push({id:m.operationId,status:"retryable",reason:String(e.message)});}

 }
 return {status:"received",count:missions.length,producer:"poulpe-fiction",mentor:"publisher",execution:"local-review",outcomes};
}
async function main(){
 const r=await fetch(source,{signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error("Metaverse state HTTP "+r.status);
 const state=await r.json();
 const require=createRequire(resolve(process.env.GERARD_PUBLISHER_DB_PACKAGE));
 const {Pool}=require("pg");const pool=new Pool({connectionString:process.env.DATABASE_URL});
 try{console.log(JSON.stringify(await intake(pool,state)));}finally{await pool.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});
