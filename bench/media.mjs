import {fork} from 'node:child_process'
import {once} from 'node:events'
import {get,Agent} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
const db=new DatabaseSync('media.sqlite',{readOnly:true})
function complete(d){
 return !d.pending&&d.title&&d.overview&&d.release_date&&d.runtime>0&&d.director&&d.genres?.length&&d.poster_path&&d.backdrop_path&&d.cast?.some(c=>c.name)&&/^[a-zA-Z0-9_-]{11}$/.test(d.trailer||'')
}
const offset=1000*Number(process.env.BURST_INDEX||0)
const movies=db.prepare("select k,body from media where k glob 'movie/[0-9]*' order by k").iterate().filter(x=>complete(JSON.parse(x.body))).drop(offset).take(1000).map(x=>x.k).toArray()
assert.equal(new Set(movies).size,1000)
const seasons=db.prepare("select k path from media where k glob 'tv/*/season/*' and json_array_length(body,'$.episodes')>0 order by k limit 1000 offset ?").all(offset).map(x=>x.path)
db.close()
const discover=[]
for(const type of ['movie','tv']){
 const date=type==='movie'?'primary_release_date':'first_air_date'
 for(const genre of [16,18,35,80,99,10751,9648,10759,28,10765]){
  for(const min of [0,6,7,8])for(const sort of ['popularity',date,'vote_average'])for(let page=1;page<=5;page++){
   if(discover.length<1000)discover.push('discover/'+type+'?page='+page+'&vote_average.gte='+min+'&with_genres='+genre+'&sort_by='+sort+'.desc')
  }
 }
}
const child=fork(new URL('mock-server.mjs',import.meta.url))
const agent=new Agent({maxSockets:1000,maxFreeSockets:1000,keepAlive:true})
try{
 const [port]=await once(child,'message')
 for(const [name,paths] of Object.entries({movies,seasons,discover})){
  assert.equal(new Set(paths).size,1000)
  const times=[],start=performance.now()
  let ok=0,full=0,nonempty=0,noMatch=0,beyondLast=0
  await Promise.all(Array.from({length:1000},(_,i)=>new Promise((resolve,reject)=>{
   const path=paths[i%paths.length]
   get({hostname:'127.0.0.1',port,agent,path:'/api/'+path,timeout:45000},r=>{
    let text=''
    r.setEncoding('utf8')
    r.on('data',s=>text+=s)
    r.on('end',()=>{
     times.push(performance.now()-start)
     const d=JSON.parse(text)
     if(r.statusCode===200&&(name==='movies'?d.id===Number(path.split('/')[1])&&complete(d):name==='seasons'?d.episodes?.length:Array.isArray(d.results)))ok++
     if(!d.pending)full++
     if(d.results?.length)nonempty++
     else if(name==='discover'){
      if(d.total_results===0)noMatch++
      else if(+new URLSearchParams(path.split('?')[1]).get('page')>d.total_pages)beyondLast++
     }
     resolve()
    })
   }).on('error',reject).on('timeout',function(){this.destroy(Error('timeout'))})
  })))
  child.send('stats')
  const [{calls,rss}]=await once(child,'message')
  times.sort((a,b)=>a-b)
  console.log({name,distinct:new Set(paths).size,ok,full,nonempty,noMatch,beyondLast,p95:Math.round(times[949]),rss,upstream:calls.length})
  if(name==='discover')assert.equal(nonempty+noMatch+beyondLast,1000)
  assert.equal(full,1000)
  assert.equal(ok,1000)
  assert.equal(calls.length,0)
 }
}finally{agent.destroy();child.kill()}
