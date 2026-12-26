import {fork} from 'node:child_process'
import {once} from 'node:events'
import {Agent,get} from 'node:http'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'

const child=fork(new URL('mock-server.mjs',import.meta.url),process.argv.slice(2))
const agent=new Agent({keepAlive:true,maxSockets:200})
const port=(await once(child,'message'))[0]
const stats=async()=>{child.send('stats');return (await once(child,'message'))[0]}
function request(path){
 return new Promise((resolve,reject)=>{
  get({hostname:'127.0.0.1',port,path,agent,headers:{'Accept-Encoding':'gzip'},timeout:15000},r=>{
   r.resume()
   r.on('end',()=>resolve(r.statusCode))
   r.on('error',reject)
  }).on('timeout',function(){this.destroy(Error('timeout'))}).on('error',reject)
 })
}
async function run(name,n,concurrency,path){
 const before=await stats(),times=[],codes={}
 let i=0
 const start=performance.now()
 await Promise.all(Array.from({length:concurrency},async()=>{
  while(i<n){
   const t=performance.now()
   const code=await request(path(i++))
   times.push(performance.now()-t)
   codes[code]=(codes[code]||0)+1
  }
 }))
 const elapsed=performance.now()-start,after=await stats()
 times.sort((a,b)=>a-b)
 const ms=p=>+times[Math.floor(p*n)].toFixed(1)
 const result={name,n,concurrency,codes,rps:Math.round(n*1000/elapsed),p95:ms(.95),p99:ms(.99),upstream:after.calls.length-before.calls.length,cpuMs:Math.round((after.cpu.user+after.cpu.system-before.cpu.user-before.cpu.system)/1000),rssMiB:after.rss}
 console.log(JSON.stringify(result))
 return result
}
const paths=['/api/trending/all/week','/api/movie/popular','/api/tv/popular','/api/movie/top_rated','/api/featured']
try{
 const cold=await run('cold',200,200,()=>paths[0])
 await run('warmup',500,50,i=>paths[i%5])
 const hot=await run('hot',10000,200,i=>paths[i%5])
 const mixed=await run('mixed',6000,100,i=>[...paths,'/','/app.js','/style.css','/manrope.woff2','/api/movie/693134'][i%10])
 await wait(1100)
 const burst=await run('unique',500,100,i=>'/api/search/multi?query=title'+i)
 await wait(1100)
 const pause=await request('/api/movie/999999999')
 const blocked=await run('random IDs',100,50,i=>'/api/movie/'+(900000+i))
 const cached=await run('cached shelves',500,100,i=>paths[i%5])
 const {calls,peak}=await stats()
 const maxSecond=Math.max(0,...calls.map(t=>calls.filter(x=>x>=t&&x<t+1000).length))
 console.log({pause,peak,maxSecond})
 if(!process.argv[2]){
  for(const r of [cold,hot,mixed,cached]) assert.equal(r.codes[200],r.n)
  assert.equal(cold.upstream,0)
  assert.equal(hot.upstream,0)
  assert.ok(maxSecond<=8 && peak<=6 && burst.upstream===0 && burst.codes[200]===500)
  assert.equal(blocked.upstream,0)
  assert.equal(pause,404)
  await wait(3100)
  assert.equal(await request('/api/movie/550'),200)
  console.log('Local reads passed')
  if(process.env.SOAK==='1'){
   await wait(1100)
   const before=await stats(),start=performance.now(),times=[],requests=[]
   let errors=0
   for(let tick=0;tick<600;tick++){
    await wait(Math.max(0,start+tick*100-performance.now()))
    for(let j=0;j<25;j++){
     const path=j===0&&tick%5===0?'/api/search/multi?query=soak'+tick:paths[j%5]
     const t=performance.now()
     requests.push(request(path).then(code=>{
      if(code!==200)errors++
      times.push(performance.now()-t)
     }))
    }
   }
   await Promise.all(requests)
   const after=await stats()
   times.sort((a,b)=>a-b)
   const upstream=after.calls.length-before.calls.length
   console.log({seconds:(performance.now()-start)/1000,count:times.length,errors,p95:times[14250],p99:times[14850],upstream,rssMiB:after.rss})
   assert.equal(errors,0)
   assert.equal(upstream,0)
  }
 }
}finally{agent.destroy();child.kill()}

