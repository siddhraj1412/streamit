import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'

// Run against one local server. Do not start an additional sync process.
const base='http://127.0.0.1:'+Number(process.env.PORT||3000)
assert.ok((await fetch(base+'/api/featured')).ok)
let failures=0
for(const partial of [false,true]){
 for(let i=0;i<(partial?3:5);i++){
  const run=spawnSync(process.execPath,['bench/search.mjs','--live',...(partial?['--partial']:[])],{
   env:{...process.env,BURST_INDEX:String(i)},encoding:'utf8',timeout:90000
  })
  console.log(run.stdout.trim())
  if(run.status!==0){failures++;console.error(run.stderr||run.error)}
 }
}
assert.equal(failures,0)
