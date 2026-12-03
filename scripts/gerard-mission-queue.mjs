import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
export const lanes={production:['prepare'],studio:['media'],delivery:['diffuse'],learning:['learn']};
export function chooseLane(kind,available=Object.keys(lanes),previous=null){
 return available.filter(l=>lanes[l]?.includes(kind)).sort((a,b)=>Number(a===previous)-Number(b===previous)||a.localeCompare(b))[0]??null;
}
export async function ensure(pool){
 await pool.query(`CREATE TABLE IF NOT EXISTS gerard_mission_queue (
 id text PRIMARY KEY, kind text NOT NULL, status text NOT NULL DEFAULT 'pending',
 priority integer NOT NULL DEFAULT 0, attempts integer NOT NULL DEFAULT 0,
 lane text, lease_until timestamptz, available_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), receipt text)`);
}
export async function enqueue(pool,id,kind,priority=0){
 if(!Object.values(lanes).some(a=>a.includes(kind))||!id||id.length>200)throw Error('invalid-mission');
 await pool.query('INSERT INTO gerard_mission_queue(id,kind,priority) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,kind,priority]);
}
export async function claim(pool,lane){
 if(!lanes[lane])throw Error('invalid-lane');
 // Expired external delivery is uncertain, never automatically replayed.
 await pool.query("UPDATE gerard_mission_queue SET status=CASE WHEN kind='diffuse' THEN 'review' WHEN attempts>=3 THEN 'exhausted' ELSE 'pending' END, available_at=now()+interval '15 minutes',updated_at=now() WHERE status='running' AND lease_until<now()");
 const q=await pool.query(`UPDATE gerard_mission_queue SET status='running',lane=$1,attempts=attempts+1,lease_until=now()+interval '30 minutes',updated_at=now()
 WHERE id=(SELECT id FROM gerard_mission_queue WHERE status='pending' AND kind=ANY($2::text[]) AND available_at<=now() AND attempts<3 ORDER BY priority DESC,updated_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id,kind,attempts`,[lane,lanes[lane]]);
 return q.rows[0]??null;
}
export async function finish(pool,id,lane,attempt,ok,receipt){
 if(ok&&!receipt)throw Error('receipt-required');
 const q=await pool.query(`UPDATE gerard_mission_queue SET status=CASE WHEN $4 THEN 'completed' WHEN kind='diffuse' THEN 'review' WHEN attempts>=3 THEN 'exhausted' ELSE 'pending' END,receipt=$5,available_at=now()+interval '15 minutes',lease_until=NULL,updated_at=now() WHERE id=$1 AND lane=$2 AND attempts=$3 AND status='running' AND lease_until>now()`,[id,lane,attempt,ok,receipt??null]);
 if(q.rowCount!==1)throw Error('lease-lost');
}
async function main(){
 const require=createRequire(resolve(process.env.GERARD_PUBLISHER_DB_PACKAGE));
 const {Pool}=require('pg');const pool=new Pool({connectionString:process.env.DATABASE_URL});
 try{await ensure(pool);const [action,id,kind]=process.argv.slice(2);
 if(action==='enqueue')await enqueue(pool,id,kind);
 else if(action==='claim')console.log(JSON.stringify(await claim(pool,id)));
 else if(action==='finish')await finish(pool,id,kind,Number(process.argv[5]),process.argv[6]==='true',process.argv[7]);
 else throw Error('invalid-action');
 }finally{await pool.end()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(e=>{console.error(e.message);process.exitCode=1});
