import {DatabaseSync} from 'node:sqlite'
import {normalize} from './normalize.js'
import highlights from '../seed/highlights.json' with {type:'json'}
import catalog from '../seed/catalog.json' with {type:'json'}

import {existsSync,readFileSync} from 'node:fs'
export const indexFile=()=>existsSync('.index-current')&&readFileSync('.index-current','utf8')==='titles-next.sqlite'?'titles-next.sqlite':'titles.sqlite'
let db,exact,prefix,words,byId
export function titleById(id){return byId.get(id)?.title}
export function reopen(){
 db?.close()
 db=new DatabaseSync(indexFile(),{readOnly:true})
 byId=db.prepare('select title from titles where id=?')
// A daily build writes the other file. Hold one read snapshot until reopen().
 db.exec('pragma cache_size=-24000;pragma mmap_size=268435456;begin')
exact=db.prepare('select id,title,term from titles where term=? limit 60')
prefix=db.prepare('select id,title,term from titles where term>? and term<? limit 64')
words=db.prepare('select id,title,term from titles where rowid in (select rowid from words where words match ? limit 180)')
}
reopen()
const aliases=new Map()
for(const d of [...Object.values(catalog).flat(),...Object.values(highlights)]){
 const id=(d.media_type==='tv'?-1:1)*d.id
 const title=d.title||d.name
 if(title&&d.media_type!=='person')aliases.set(id,{id,title,term:normalize(title),data:d})
}

// Limit alias scans to a short list even with thousands of translated names.
const buckets=new Map()
for(const row of aliases.values()){
 const keys=new Set(row.term.split(' ').map(w=>w.slice(0,2)))
 for(const k of keys){
  if(!buckets.has(k))buckets.set(k,[])
  buckets.get(k).push(row)
 }
}
export function search(params){
 const q=normalize(params.get('query')),page=Number(params.get('page')||1)
 const type=params.get('type')
 const matches=new Map()
 function add(row){
  if(type==='tv'&&row.id>0||type==='movie'&&row.id<0)return
  const score=row.term===q?0:row.term.startsWith(q)?1:row.term.includes(q)?2:3
  if(matches.has(row.id)&&matches.get(row.id).score<=score)return
  matches.set(row.id,{score,row})
 }
 if(q){
  for(const row of exact.all(q))add(row)
  const first=q.split(' ')[0].slice(0,2)
  for(const row of buckets.get(first)||[])if(row.term.includes(q))add(row)
  // FTS5 unicode61 splits combining marks in some scripts. Supply individual
  // terms rather than quoted phrases, which a detail=none index cannot run.
  const tokens=(q.match(/[\p{L}\p{N}]+/gu)||[]).slice(0,16)
  const query=tokens.map((s,i)=>s+(i===tokens.length-1&&s.length>=2?'*':'')).join(' ')
  const hasExact=[...matches.values()].some(x=>x.score===0)
  if(!hasExact||q.length<6){
   const addPrefix=()=>{for(const row of prefix.all(q,q+'\u{10ffff}'))add(row)}
   if(hasExact||q.length>=4)addPrefix()
   if(query&&!hasExact&&(q.length<4||matches.size<3)){
    for(const row of words.all(query))add(row)
   }
   if(!matches.size)addPrefix()
  }
 }
 const results=[...matches.values()].sort((a,b)=>a.score-b.score)
  .slice((page-1)*20,page*20).map(({row})=>(aliases.has(row.id)?{...aliases.get(row.id).data,original_title:row.title}:null)||
    (row.id<0?{media_type:'tv',name:row.title,id:-row.id}:{media_type:'movie',title:row.title,id:row.id}))
 return {results,page,total_pages:Math.ceil(matches.size/20)}
}
