import {readFile,lstat} from "node:fs/promises";
import {createHash} from "node:crypto";
import {createRequire} from "node:module";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
const digest=b=>createHash("sha256").update(b).digest("hex");
export async function readPackage(root){
 const r=JSON.parse(await readFile(join(root,"receipt.json"),"utf8"));
 if(r?.contract!=="blacklace-asset-receipt-v2"||r.status!=="content-verified"||r.source!=="gerard-mail"||r.destination!=="metaverse-creator"||r.publicationEnabled!==false||r.transferConfirmed!==false||!Number.isSafeInteger(r.missionNumber)||r.missionNumber<1||!Array.isArray(r.files)||r.files.length<1||r.files.length>10)throw Error("invalid receipt");
 let total=0;const files=[],seen=new Set();
 for(const f of r.files){
 if(!/^[a-f0-9]{64}$/.test(f.sha256)||!["png","jpg","zip"].some(e=>f.filename===f.sha256+"."+e)||seen.has(f.filename)||!Number.isSafeInteger(f.size)||f.size<1||f.size>20*1024*1024)throw Error("invalid file");
 seen.add(f.filename);total+=f.size;if(total>25*1024*1024)throw Error("package too large");
 const p=join(root,f.filename),s=await lstat(p);
 if(!s.isFile()||s.size!==f.size)throw Error("invalid file size");
 const bytes=await readFile(p);if(digest(bytes)!==f.sha256)throw Error("digest mismatch");
 files.push({...f,bytes});
 }
 const id="gerard_"+digest(JSON.stringify([r.missionNumber,files.map(f=>f.sha256).sort()])).slice(0,32);
 return {id,receipt:r,files};
}
export async function enqueue(pool,pkg){
 const client=await pool.connect();
 try{
 await client.query("BEGIN");
 await client.query(`CREATE TABLE IF NOT EXISTS metaverse_private_outbox (
 operation_id text PRIMARY KEY, destination text NOT NULL, receipt jsonb NOT NULL,
 status text NOT NULL DEFAULT 'queued', created_at timestamptz NOT NULL DEFAULT now(),
 accepted_at timestamptz, result jsonb)`);
 await client.query(`CREATE TABLE IF NOT EXISTS metaverse_private_outbox_files (
 operation_id text NOT NULL REFERENCES metaverse_private_outbox(operation_id) ON DELETE CASCADE,
 filename text NOT NULL, sha256 text NOT NULL, size integer NOT NULL, bytes bytea NOT NULL,
 PRIMARY KEY(operation_id,filename))`);
 await client.query("INSERT INTO metaverse_private_outbox(operation_id,destination,receipt) VALUES($1,$2,$3::jsonb) ON CONFLICT DO NOTHING",[pkg.id,pkg.receipt.destination,JSON.stringify(pkg.receipt)]);
 const row=await client.query("SELECT receipt,status,accepted_at FROM metaverse_private_outbox WHERE operation_id=$1 FOR UPDATE",[pkg.id]);
 const prior=row.rows[0];
 if(prior.receipt.destination!==pkg.receipt.destination||prior.receipt.missionNumber!==pkg.receipt.missionNumber||JSON.stringify(prior.receipt.files.map(f=>f.sha256).sort())!==JSON.stringify(pkg.files.map(f=>f.sha256).sort()))throw Error("package identity mismatch");
 for(const f of pkg.files){
 await client.query("INSERT INTO metaverse_private_outbox_files(operation_id,filename,sha256,size,bytes) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",[pkg.id,f.filename,f.sha256,f.size,f.bytes]);
 }
 const check=await client.query("SELECT filename,sha256,size,bytes FROM metaverse_private_outbox_files WHERE operation_id=$1",[pkg.id]);
 if(check.rows.length!==pkg.files.length||pkg.files.some(f=>!check.rows.some(x=>x.filename===f.filename&&x.sha256===f.sha256&&x.size===f.size&&digest(x.bytes)===f.sha256)))throw Error("durable verification failed");
 await client.query("COMMIT");
 return {operationId:pkg.id,status:prior.status,stored:true,acceptanceConfirmed:!!prior.accepted_at};
 }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
}
async function main(){
 if(!process.env.DATABASE_URL||!process.env.GERARD_PUBLISHER_DB_PACKAGE)throw Error("private outbox database unavailable");
 const require=createRequire(resolve(process.env.GERARD_PUBLISHER_DB_PACKAGE));const {Pool}=require("pg");
 const pool=new Pool({connectionString:process.env.DATABASE_URL});
 try{const pkg=await readPackage(resolve("blacklace-asset-intake"));const result=await enqueue(pool,pkg);console.log(JSON.stringify({operationId:result.operationId,status:result.status,stored:result.stored,acceptanceConfirmed:result.acceptanceConfirmed,fileCount:pkg.files.length}));}finally{await pool.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(e=>{console.error("Private outbox failed:",e.code??e.message);process.exitCode=1;});
