import {DatabaseSync} from 'node:sqlite'
import {existsSync,readFileSync,statfsSync} from 'node:fs'

// Sweep a bounded slice of old imports without locking writers for a full catalog scan.
export function repair(db){
 const now=Date.now()
 const cursor=JSON.parse(db.prepare("select body from media where k='repair'").get()?.body||'{}')
 if(cursor.next>now||db.prepare('select 1 from queue limit 1 offset 100').get())return
 const end=cursor.end??db.prepare('select max(rowid) n from media').get().n
 if(!end)return
 const rows=db.prepare('select rowid,k from media where rowid>? and rowid<=? order by rowid limit 256').all(cursor.after||0,end)
 const get=db.prepare('select body from media where k=?')
 const missing=db.prepare('select 1 from media where k=?')
 const jobs=[]
 let after=end
 for(const {rowid,k} of rows){
  after=rowid
  if(!/^(tv|movie)\/\d+$/.test(k))continue
  const d=JSON.parse(get.get(k).body)
  if(!Array.isArray(d.directors)||d.vote_count==null||(d.cast?.length===12&&!d.cast[0].id)){
   jobs.push(k)
  }else for(const s of d.seasons||[]){
   const season=k+'/season/'+s.season_number
   if(s.season_number>0&&s.episode_count&&!missing.get(season))jobs.push(season)
  }
  if(jobs.length>=8)break
 }
 const push=db.prepare('insert or ignore into queue values(?)')
 db.exec('begin immediate')
 try{
  for(const k of jobs)push.run(k)
  const state=after>=end?{next:now+86400000}:{after,end,next:now+60000}
  db.prepare("insert or replace into media values('repair',?,?)").run(JSON.stringify(state),now)
  db.exec('commit')
 }catch(e){db.exec('rollback');throw e}
}

// Walk the signed ID index in both directions. Popularity changes on every export.
export function refill(db,filename=existsSync('.index-current')&&readFileSync('.index-current','utf8')==='titles-next.sqlite'?'titles-next.sqlite':'titles.sqlite'){
 if(!existsSync(filename))return false
 const disk=statfsSync('.')
 if(disk.bavail*disk.bsize<5*1024**3)return false
 const get=db.prepare('select body from media where k=?')
 const has=db.prepare('select 1 from media where k=?')
 const put=db.prepare('insert or replace into media values(?,?,?)')
 const push=db.prepare('insert or ignore into queue values(?)')
 const saved=JSON.parse(get.get('cursor')?.body||'{"movie":0,"tv":0}')
 if(saved.next>Date.now())return 0
 // Null means this half of the index has finished. Keep it parked until both finish.
 const state={movie:0,tv:0,...saved,next:0}
 const idx=new DatabaseSync(filename,{readOnly:true})
 let added=0
 try{
  db.exec('begin immediate')
  for(const kind of ['movie','tv']){
   if(state[kind]===null)continue
   const movie=kind==='movie'
   const rows=idx.prepare('select id from titles where id '+(movie?'>? order by id':'<? order by id desc')+' limit 256').all(state[kind])
   if(!rows.length)state[kind]=null
   let n=0
   for(const {id} of rows){
    state[kind]=id
    const path=kind+'/'+Math.abs(id)
    if(!has.get(path))n+=push.run(path).changes
    if(n===(movie?24:5))break
   }
   added+=n
  }
  if(state.movie===null&&state.tv===null){
   state.movie=0;state.tv=0;state.next=Date.now()+86400000
  }
  put.run('cursor',JSON.stringify(state),Date.now())
  db.exec('commit')
  return added
 }catch(e){db.exec('rollback');throw e}finally{idx.close()}
}
