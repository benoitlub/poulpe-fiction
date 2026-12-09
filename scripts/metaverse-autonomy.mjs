// Local experiments are allowed without mentor approval; unknown executors are not.
export async function runExperiment(mission,{mentor,localHandlers}){
 const capability=mission.requiredCapabilities?.[0];
 const handler=Object.hasOwn(localHandlers,capability)?localHandlers[capability]:null;
 if(!handler)return {status:"waiting-executor",reason:"No verified local implementation"};
 let advice;
 try{advice=await mentor?.(mission);}catch{advice={status:"unavailable"};}
 try{
 const result=await handler(mission,{advice,authorizedResources:[],previewOnly:true});
 if(result?.verified!==true||typeof result.receipt!=="string"||!result.receipt.trim())return {status:"needs-revision",reason:"Missing verified output"};
 return {status:"preview-ready",receipt:result.receipt};
 }catch(e){return {status:"retryable",reason:String(e?.message??e)};}
}
