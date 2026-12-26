import data from '../seed/hosted.json' with {type:'json'}
const byKey=new Map(data.entries.map(d=>[d.media_type+'/'+d.id,d]))
const date=d=>d.release_date||d.first_air_date||''
function card(d){
 const {id,media_type,title,name,release_date,first_air_date,poster_path,backdrop_path,runtime,genre_ids}=d
 return {id,media_type,title,name,release_date,first_air_date,poster_path,backdrop_path,runtime,genre_ids}
}
function details(d,type){
 const directors=d.directors|| (d.created_by?.length?d.created_by:d.credits?.crew?.filter(x=>x.job==='Director')||[]).map(x=>({...x,slug:String(x.id)}))
 const cast=d.cast||d.credits?.cast?.map(x=>({...x,slug:String(x.id)}))||[]
 const {credits,videos,...rest}=d
 return {...rest,media_type:type,directors,cast,director:directors[0]?.name,directorSlug:directors[0]?.slug,
 trailer:d.trailer||videos?.results?.find(x=>x.site==='YouTube'&&x.type==='Trailer')?.key,
 similar:d.similar?.results?.filter(x=>!x.adult&&x.poster_path).map(x=>({...x,media_type:type}))}
}
function fallback(path,p){
 const [kind,id,sub,num]=path.split('/')
 if(kind==='person'){
  const films=[]
  let person
  for(const d of data.entries){
   const c=[...d.cast,...d.directors].find(x=>x.slug===id)
   if(c){person=c;films.push({...card(d),role:c.character||'Director'})}
  }
  return person&&{...person,films}
 }
 if(kind==='tv'||kind==='movie'){
  const d=byKey.get(kind+'/'+id)
  if(!d)return null
  if(sub){
   const n=d.seasons?.find(x=>x.season_number===+num)?.episode_count||0
   return {episodes:Array.from({length:Math.min(500,n)},(_,i)=>({episode_number:i+1,name:'Episode '+(i+1)}))}
  }
  return details(d,kind)
 }
 if(kind==='tonight'||kind==='pick'){
  const pool=data.entries.filter(d=>d.media_type==='movie'&&d.runtime>=45&&d.runtime<=+id&&d.poster_path&&(!+sub||d.genre_ids?.includes(+sub)))
  for(let i=pool.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1))
   ;[pool[i],pool[j]]=[pool[j],pool[i]]
  }
  return {results:kind==='pick'?pool.slice(0,48).map(d=>d.id):pool.slice(0,16).map(card)}
 }
 const page=Number(p.get('page')||1),q=(p.get('query')||'').toLowerCase()
 const type=kind==='discover'?id:p.get('type')
 const year=p.get(type==='tv'?'first_air_date_year':'primary_release_year')
 const list=data.entries.filter(d=>(!type||d.media_type===type)&&(!year||date(d).startsWith(year))&&
 (!q||(d.name||d.title||'').toLowerCase().includes(q))&&(!p.get('with_genres')||d.genre_ids?.includes(+p.get('with_genres')))&&
 (!p.get('vote_average.gte')||d.vote_average>=+p.get('vote_average.gte')))
 const sort=p.get('sort_by')||''
 if(sort.startsWith('vote'))list.sort((a,b)=>b.vote_average-a.vote_average)
 if(sort.includes('date'))list.sort((a,b)=>date(b).localeCompare(date(a)))
 return {results:list.slice((page-1)*20,page*20).map(card),total_pages:Math.ceil(list.length/20),total_results:list.length}
}
async function provider(path,p){
 const [kind,id,sub]=path.split('/')
 if(!process.env.TMDB_API_KEY||kind==='pick'||kind==='tonight'||(kind==='person'&&!/^\d{1,9}$/.test(id)))return
 const type=p.get('type')
 const url=new URL('https://api.themoviedb.org/3/'+(kind==='search'&&['movie','tv'].includes(type)?'search/'+type:path))
 url.searchParams.set('api_key',process.env.TMDB_API_KEY)
 if(kind==='person')url.searchParams.set('append_to_response','combined_credits')
 else if(kind==='search'||kind==='discover'){
  for(const k of ['query','page','sort_by','with_genres','primary_release_year','first_air_date_year','vote_average.gte'])if(p.get(k))url.searchParams.set(k,p.get(k))
  if(kind==='discover'&&p.get('sort_by')==='vote_average.desc')url.searchParams.set('vote_count.gte',id==='tv'?500:1000)
 }else if(!sub)url.searchParams.set('append_to_response','credits,videos,similar')
 const r=await fetch(url,{signal:AbortSignal.timeout(5000)})
 if(!r.ok)return
 const d=await r.json()
 if(d.adult)return
 if(kind==='person'){
  const films=new Map()
  for(const x of [...d.combined_credits.cast,...d.combined_credits.crew]){
   if(x.adult)continue
   const key=x.media_type+'/'+x.id
   const role=[...new Set([films.get(key)?.role,x.character||x.job].filter(Boolean))].join(' / ')
   films.set(key,{...card(x),role,popularity:x.popularity})
  }
  return {name:d.name,profile_path:d.profile_path,biography:d.biography,films:[...films.values()].sort((a,b)=>b.popularity-a.popularity)}
 }
 if(d.results)return {...d,results:d.results.filter(x=>x.media_type!=='person'&&!x.adult).map(x=>card({...x,media_type:x.media_type||(kind==='search'?type:id)}))}
 return sub?d:details(d,kind)
}
export default async function handler(req,res){
 const p=new URL(req.url,'https://localhost').searchParams
 const path=p.get('route')||''
 if(req.method!=='GET'||req.url.length>512||! /^(search\/multi|discover\/(movie|tv)|person\/(\d{1,9}|[a-f0-9]{20})|(movie|tv)\/\d{1,9}|tv\/\d{1,9}\/season\/\d{1,4}|tonight\/\d{2,3}|pick\/\d{2,3}\/\d{1,5})$/.test(path))return res.status(404).json({})
 const live=await provider(path,p).catch(()=>null)
 const result=live||fallback(path,p)
 if(!result)return res.status(404).json({})
 res.setHeader('Cache-Control',path.startsWith('search/')?'private, max-age=120':'public, max-age=300, s-maxage=21600, stale-while-revalidate=86400')
 res.json(result)
}
