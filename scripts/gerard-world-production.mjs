const priorities=["rotas","institute","max","coast","sator","reboot","fournaise"];
export async function planWorldProduction({fetchImpl=fetch,source="https://benoitlub.github.io/blacklace-echo/metaverse/world.json"}={}){
 try{
 const response=await fetchImpl(source,{signal:AbortSignal.timeout(15000)});
 if(!response.ok)return {status:"deferred",reason:"inventory-http-"+response.status};
 const world=await response.json();
 if(world.version!==1||world.world!=="blacklace-island"||!Array.isArray(world.scenes)||!Array.isArray(world.hybridScenes))return {status:"deferred",reason:"invalid-inventory"};
 const candidates=priorities.map(id=>({id,legacy:world.scenes.some(s=>s.id===id),hybridDeclared:world.hybridScenes.some(s=>s.id===id)}));
 const next=candidates.find(s=>!s.hybridDeclared);
 return {status:"deferred",reason:next?"hybrid-executor-not-connected":"runtime-validation-required",next:next?.id??null,candidates,requestedCapabilities:["scene.inspect","image.segment","scene.assemble","scene.validate"],published:false};
 }catch{return {status:"deferred",reason:"inventory-unavailable",published:false};}
}
