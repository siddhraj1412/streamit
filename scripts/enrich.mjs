import {writeFileSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
const map={}
for(let page=1;page<=30;page++){
 for(const path of ['movie/popular','tv/popular','movie/top_rated','tv/top_rated']){
  const url=new URL('https://api.themoviedb.org/3/'+path)
  url.searchParams.set('page',page)
  url.searchParams.set('api_key',process.env.TMDB_API_KEY)
  await wait(550)
  const r=await fetch(url,{signal:AbortSignal.timeout(15000)})
  if(!r.ok)throw Error('Stopped on HTTP '+r.status)
  const {results}=await r.json()
  for(const d of results)if(!d.adult){
   const media_type=path.split('/')[0]
   map[media_type+'/'+d.id]={id:d.id,media_type,title:d.title,name:d.name,poster_path:d.poster_path,backdrop_path:d.backdrop_path,release_date:d.release_date,first_air_date:d.first_air_date,vote_average:d.vote_average}
  }
 }
 writeFileSync('seed/highlights.json',JSON.stringify(map))
 if(page%10===0)console.log(page,Object.keys(map).length)
}
