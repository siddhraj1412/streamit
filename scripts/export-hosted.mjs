import {DatabaseSync} from 'node:sqlite'
import {writeFileSync} from 'node:fs'
import {personKey} from '../src/people.js'
import {local} from '../src/library.js'
const db=new DatabaseSync('media.sqlite',{readOnly:true})
const read=db.prepare('select body from media where k=?')
const get=k=>JSON.parse(read.get(k)?.body||'null')
const fixed={}
const titles=new Map()
function add(d){
 if(!d?.id||!['movie','tv'].includes(d.media_type))return
 const k=d.media_type+'/'+d.id
 if(!titles.has(k))titles.set(k,d)
}
for(const k of ['trending/all/week','movie/popular','tv/popular','rated/movie','rated/tv','rated/anime',...Array.from({length:10},(_,i)=>'shelves/'+i)]){
 const data=local(k,new URLSearchParams())
 fixed[k]=data
 for(const row of data.shelves||[data])row.results.forEach(add)
}
fixed.featured=fixed['trending/all/week'].results.filter(x=>x.backdrop_path&&x.overview).slice(0,12)
fixed.pair=local('pair',new URLSearchParams())
for(const pair of fixed.pair.results)pair.films.forEach(add)
for(const {body} of db.prepare("select body from media where k glob 'summary/*'").iterate())add(JSON.parse(body))
for(const {body} of db.prepare('select body from listings where json_extract(body,?)>500 order by json_extract(body,?) desc limit 2500').iterate('$.vote_count','$.vote_count'))add(JSON.parse(body))
const entries=[]
for(const [k,seed] of titles){
 const d=get(k)||seed
 const {id,media_type,title,name,release_date,first_air_date,poster_path,backdrop_path,runtime,vote_average,vote_count,overview,genres,genre_ids,trailer,original_language,number_of_seasons,number_of_episodes}=d
 const cast=(d.cast||[]).slice(0,8).map(x=>({...x,slug:x.id?String(x.id):personKey(x)}))
 const directors=(d.directors?.length?d.directors:d.director?[{name:d.director,id:d.director_id}]:[]).map(x=>({...x,slug:x.id?String(x.id):personKey(x)}))
 entries.push({id,media_type,title,name,release_date,first_air_date,poster_path,backdrop_path,runtime,vote_average,vote_count,overview,genres,genre_ids:genre_ids||genres?.map(g=>g.id),trailer,original_language,number_of_seasons,number_of_episodes,cast,directors,seasons:d.seasons?.map(s=>({season_number:s.season_number,episode_count:s.episode_count}))})
}
writeFileSync('seed/hosted.json',JSON.stringify({fixed,entries}))
console.log(entries.length)
