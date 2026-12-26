import {fork} from 'node:child_process'
import {once} from 'node:events'
import {get,Agent} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {indexFile} from '../search.js'
const db=new DatabaseSync(indexFile(),{readOnly:true})
const partial=process.argv.includes('--partial')
const offset=1000*Number(process.env.BURST_INDEX||0)
let titles=new Map()
for(const row of db.prepare('select id,title,term from titles where id>0 and length(term)>2 and length(title)<80 order by rowid limit 8000').iterate()){
 const q=partial?row.term.slice(0,Math.max(2,Math.floor(row.term.length*.7))).trim():row.term
 if(!titles.has(q))titles.set(q,row)
 if(titles.size===1000+offset)break
}
titles=new Map([...titles].slice(offset))
assert.equal(titles.size,1000)
db.close()
const live=process.argv.includes('--live')
const media=live?new DatabaseSync('media.sqlite',{readOnly:true}):null
const lastRow=()=>media.prepare('select max(rowid) n from media').get().n
const child=live?null:fork(new URL('mock-server.mjs',import.meta.url))
const agent=new Agent({maxSockets:1000,keepAlive:true})
try{
 const port=live?Number(process.env.PORT||3000):(await once(child,'message'))[0]
 const before=live?lastRow():0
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
 let stats
 if(live){
  const writes=media.prepare("select count(*) n from media where rowid>? and (k glob 'movie/[0-9]*' or k glob 'tv/[0-9]*') and k not like '%/season/%'").get(before).n
  const pause=Number(media.prepare("select body from media where k='pause'").get()?.body||0)>Date.now()
  stats={writes,pause}
 }else{
  child.send('stats')
  const [{calls,rss}]=await once(child,'message')
  stats={upstream:calls.length,rss}
 }
 times.sort((a,b)=>a-b)
 console.log(JSON.stringify({offset,partial,success,nonempty,exact,...stats,elapsed:Math.round(elapsed),p95:Math.round(times[949])}))
 assert.equal(success,1000)
 if(!partial)assert.equal(exact,1000)
 assert.equal(nonempty,1000)
 if(live){assert.ok(stats.writes>0,'No concurrent title writes');assert.equal(stats.pause,false)}
 else assert.equal(stats.upstream,0)
}finally{agent.destroy();child?.kill();media?.close()}
