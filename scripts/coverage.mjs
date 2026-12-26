import {DatabaseSync} from 'node:sqlite'
const db=new DatabaseSync('media.sqlite')
db.exec('pragma busy_timeout=5000')
const stats={movies:0,cast:0,trailers:0,complete:0,shows:0,seasons:0,episodes:0,missing:0}
const keys=new Set(db.prepare("select k from media where k glob 'tv/*/season/*'").all().map(r=>r.k))
const insert=db.prepare("insert or ignore into queue(k) values (?)")
for(const {k,body} of db.prepare("select k,body from media where k glob 'movie/[0-9]*' or (k glob 'tv/[0-9]*' and k not like '%/season/%')").all()){
 const d=JSON.parse(body)
 if(d.episodes){stats.seasons++;stats.episodes+=d.episodes.length;continue}
 if(d.title){
  stats.movies++
  if(d.cast?.length)stats.cast++
  if(d.trailer)stats.trailers++
  if(d.trailer&&d.cast?.length&&d.overview&&d.runtime&&d.director&&d.genres?.length&&d.poster_path&&d.backdrop_path&&d.release_date)stats.complete++
 }else{
  stats.shows++
  for(const s of d.seasons||[]){
   const path=k+'/season/'+s.season_number
   if(s.season_number&&s.episode_count&&!keys.has(path)){
    stats.missing++
    if(process.argv.includes('--enqueue'))insert.run(path)
   }
  }
 }
}
stats.seasons=keys.size
const counts=db.prepare("select sum(json_array_length(body,'$.episodes')) n,sum(json_array_length(body,'$.episodes')=0) empty from media where k glob 'tv/*/season/*'").get()
stats.episodes=counts.n
stats.emptySeasons=counts.empty
console.log({...stats,queue:db.prepare('select count(*) n from queue').get().n})
