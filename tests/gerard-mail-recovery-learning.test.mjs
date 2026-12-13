import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeMailRecovery} from '../scripts/gerard-learning-cycle.mjs';
test('only verified unique imports count',()=>{
 const e={key:'a',status:'decode-verified',publicationEnabled:false,artifactId:'123',attempts:2,recovered:true};
 assert.deepEqual(summarizeMailRecovery({entries:[e,e,{...e,key:'b',attempts:1,recovered:false},{...e,key:'c',status:'downloaded'}]}),{status:'observed',verifiedImports:2,recoveredImports:1});
 assert.equal(summarizeMailRecovery({}).recoveredImports,null);
 assert.equal(summarizeMailRecovery({entries:[{...e,artifactId:''}]}).verifiedImports,null);
});
