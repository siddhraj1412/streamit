import {refill} from './backfill.mjs'
import {members,personKey} from '../people.js'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as wait} from 'node:timers/promises'
import seed from '../catalog.json' with {type:'json'}
import highlights from '../highlights.json' with {type:'json'}
const db=new DatabaseSync('media.sqlite')
db.exec('pragma journal_mode=wal;pragma busy_timeout=5000;create table if not exists media(k text primary key,body text,updated integer);create table if not exists queue(k text primary key)')
const save=db.prepare('insert or replace into media values(?,?,?)')
const write=(k,v)=>save.run(k,JSON.stringify(v),Date.now())
const queue=db.prepare('delete from queue where k=?')
const existing=db.prepare('select updated from media where k=?')
const retrySingle=new Set()
const pace=Math.max(450,Math.ceil(60000/(Number(process.env.TMDB_PER_MINUTE)||135)),Math.ceil(1000/(Number(process.env.TMDB_PER_SECOND)||3)))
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
 const group=batch&&!retrySingle.has(path)?db.prepare("select k from queue where k glob ? order by rowid limit 15").all(root+'/season/*').map(x=>x.k):[]
 const url=new URL('https://api.themoviedb.org/3/'+(group.length>1?root:path))
 if(group.length>1)url.searchParams.set('append_to_response',group.map(x=>x.slice(root.length+1)).join(','))
 url.searchParams.set('api_key',process.env.TMDB_API_KEY)
 if(/^(tv|movie)\/\d+$/.test(path))url.searchParams.set('append_to_response','credits,videos,similar'+(path.startsWith('tv')?',season/1,season/2,season/3,season/4,season/5':''))
 if(slug){
  url.pathname=tmdb?'/3/person/'+tmdb:'/3/'+source
  url.searchParams.set('append_to_response',tmdb?'combined_credits':'credits')
 }
 const r=await fetch(url,{signal:AbortSignal.timeout(25000)})
 if(r.status===429||r.status===401||r.status===403){
  const seconds=Math.max(1,Number(r.headers.get('retry-after'))||((Date.parse(r.headers.get('retry-after'))-Date.now())/1000)||120)
  write('pause',Date.now()+seconds*1000)
  throw Error('Paused by provider')
 }
 if(r.status===404){queue.run(path);return}
 if(!r.ok)throw Error(String(r.status))
 const d=await r.json()
 if(group.length>1){
  for(const k of group){
   const season=d[k.slice(root.length+1)]
   if(season?.episodes){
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
  const combined=d.combined_credits||{}
  const films=[...(combined.cast||[]),...(combined.crew||[]).filter(x=>['Director','Creator'].includes(x.job))]
   .filter(x=>!x.adult&&['movie','tv'].includes(x.media_type)&&(x.name||x.title))
   .map(({id,title,name,media_type,poster_path,backdrop_path,first_air_date,release_date,character,job})=>({id,title,name,media_type,poster_path,backdrop_path,first_air_date,release_date,role:character||job}))
  write(path,{name:d.name,profile_path:d.profile_path||who.profile_path,biography:d.biography,films})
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
   if(season?.episodes)write(path+'/season/'+n,{episodes:episodes(season)})
  }
  for(const s of d.seasons||[]){
   const k=path+'/season/'+s.season_number
   if(s.season_number>5&&s.episode_count&&(!existing.get(k)||s.season_number===d.number_of_seasons))db.prepare('insert or ignore into queue values(?)').run(k)
  }
  const {id,title,name,overview,poster_path,backdrop_path,release_date,first_air_date,vote_average,genres,runtime,number_of_seasons,number_of_episodes,original_language,status,tagline,seasons}=d
  write(path,{id,title,name,overview,poster_path,backdrop_path,release_date,first_air_date,vote_average,genres,runtime,number_of_seasons,number_of_episodes,original_language,status,tagline,
   media_type:path.split('/')[0],seasons:seasons?.map(({season_number,name,episode_count})=>({season_number,name,episode_count})),
   director_id:d.created_by?.[0]?.id||d.credits?.crew?.find(p=>p.job==='Director')?.id,
   vote_count:d.vote_count,
   director:d.created_by?.[0]?.name||d.credits?.crew?.find(p=>p.job==='Director')?.name,
   cast:d.credits?.cast?.map(({id,name,character,profile_path})=>({id,name,character,profile_path})),
   similar:d.similar?.results?.filter(x=>x.poster_path&&!x.adult).slice(0,12),
   trailers:d.videos?.results?.filter(x=>x.type==='Trailer'&&x.site==='YouTube').map(({key,name,official})=>({key,name,official})),
   trailer:d.videos?.results?.find(x=>x.type==='Trailer'&&x.site==='YouTube')?.key})
 }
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
 while(running>=3)await wait(100)
 if(pause())return
 running++;flight.add(pool(path))
 sync(path).catch(async e=>{console.warn(path,e.message);if(!pause()){await wait(15000);queue.run(path)}}).finally(()=>{running--;flight.delete(pool(path))})
 if(++count%25===0)console.log('Requests',count)
 await wait(Math.max(1000,Math.ceil(60000/(Number(process.env.TMDB_PER_MINUTE)||135)),Math.ceil(1000/(Number(process.env.TMDB_PER_SECOND)||3))))
}
if(!process.env.TMDB_API_KEY)throw Error('Missing key')
if(process.argv.includes('--warm')){
 const rows=db.prepare("select substr(k,9) k from media where k glob 'summary/*' order by json_extract(body,'$.popularity') desc").all()
 for(const {k} of rows){
  if(!existing.get(k))db.prepare('insert or ignore into queue values(?)').run(k)
 }
 write('daily',Date.now())
}
if(process.argv.includes('--daily')){
 for(const path of jobs){
  if(existing.get(path)?.updated>Date.now()-20*3600000)continue
  await launch(path)
 }
}
if(process.argv.includes('--worker')){
 process.on('disconnect',()=>process.exit())
 let due=0,scanAt=0
 function daily(){
  const now=new Date()
  due=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1,9)
  if(now.getUTCHours()<9)due-=86400000
  const last=due-86400000
  if((existing.get('daily')?.updated||0)>=last)return
  db.exec('begin immediate')
  const push=db.prepare('insert or ignore into queue(rowid,k) select coalesce(min(rowid),0)-1,? from queue')
  for(const path of [...jobs].reverse())push.run(path)
  // Extend the original twelve-credit records gradually alongside new releases.
  const upgrade=db.prepare("select k from media where (k glob 'movie/[0-9]*' or k glob 'tv/[0-9]*') and k not like '%/season/%' and json_array_length(body,'$.cast')=12 and json_extract(body,'$.cast[0].id') is null limit 250")
  for(const {k} of upgrade.all())db.prepare('insert or ignore into queue values(?)').run(k)
  write('daily',last)
  db.exec('commit')
 }
 for(;;){
  if(Date.now()>=due)daily()
  if(pause()){await wait(5000);continue}
  const row=db.prepare('select k from queue order by rowid limit 300').all().find(x=>!flight.has(pool(x.k)))
  if(row)await launch(row.k)
  else if(!running&&Date.now()>scanAt&&process.env.BACKFILL!=='off'){
   const next=JSON.parse(db.prepare("select body from media where k='cursor'").get()?.body||'{}').next||0
   scanAt=Math.max(next,Date.now()+5000)
   if(next<=Date.now()){
    refill(db)
    const updateCursor=db.prepare('update media set body=? where k=?')
    updateCursor.run(JSON.stringify({...JSON.parse(db.prepare("select body from media where k='cursor'").get().body),next:Date.now()+30000}), 'cursor')
   }
  }else await wait(running?200:1500)
 }
}
while(running)await wait(200)
db.close()
