import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {credits,personKey} from '../src/people.js'

test('actor and co-director keep both roles, distinct people with the same name stay separate',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec('create table media(k text primary key,body text,updated integer)')
 const lookup=credits(db)
 const actor={name:'Sam',id:1,character:'Pilot'}
 const other={name:'Sam',id:2}
 const movie={id:12,title:'Example',media_type:'movie',cast:[actor],directors:[actor,other],runtime:82,genres:[{id:35}]}
 db.prepare('insert into media values(?,?,1)').run('movie/12',JSON.stringify(movie))
 lookup.update()
 assert.equal(lookup(personKey(actor)).films[0].role,'Pilot / Director')
 assert.equal(lookup(personKey(other)).films[0].role,'Director')
 assert.equal(personKey(actor),personKey({...actor,profile_path:'/new.jpg'}))
 db.close()
})

test('local picker only offers distinct movies matching the mood and time',async t=>{
 process.env.STREAMIT_TEST='1'
 const {local}=await import('../src/library.js')
 const params=new URLSearchParams()
 const ids=local('pick/90/35',params).results
 if(!ids.length)return t.skip('No indexed comedies available')
 assert.equal(new Set(ids).size,ids.length)
 for(const id of ids){
  const movie=local('movie/'+id,params)
  assert.ok(movie.runtime<=90&&movie.runtime>=45)
  assert.ok(movie.genres.some(g=>g.id===35))
 }
})
