import {spawnSync} from 'node:child_process'
let failures=0
for(let i=0;i<5;i++){
 for(const file of ['search','media']){
  const run=spawnSync(process.execPath,['bench/'+file+'.mjs'],{env:{...process.env,BURST_INDEX:String(i)},encoding:'utf8',timeout:180000})
  console.log('Round',i+1,file,run.stdout.replace(/\s+/g,' '))
  if(run.status!==0){failures++;console.error(run.error||run.stderr)}
 }
}
console.log('Failed suites',failures)
process.exitCode=failures?1:0
