import {DatabaseSync} from 'node:sqlite'
import {existsSync,readFileSync,statfsSync} from 'node:fs'

// Walk the signed ID index in both directions. Popularity changes on every export.
export function refill(db){
 const filename=existsSync('.index-current')&&readFileSync('.index-current','utf8')==='titles-next.sqlite'?'titles-next.sqlite':'titles.sqlite'
 if(!existsSync(filename))return false
 const disk=statfsSync('.')
 if(disk.bavail*disk.bsize<5*1024**3)return false
 const idx=new DatabaseSync(filename,{readOnly:true})
 const get=db.prepare('select body from media where k=?')
 const put=db.prepare('insert or replace into media values(?,?,?)')
 const push=db.prepare('insert or ignore into queue values(?)')
 const saved=JSON.parse(get.get('cursor')?.body||'{"movie":0,"tv":0}')
 const state=saved.next&&saved.next>Date.now()?null:{movie:saved.movie??0,tv:saved.tv??0}
 if(!state)return 0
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
    if(!get.get(path))n+=push.run(path).changes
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
