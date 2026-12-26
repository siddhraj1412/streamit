import {createHash} from 'node:crypto'
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,20)
export const personKey=x=>hash(x.id?'tmdb/'+x.id:x.name+'|'+(x.profile_path||''))
export function members(d){
 const directors=d.directors?.length?d.directors:d.director?[{name:d.director,id:d.director_id}]:[]
 return [...(d.cast||[]),...directors.map(p=>({...p,character:d.media_type==='tv'?'Creator':'Director'}))]
}
export function credits(db){
 db.exec(`create table if not exists credits(person text, title text, role text, primary key(person,title));
 create index if not exists credit_title on credits(title);
 create table if not exists indexed(title text primary key,stamp integer);
 create table if not exists changed(k text primary key);
 create table if not exists listings(k text primary key,body text);
 create table if not exists aliases(old text primary key,person text);
 create trigger if not exists mark_title after insert on media
 when (new.k glob 'movie/[0-9]*' or new.k glob 'tv/[0-9]*') and new.k not like '%/season/%'
 begin insert or replace into changed values(new.k);end;`)
 if(!db.prepare("select 1 from indexed where title='v3'").get()){
  db.exec("begin immediate;insert or ignore into changed select k from media where (k glob 'movie/[0-9]*' or k glob 'tv/[0-9]*') and k not like '%/season/%';insert or ignore into indexed values('v3',0);commit")
 }
 const insert=db.prepare('insert or replace into credits values(?,?,?)')
 const alias=db.prepare('insert or ignore into aliases values(?,?)')
 const resolve=db.prepare('select person from aliases where old=?')
 const listing=db.prepare('insert or replace into listings values(?,?)')
 const clear=db.prepare('delete from credits where title=?')
 const missing=db.prepare('select k,body from changed join media using(k) limit 32')
 const done=db.prepare('delete from changed where k=?')
 function update(){
  if(!db.prepare('select 1 from changed limit 1').get())return
  db.exec('begin immediate')
  try{
   for(const {k,body} of missing.all()){
    clear.run(k)
    const d=JSON.parse(body)
    const roles=new Map()
    for(const c of members(d)){
     const id=personKey(c)
     if(c.id)alias.run(personKey({...c,id:null}),id)
     roles.set(id,[roles.get(id),c.character].filter(Boolean).join(' / '))
    }
    for(const [id,role] of roles)insert.run(id,k,role)
    const {id,title,name,media_type,poster_path,backdrop_path,release_date,first_air_date,runtime,popularity,vote_count,vote_average,original_language}=d
    listing.run(k,JSON.stringify({id,title,name,media_type,poster_path,backdrop_path,release_date,first_air_date,runtime,popularity,vote_count,vote_average,original_language,genre_ids:d.genres?.map(g=>g.id)}))
    done.run(k)
   }
   db.exec('commit')
  }catch(e){db.exec('rollback');throw e}
 }
 const read=db.prepare('select body,role from credits join listings on k=title where person=?')
 const lookup=id=>{
  const films=read.all(id).map(({body,role})=>({...JSON.parse(body),role}))
  if(!films.length)return null
  const first=db.prepare('select body from credits join media on k=title where person=? limit 1').get(id)
  const person=members(JSON.parse(first.body)).find(x=>personKey(x)===id)
  return person?{...person,films}:null
 }
 lookup.resolve=id=>resolve.get(id)?.person||id
 lookup.update=update
 return lookup
}
