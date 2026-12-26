import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtempSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {once} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as wait} from 'node:timers/promises'
import {gunzipSync} from 'node:zlib'
import {encode} from '../src/catalog-cache.js'

test('compressed and uncompressed versions agree',()=>{
 const cached=encode({results:[1,2,3]})
 assert.deepEqual(gunzipSync(cached.gzip),cached.data)
})
test('daily job persists the queue and honors Retry-After without contacting TMDB',async()=>{
 mkdirSync('.qa',{recursive:true})
 const cwd=resolve(mkdtempSync('.qa/check-'))
 const url=new URL('../scripts/sync.mjs',import.meta.url).href
 const source=`
 process.argv.push('--worker')
 globalThis.fetch=async()=>{console.log('call');return new Response('{}',{status:429,headers:{'Retry-After':'60'}})}
 await import('${url}')
 `
 const child=spawn(process.execPath,['--input-type=module','-e',source],{cwd,env:{...process.env,TMDB_API_KEY:'test'}})
 let output=''
 child.stdout.on('data',d=>output+=d)
 try{
  await wait(1800)
  const db=new DatabaseSync(cwd+'/media.sqlite',{readOnly:true})
  assert.ok(db.prepare('select count(*) n from queue').get().n>120)
  const read=db.prepare('select body from media where k=?')
  assert.ok(Number(read.get('pause').body)>Date.now())
  assert.ok(Number(read.get('daily').body)<=Date.now())
  assert.equal(output.trim(),'call')
  db.close()
 }finally{child.kill()}
})
