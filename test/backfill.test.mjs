import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,mkdtempSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {refill,repair} from '../scripts/backfill.mjs'

function temp(){
 mkdirSync('.qa',{recursive:true})
 return mkdtempSync('.qa/import-')
}
function open(file=':memory:'){
 const db=new DatabaseSync(file)
 db.exec('create table media(k text primary key,body text,updated integer);create table queue(k text primary key)')
 return db
}
test('completed side stays parked, next scan waits a day',()=>{
 const filename=temp()+'/titles.sqlite'
 const idx=new DatabaseSync(filename)
 idx.exec('create table titles(id integer);insert into titles values (1),(-1),(-2),(-3),(-4),(-5),(-6),(-7),(-8),(-9),(-10),(-11)')
 idx.close()
 const db=open()
 const cursor=()=>JSON.parse(db.prepare("select body from media where k='cursor'").get().body)
 assert.equal(refill(db,filename),6)
 db.exec('delete from queue')
 assert.equal(refill(db,filename),5)
 assert.equal(cursor().movie,null)
 assert.equal(refill(db,filename),1)
 assert.equal(cursor().movie,null)
 refill(db,filename)
 assert.ok(cursor().next>Date.now()+86300000)
 assert.equal(refill(db,filename),0)
 db.close()
})
test('repair schedules missing directors, vote counts and seasons',()=>{
 const db=open()
 db.exec(`insert into media values ('movie/1','{"vote_count":1}',1),('movie/2','{"directors":[]}',2),('tv/3','{"directors":[],"vote_count":0,"seasons":[{"season_number":1,"episode_count":5}]}',3)`)
 repair(db)
 assert.deepEqual(db.prepare('select k from queue order by k').all().map(r=>r.k),['movie/1','movie/2','tv/3/season/1'])
 db.close()
})
test('transient errors persist while a missing first season gets a separate request',async()=>{
 const cwd=temp()
 const db=open(cwd+'/media.sqlite')
 db.exec("insert into queue values ('movie/11'),('tv/22')")
 db.prepare("insert into media values('daily','0',?)").run(Date.now())
 const source=`
 process.argv.push('--worker')
 globalThis.fetch=async url=>{
  if(url.pathname.endsWith('movie/11'))return new Response('{}',{status:503})
  if(url.pathname.endsWith('/season/1'))return Response.json({episodes:[{name:'Pilot',episode_number:1}]})
  return Response.json({id:22,name:'Example',seasons:[{season_number:1,episode_count:1}]})
 }
 await import('${new URL('../scripts/sync.mjs',import.meta.url).href}')
 `
 const child=spawn(process.execPath,['--input-type=module','-e',source],{cwd,env:{...process.env,TMDB_API_KEY:'test',BACKFILL:'off',TMDB_PER_MINUTE:'60',TMDB_PER_SECOND:'1'}})
 let err=''
 child.stderr.on('data',d=>err+=d)
 try{
  const read=db.prepare("select body from media where k='tv/22/season/1'")
  for(let i=0;i<80&&!read.get()&&child.exitCode===null;i++)await wait(100)
  assert.ok(read.get(),err)
  assert.equal(JSON.parse(read.get().body).episodes[0].name,'Pilot')
  assert.ok(db.prepare("select due from retries where k='movie/11'").get().due>Date.now())
  assert.equal(db.prepare('select k from queue').get().k,'movie/11')
 }finally{child.kill();db.close()}
})
