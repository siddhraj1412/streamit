import {refill,repair} from './backfill.mjs'
import {members,personKey} from '../src/people.js'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as wait} from 'node:timers/promises'
import seed from '../seed/catalog.json' with {type:'json'}
import highlights from '../seed/highlights.json' with {type:'json'}
const db=new DatabaseSync('media.sqlite')
db.exec('pragma journal_mode=wal;pragma busy_timeout=5000;create table if not exists media(k text primary key,body text,updated integer);create table if not exists queue(k text primary key)')
const save=db.prepare('insert or replace into media values(?,?,?)')
const write=(k,v)=>save.run(k,JSON.stringify(v),Date.now())
const queue=db.prepare('delete from queue where k=?')
const existing=db.prepare('select updated from media where k=?')
db.exec(`create table if not exists retries(k text primary key, failures integer, due integer);
create trigger if not exists clear_retry after delete on queue
begin delete from retries where k=old.k;end;`)
const ready=db.prepare(`select q.k from queue q left join retries r using(k)
 where r.due is null or r.due<=? order by q.rowid limit 300`)
const defer=db.prepare(`insert into retries values(?,1,?+15000)
 on conflict(k) do update set failures=failures+1,due=?+min(3600000,15000*(1<<min(failures,8)))`)
const retrySingle=new Set()
// Space request starts evenly, including retries and interactive cache fills.
const rate=Math.min(10,Math.max(1,Number(process.env.TMDB_PER_SECOND)||10))
const minute=Math.max(1,Number(process.env.TMDB_PER_MINUTE)||600)
const pace=Math.max(Math.ceil(60000/minute),Math.ceil(1000/rate))
const stats={started:Date.now(),requests:0,statuses:{},networkErrors:0,peakPerSecond:0,pace}
const starts=[]
const maxInFlight=pace<200?20:4
let consecutiveErrors=0
let slowUntil=Number(db.prepare("select body from media where k='slowUntil'").get()?.body||0)
const key=d=>d.media_type+'/'+d.id
async function sync(path){
 const slug=path.startsWith('person/')?path.split('/')[1]:null
 const read=k=>JSON.parse(db.prepare('select body from media where k=?').get(k)?.body||'null')
 let who,tmdb,source
 if(slug){
  source=db.prepare('select title from credits where person=? limit 1').get(slug)?.title
  if(!source){queue.run(path);return}
  who=members(read(source)).find(x=>personKey(x)===slug)
  if(!who){queue.run(path);return}
  tmdb=who.id||read('identity/'+slug)
 }
 const batch=path.match(/^tv\/(\d+)\/season\//)
 const root=batch?'tv/'+batch[1]:path
 const group=batch&&!retrySingle.has(path)?db.prepare("select k from queue where k glob ? and k not in (select k from retries) order by rowid limit 15").all(root+'/season/*').map(x=>x.k):[]
 if(!group.includes(path))group.length=0
 const url=new URL('https://api.themoviedb.org/3/'+(group.length>1?root:path))
 if(group.length>1)url.searchParams.set('append_to_response',group.map(x=>x.slice(root.length+1)).join(','))
 url.searchParams.set('api_key',process.env.TMDB_API_KEY)
 if(/^(tv|movie)\/\d+$/.test(path))url.searchParams.set('append_to_response','credits,videos,similar'+(path.startsWith('tv')?',season/1,season/2,season/3,season/4,season/5':''))
 if(slug){
  url.pathname=tmdb?'/3/person/'+tmdb:'/3/'+source
  url.searchParams.set('append_to_response',tmdb?'combined_credits':'credits')
 }
 const now=performance.now()
 while(starts.length&&now-starts[0]>=1000)starts.shift()
 starts.push(now)
 stats.peakPerSecond=Math.max(stats.peakPerSecond,starts.length)
 stats.requests++
 const r=await fetch(url,{signal:AbortSignal.timeout(25000)}).catch(err=>{stats.networkErrors++;throw err})
 stats.statuses[r.status]=(stats.statuses[r.status]||0)+1
 if(r.status===429||r.status===401||r.status===403){
  const seconds=Math.max(1,Number(r.headers.get('retry-after'))||((Date.parse(r.headers.get('retry-after'))-Date.now())/1000)||120)
  slowUntil=Date.now()+seconds*1000+3600000
  write('slowUntil',slowUntil)
  write('pause',Math.max(read('pause')||0,Date.now()+seconds*1000))
  throw Error('Paused by provider')
 }
 if(r.status===404){consecutiveErrors=0;retrySingle.delete(path);queue.run(path);return}
 if(!r.ok)throw Error(String(r.status))
 consecutiveErrors=0
 const d=await r.json()
 if(group.length>1){
  for(const k of group){
   const season=d[k.slice(root.length+1)]
   if(season?.episodes?.length){
    write(k,{episodes:episodes(season)})
    queue.run(k)
   }else retrySingle.add(k)
  }
  return
 }
 if(slug){
  if(!tmdb){
   const candidate=[...(d.created_by||[]),...(d.credits?.crew||[]),...(d.credits?.cast||[])].find(x=>x.name===who.name&&(!who.profile_path||x.profile_path===who.profile_path))
   if(candidate?.id){write('identity/'+slug,candidate.id);return}
   write(path,{});queue.run(path);return
  }
  const combined=d.combined_credits
  if(!combined?.cast||!combined?.crew)throw Error('Missing credits')
  const films=[...(combined.cast||[]),...(combined.crew||[])]
   .filter(x=>!x.adult&&['movie','tv'].includes(x.media_type)&&(x.name||x.title))
   .map(({id,title,name,media_type,poster_path,backdrop_path,first_air_date,release_date,character,job,popularity,vote_count})=>({popularity,vote_count,id,title,name,media_type,poster_path,backdrop_path,first_air_date,release_date,role:character||job}))
  write(path,{ranked:true,name:d.name,profile_path:d.profile_path||who.profile_path,biography:d.biography,films})
  queue.run(path);return
 }
 if(d.results){
  const rows=d.results.filter(x=>!x.adult&&x.media_type!=='person').map(x=>({...x,media_type:x.media_type||path.split('/')[0]}))
  for(const x of rows){
   write('summary/'+key(x),x)
   if(!existing.get(key(x)))db.prepare('insert or ignore into queue values(?)').run(key(x))
  }
  if(!path.includes('?'))write(path,{results:rows})
 }else if(d.episodes){write(path,{episodes:episodes(d)});retrySingle.delete(path)}
 else if(d.id&&!d.adult){
  for(let n=1;n<=5;n++){
   const season=d['season/'+n]
   if(season?.episodes?.length){
    const k=path+'/season/'+n
    write(k,{episodes:episodes(season)})
    queue.run(k)
   }
  }
  for(const s of d.seasons||[]){
   const k=path+'/season/'+s.season_number
   if(s.season_number>0&&s.episode_count&&(!existing.get(k)||(!d['season/'+s.season_number]?.episodes?.length&&s.season_number===d.number_of_seasons)))db.prepare('insert or ignore into queue values(?)').run(k)
  }
  const {id,title,name,overview,poster_path,backdrop_path,release_date,first_air_date,vote_average,genres,runtime,number_of_seasons,number_of_episodes,original_language,status,tagline,seasons}=d
  write(path,{id,title,name,overview,poster_path,backdrop_path,release_date,first_air_date,vote_average,genres,runtime,number_of_seasons,number_of_episodes,original_language,status,tagline,
   media_type:path.split('/')[0],seasons:seasons?.map(({season_number,name,episode_count})=>({season_number,name,episode_count})),
   directors:(d.created_by?.length?d.created_by:(d.credits?.crew||[]).filter(p=>p.job==='Director')).map(({id,name,profile_path})=>({id,name,profile_path})),
   director_id:d.created_by?.[0]?.id||d.credits?.crew?.find(p=>p.job==='Director')?.id,
   popularity:d.popularity,vote_count:d.vote_count,
   director:d.created_by?.[0]?.name||d.credits?.crew?.find(p=>p.job==='Director')?.name,
   cast:d.credits?.cast?.map(({id,name,character,profile_path})=>({id,name,character,profile_path})),
   similar:d.similar?.results?.filter(x=>x.poster_path&&!x.adult).slice(0,12),
   trailers:d.videos?.results?.filter(x=>x.type==='Trailer'&&x.site==='YouTube').map(({key,name,official})=>({key,name,official})),
   trailer:d.videos?.results?.find(x=>x.type==='Trailer'&&x.site==='YouTube')?.key})
 }
 else if(!d.id)throw Error('Provider returned incomplete metadata')
 queue.run(path)
}
function episodes(d){return d.episodes.map(({name,overview,episode_number,still_path,runtime,air_date})=>({name,overview,episode_number,still_path,runtime,air_date}))}
const jobs=new Set(['tv/1396','tv/5920','movie/550','movie/157336','tv/1399','movie/27205',...Object.values(seed).filter(x=>x.id).map(key)])
for(const p of ['trending/all/week','movie/popular','tv/popular','movie/top_rated'])jobs.add(p)
for(let i=1;i<=32;i++)for(const p of ['movie/popular','tv/popular','movie/top_rated','tv/top_rated'])jobs.add(p+(i===1?'':'?page='+i))
for(const x of Object.values(highlights).slice(0,80))jobs.add(key(x))
const pause=()=>Number(db.prepare("select body from media where k='pause'").get()?.body||0)>Date.now()
let running=0,count=0
const flight=new Set()
const pool=k=>k.split('/season/')[0]
async function launch(path){
 while(running>=maxInFlight)await wait(25)
 while(starts.length&&performance.now()-starts.at(-1)<pace)await wait(1)
 if(pause())return
 running++;flight.add(pool(path))
 sync(path).catch(e=>{
  console.warn(path,e.message)
  if(!pause()){
   defer.run(path,Date.now(),Date.now())
   if(++consecutiveErrors>=4){
    consecutiveErrors=0
    write('pause',Date.now()+30000)
    slowUntil=Math.max(slowUntil,Date.now()+300000)
    write('slowUntil',slowUntil)
   }
  }
 }).finally(()=>{running--;flight.delete(pool(path))})
 if(++count%25===0)console.log('Requests',count)
 await wait(Date.now()<slowUntil?Math.max(2000,pace):pace)
}
if(!process.env.TMDB_API_KEY)throw Error('Missing key')
if(process.argv.includes('--warm')){
 const rows=db.prepare("select substr(k,9) k from media where k glob 'summary/*' order by json_extract(body,'$.popularity') desc").all()
 for(const {k} of rows){
  if(!existing.get(k))db.prepare('insert or ignore into queue values(?)').run(k)
 }
}
if(process.argv.includes('--daily')){
 const push=db.prepare('insert or ignore into queue values(?)')
 for(const path of jobs){
  if(existing.get(path)?.updated>Date.now()-20*3600000)continue
  push.run(path)
  if(!pause())await launch(path)
 }
}
if(process.argv.includes('--worker')){
 process.on('disconnect',()=>process.exit())
 setInterval(()=>write('importStats',{...stats,at:Date.now()}),5000).unref()
 let due=0,scanAt=0,repairAt=0
 function daily(){
  const now=new Date()
  due=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1,9)
  if(now.getUTCHours()<9)due-=86400000
  const last=due-86400000
  if((existing.get('daily')?.updated||0)>=last)return
  db.exec('begin immediate')
  const push=db.prepare('insert or ignore into queue(rowid,k) select coalesce(min(rowid),0)-1,? from queue')
  for(const path of [...jobs].reverse())push.run(path)
  write('daily',last)
  db.exec('commit')
 }
 for(;;){
  if(Date.now()>=due)daily()
  if(pause()){await wait(5000);continue}
  if(Date.now()>=repairAt&&process.env.BACKFILL!=='off'){
   repair(db)
   repairAt=Date.now()+60000
  }
  const jobsReady=ready.all(Date.now())
  // Refill before the final requests drain so slow responses don't stall the next batch.
  if(jobsReady.length<maxInFlight+8&&Date.now()>=scanAt&&process.env.BACKFILL!=='off'){
   const added=refill(db)
   const next=JSON.parse(db.prepare("select body from media where k='cursor'").get()?.body||'{}').next||0
   scanAt=Math.max(next,Date.now()+(added===false?60000:added?250:1000))
   if(added&&!jobsReady.length)continue
  }
  const row=jobsReady.find(x=>!flight.has(pool(x.k)))
  if(row)await launch(row.k)
  else await wait(running?50:1000)
 }
}
while(running)await wait(200)
db.close()
