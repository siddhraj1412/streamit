import {createHash} from 'node:crypto'
export const personKey=x=>createHash('sha256').update(x.name+'|'+(x.profile_path||'')).digest('hex').slice(0,20)
export function credits(db){
 db.exec('create table if not exists credits(person text, title text, role text, primary key(person,title));create index if not exists credit_title on credits(title);create table if not exists indexed(title text primary key,stamp integer)')
 db.exec(`create table if not exists changed(k text primary key);
 create trigger if not exists mark_title after insert on media
 when (new.k glob 'movie/[0-9]*' or new.k glob 'tv/[0-9]*') and new.k not like '%/season/%'
 begin insert or replace into changed values(new.k);end;`)
 if(!db.prepare("select 1 from indexed where title='v2'").get()){
  db.exec("insert or ignore into changed select k from media where (k glob 'movie/[0-9]*' or k glob 'tv/[0-9]*') and k not like '%/season/%';insert into indexed values('v2',0)")
 }
 const insert=db.prepare('insert or replace into credits values(?,?,?)')
 const mark=db.prepare('insert or replace into indexed values(?,?)')
 const clear=db.prepare('delete from credits where title=?')
 const missing=db.prepare("select k,body,updated from changed join media using(k) limit 250")
 const done=db.prepare('delete from changed where k=? and exists(select 1 from media where k=? and updated=?)')
 function update(){
  const rows=missing.all()
  if(!rows.length)return
  db.exec('begin immediate')
  try{
   for(const {k,body,updated} of rows){
    clear.run(k)
    for(const c of members(JSON.parse(body)))insert.run(personKey(c),k,c.character||'')
    done.run(k,k,updated)
    mark.run(k,updated)
   }
   db.exec('commit')
  }catch(e){db.exec('rollback');throw e}
 }
 while(db.prepare('select 1 from changed limit 1').get())update()
 const read=db.prepare('select body,role from credits join media on k=title where person=?')
 return id=>{
  let rows=read.all(id)
  update();rows=read.all(id)
  let person
  const films=rows.map(({body,role})=>{
   const d=JSON.parse(body)
   person??=members(d).find(x=>personKey(x)===id)
   const {id:tmdb,title,name,media_type,poster_path,backdrop_path,release_date,first_air_date}=d
   return {id:tmdb,title,name,media_type,poster_path,backdrop_path,release_date,first_air_date,role}
  }).sort((a,b)=>(b.release_date||b.first_air_date||'').localeCompare(a.release_date||a.first_air_date||''))
  return person?{...person,films}:null
 }
}
export function members(d){
 const people=[...(d.cast||[])]
 if(d.director)people.push({name:d.director,id:d.director_id,character:d.media_type==='tv'?'Creator':'Director'})
 return people
}
