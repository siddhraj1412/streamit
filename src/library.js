import {rated,chaptersFor} from './shelves.js'
import {credits,personKey} from './people.js'
import {DatabaseSync} from 'node:sqlite'
import {fork} from 'node:child_process'
import {statSync,existsSync,renameSync,writeFileSync} from 'node:fs'
import {titleById,reopen,indexFile} from './search.js'
import seed from '../seed/catalog.json' with {type:'json'}
import highlights from '../seed/highlights.json' with {type:'json'}
const testing=process.env.STREAMIT_TEST==='1'
const db=new DatabaseSync('media.sqlite')
db.exec('pragma busy_timeout=5000;pragma journal_mode=wal;create table if not exists media(k text primary key,body text,updated integer);create table if not exists queue(k text primary key)')
const person=credits(db)
const pending=db.prepare('select 1 from changed limit 1')
setInterval(()=>{
 if(!pending.get())return
 try{person.update();if(!pending.get()&&library.length<100)next=0}catch(e){console.error(e.message)}
},100).unref()
const get=db.prepare('select body,updated from media where k=?')
const enqueue=db.prepare('insert or ignore into queue(rowid,k) select coalesce(min(rowid),0)-1,? from queue having count(*)<5000')
const base=new Map()
for(const d of [...Object.values(highlights),...Object.values(seed).flat()])base.set(d.media_type+'/'+d.id,d)
let baseListing=new Map()
let library=[],next=0,chapters
const orderings=new Map()
function refresh(){
 if(Date.now()<next)return
 const map=new Map(base)
 for(const row of db.prepare("select k,body from media where k glob 'summary/*'").iterate())map.set(row.k.slice(8),JSON.parse(row.body))
 for(const {k,body} of db.prepare("select k,body from listings order by rowid desc limit 50000").iterate()){
  const d=JSON.parse(body)
  if(d.poster_path)map.set(k,{...d,...map.get(k),runtime:d.runtime})
 }
 baseListing=map
 library=[...map.values()].filter(x=>x.poster_path&&!x.adult&&['movie','tv'].includes(x.media_type))
 chapters=null
 orderings.clear()
 next=Date.now()+600000
}
const genres={28:'Action',12:'Adventure',16:'Animation',35:'Comedy',80:'Crime',99:'Documentary',18:'Drama',10751:'Family',14:'Fantasy',27:'Horror',9648:'Mystery',10749:'Romance',878:'Science Fiction',53:'Thriller',10759:'Action & Adventure',10765:'Sci-Fi & Fantasy',10764:'Reality',10752:'War',36:'History',10402:'Music',37:'Western'}
function discover(type,p){
 refresh()
 const genre=Number(p.get('with_genres')),year=p.get(type==='tv'?'first_air_date_year':'primary_release_year'),min=Number(p.get('vote_average.gte')),sort=p.get('sort_by')||'popularity.desc'
 const date=d=>d.release_date||d.first_air_date||''
 const today=new Date().toISOString().slice(0,10)
 const order=type+sort
 if(!orderings.has(order)){
  const rows=library.filter(d=>d.media_type===type&&date(d)<=today&&(!sort.startsWith('vote')||d.vote_count>=(type==='tv'?500:1000)))
  if(sort.includes('date'))rows.sort((a,b)=>date(b).localeCompare(date(a)))
  else if(sort.startsWith('vote'))rows.sort((a,b)=>b.vote_average-a.vote_average)
  else rows.sort((a,b)=>(b.popularity||0)-(a.popularity||0))
  orderings.set(order,rows)
 }
 const bucket=order+'/'+genre
 if(genre&&!orderings.has(bucket)&&orderings.size<180)orderings.set(bucket,orderings.get(order).filter(d=>d.genre_ids?.includes(genre)))
 const pool=orderings.get(bucket)||(genre?orderings.get(order).filter(d=>d.genre_ids?.includes(genre)):orderings.get(order))
 const list=pool.filter(d=>(!year||date(d).startsWith(year))&&(!min||d.vote_average>=min))
 const page=Number(p.get('page')||1)
 return {results:list.slice((page-1)*20,page*20),total_pages:Math.ceil(list.length/20),total_results:list.length}
}
function schedule(key){
 if(!testing&&process.env.TMDB_API_KEY&&process.env.SYNC!=='off'){
  try{
   db.prepare('update queue set rowid=(select min(rowid)-1 from queue) where k=? and rowid>0').run(key)
   enqueue.run(key)
  }catch(e){if(e.errcode!==5)throw e}
 }
}
export function local(path,p){
 const [type,id,season,num]=path.split('/')
 if(type==='pair'){
  const pairs=db.prepare(`select person,min(title) a,max(title) b from credits
    where title glob 'movie/*' and role<>'Director'
    group by person having count(*)>=2 order by random() limit 12`).all()
  const results=[]
  for(const x of pairs){
   const films=[x.a,x.b].map(k=>JSON.parse(get.get(k).body))
   const cast=films[0].cast?.find(c=>personKey(c)===x.person)
   if(!cast||films.some(d=>!d.poster_path||!d.runtime||d.release_date>new Date().toISOString().slice(0,10)))continue
   results.push({actor:cast.name,slug:x.person,films:films.map(({id,title,runtime,poster_path,backdrop_path,media_type,release_date})=>({id,title,runtime,poster_path,backdrop_path,media_type,release_date}))})
  }
  return {results}
 }
 if(type==='discover')return discover(id,p)
 if(type==='person'){
  const resolved=person.resolve(id)
  path='person/'+resolved
  const base=person(resolved)
  const row=get.get(path)
  if(!base&&!row)return null
  if(!row||row.updated<Date.now()-7*86400000)schedule(path)
  const fresh=row?JSON.parse(row.body):{}
  const pending=!fresh.ranked&&!!base&&!testing&&!!process.env.TMDB_API_KEY&&process.env.SYNC!=='off'
  if(row&&pending)schedule(path)
  refresh()
  const unique=new Map()
  for(const d of [...(base?.films||[]),...(fresh.films||[])]){
   const k=d.media_type+'/'+d.id
   const prev=unique.get(k)
   const role=[...new Set([prev?.role,d.role].filter(Boolean).flatMap(x=>x.split(' / ')))].join(' / ')
   unique.set(k,{...prev,...d,role,poster_path:d.poster_path||prev?.poster_path})
  }
  const films=[...unique.values()]
  for(const film of films){
   const item=baseListing.get(film.media_type+'/'+film.id)
   film.popularity??=item?.popularity||0
   film.vote_count??=item?.vote_count||0
  }
  films.sort((a,b)=>b.popularity-a.popularity||b.vote_count-a.vote_count||(b.release_date||b.first_air_date||'').localeCompare(a.release_date||a.first_air_date||''))
  return {...base,...fresh,films,pending}
 }
 if(type==='rated'){refresh();return rated(library,id)}
 if(type==='shelves'){
  refresh()
  chapters??=chaptersFor(library)
  return chapters[+id]
 }
 if(type==='pick'){
  refresh()
  const today=new Date().toISOString().slice(0,10)
  const candidates=library.filter(d=>d.media_type==='movie'&&d.runtime>=45&&d.runtime<=+id&&d.release_date&&d.release_date<=today&&(!+season||d.genre_ids?.includes(+season)))
  // Smooth scores for films with few votes, then vary the shortlist between cache windows.
  const ranked=candidates.map(d=>{
   const n=d.vote_count||0
   const score=(n*(d.vote_average||0)+500*5.5)/(n+500)
   return {d,score:score+Math.random()*1.25}
  }).sort((a,b)=>b.score-a.score)
  return {results:ranked.slice(0,48).map(({d})=>d.id)}
 }
 if(type==='tonight'){
  const limit=Number(id)
  refresh()
  const today=new Date().toISOString().slice(0,10)
  const pool=library.filter(d=>d.media_type==='movie'&&d.runtime>=45&&d.runtime<=limit&&d.release_date&&d.release_date<=today)
  for(let i=0;i<Math.min(pool.length,16);i++){
   const j=i+Math.floor(Math.random()*(pool.length-i))
   ;[pool[i],pool[j]]=[pool[j],pool[i]]
  }
  return {results:pool.slice(0,16)}
 }
 const cached=get.get(path)
 if(cached){
  if(cached.updated<Date.now()-86400000&&Number(id))schedule(path)
  const data=JSON.parse(cached.body)
  if(data.director){
   data.directors=(data.directors?.length?data.directors:[{name:data.director,id:data.director_id}]).map(x=>({...x,slug:personKey(x)}))
   data.directorSlug=data.directors[0].slug
  }
  if(data.cast){
   for(const x of data.cast)x.slug=personKey(x)
  }
  return data
 }
 if(Array.isArray(seed[path]))return {results:seed[path]}
 const root=type+'/'+id
 const d=JSON.parse(get.get('summary/'+root)?.body||'null')||base.get(root)
 const title=d?.name||d?.title||titleById(type==='movie'?Number(id):-Number(id))
 if(!title)return null
 if(season){
  const info=JSON.parse(get.get(root)?.body||'null')?.seasons?.find(s=>s.season_number===Number(num))
  schedule(path)
  return {pending:true,episodes:Array.from({length:Math.min(info?.episode_count||0,500)},(_,i)=>({episode_number:i+1,name:'Episode '+(i+1)}))}
 }
 schedule(path)
 return {...d,id:Number(id),media_type:type,[type==='tv'?'name':'title']:title,genres:d?.genres||d?.genre_ids?.map(id=>({id,name:genres[id]})).filter(x=>x.name),pending:true}
}
export function updates(){
 if(testing||process.env.SYNC==='off')return
 let worker,building=false,retry=0
 const spawn=(file,args)=>fork(file,args,{stdio:['ignore','inherit','inherit','ipc']})
 function run(){
  if(!worker&&process.env.TMDB_API_KEY){
   worker=spawn('scripts/sync.mjs',['--worker'])
   worker.once('exit',()=>{worker=null})
  }
  const now=new Date()
  const due=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate(),9)
  if(building||Date.now()<retry||statSync(indexFile()).mtimeMs>=(Date.now()>=due?due:due-86400000))return
  building=true
  const dest=indexFile()==='titles.sqlite'?'titles-next.sqlite':'titles.sqlite'
  const child=spawn('scripts/index.mjs',[dest])
  child.once('exit',code=>{
   building=false;retry=Date.now()+3600000
   if(code!==0)return
   writeFileSync('.index.tmp',dest)
   renameSync('.index.tmp','.index-current')
   reopen();next=0
  })
 }
 run()
 setInterval(run,60000).unref()
 process.on('exit',()=>worker?.kill())
}
