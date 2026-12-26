import {DatabaseSync} from 'node:sqlite'
import {createReadStream,existsSync,readFileSync,renameSync,mkdirSync} from 'node:fs'
import {createGunzip} from 'node:zlib'
import {createInterface} from 'node:readline'
import {pipeline} from 'node:stream/promises'
import {createWriteStream} from 'node:fs'
import {normalize} from '../src/normalize.js'
mkdirSync('.qa',{recursive:true})
const date=new Date(Date.now()-(new Date().getUTCHours()<9?86400000:0)).toISOString().slice(0,10).split('-')
const stamp=[date[1],date[2],date[0]].join('_')
const db=new DatabaseSync('.qa/build.sqlite')
db.exec(`pragma journal_mode=off;pragma synchronous=off;pragma temp_store=memory;pragma cache_size=-96000;
drop table if exists raw;drop table if exists titles;drop table if exists words;
create temp table raw(id integer,title text,p real);
create table titles(id integer,title text,term text);
create virtual table words using fts5(term,content='titles',prefix='2 3',detail=none);
begin;`)
const insert=db.prepare('insert into raw values(?,?,?)')
for(const [name,sign] of [['movie',1],['tv_series',-1]]){
 const file='.qa/'+name+'.gz'
 if(!process.argv.includes('--cached')){
  const response=await fetch('https://files.tmdb.org/p/exports/'+name+'_ids_'+stamp+'.json.gz',{signal:AbortSignal.timeout(1200000)})
  if(!response.ok)throw Error('Export HTTP '+response.status)
  await pipeline(response.body,createWriteStream(file))
 }
 let count=0
 for await(const line of createInterface({input:createReadStream(file).pipe(createGunzip())})){
  const d=JSON.parse(line),title=d.original_title||d.original_name
  if(!title||d.adult||d.video)continue
  insert.run(sign*d.id,title,d.popularity||0)
  count++
 }
 console.log(name,count)
 if(count<100000)throw Error('Incomplete export')
}
db.function('normalize',normalize)
db.exec(`insert into titles select id,title,normalize(title) from raw order by p desc;
create index by_id on titles(id);create index exact on titles(term);
insert into words(rowid,term) select rowid,term from titles;
insert into words(words) values('optimize');commit;`)
console.log(db.prepare('select count(*) as titles from titles').get())
db.close()
renameSync('.qa/build.sqlite',process.argv.includes('titles-next.sqlite')?'titles-next.sqlite':'titles.sqlite')

