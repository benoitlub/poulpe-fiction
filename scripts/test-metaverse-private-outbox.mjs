import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {readPackage,enqueue} from "./metaverse-private-outbox.mjs";
const root=await mkdtemp(join(tmpdir(),"outbox-test-"));
const {Pool}=createRequire(resolve(process.env.GERARD_PUBLISHER_DB_PACKAGE))("pg");
const pool=new Pool({connectionString:process.env.DATABASE_URL});
try{
 const bytes=Buffer.from("synthetic private package");
 const sha256=createHash("sha256").update(bytes).digest("hex");
 const file={filename:sha256+".png",sha256,size:bytes.length,mimeType:"image/png"};
 const receipt={contract:"blacklace-asset-receipt-v2",status:"content-verified",source:"gerard-mail",destination:"metaverse-creator",publicationEnabled:false,transferConfirmed:false,missionNumber:27,files:[file]};
 await writeFile(join(root,"receipt.json"),JSON.stringify(receipt));await writeFile(join(root,file.filename),bytes);
 const pkg=await readPackage(root);
 const result=await enqueue(pool,pkg);
 assert.equal(result.stored,true);assert.equal(result.status,"queued");assert.equal(result.acceptanceConfirmed,false);
 assert.equal((await enqueue(pool,pkg)).operationId,pkg.id);
 const rows=await pool.query("SELECT bytes FROM metaverse_private_outbox_files WHERE operation_id=$1",[pkg.id]);
 assert.equal(rows.rowCount,1);assert.deepEqual(rows.rows[0].bytes,bytes);
 await pool.query("UPDATE metaverse_private_outbox SET status='accepted',accepted_at=now() WHERE operation_id=$1",[pkg.id]);
 assert.equal((await enqueue(pool,pkg)).acceptanceConfirmed,true);
 await writeFile(join(root,file.filename),Buffer.alloc(bytes.length));
 await assert.rejects(readPackage(root),/digest mismatch/);
 console.log("Private outbox: durable bytes, deduplication, acknowledgement preservation and corruption rejection passed");
}finally{await pool.end();await rm(root,{recursive:true,force:true});}
