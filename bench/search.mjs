import {fork} from 'node:child_process'
import {once} from 'node:events'
import {get,Agent} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
const db=new DatabaseSync('titles.sqlite',{readOnly:true})
const partial=process.argv.includes('--partial')
const titles=new Map()
for(const row of db.prepare('select id,title,term from titles where id>0 and length(term)>2 and length(title)<80 order by rowid limit 8000').iterate()){
 const q=partial?row.term.slice(0,Math.max(2,Math.floor(row.term.length*.7))).trim():row.term
 if(!titles.has(q))titles.set(q,row)
 if(titles.size===1000)break
}
assert.equal(titles.size,1000)
db.close()
const child=fork(new URL('mock-server.mjs',import.meta.url))
const agent=new Agent({maxSockets:1000,keepAlive:true})
try{
 const [port]=await once(child,'message')
 const times=[],start=performance.now()
 let exact=0,success=0,nonempty=0
 await Promise.all([...titles].map(([q,row])=>new Promise((resolve,reject)=>{
  const t=performance.now()
  get({hostname:'127.0.0.1',port,agent,path:'/api/search/multi?type=movie&query='+encodeURIComponent(partial?q:row.title),timeout:30000},r=>{
   let data=''
   r.setEncoding('utf8')
   r.on('data',chunk=>data+=chunk)
   r.on('end',()=>{
    times.push(performance.now()-t)
    if(r.statusCode===200)success++
    const results=JSON.parse(data).results
    if(results?.length)nonempty++
    if(results?.some(d=>d.id===row.id))exact++
    resolve()
   })
  }).on('error',reject).on('timeout',function(){this.destroy(Error('timeout'))})
 })))
 const elapsed=performance.now()-start
 child.send('stats')
 const [{calls,rss}]=await once(child,'message')
 times.sort((a,b)=>a-b)
 console.log({partial,success,nonempty,exact,upstream:calls.length,elapsed,p95:times[949],rss})
 assert.equal(success,1000)
 if(!partial)assert.equal(exact,1000)
 assert.equal(calls.length,0)
}finally{agent.destroy();child.kill()}
