import {parentPort} from 'node:worker_threads'
if(process.env.STREAMIT_TEST==='1'){
 globalThis.fetch=()=>{parentPort.postMessage({upstream:true});throw Error('Unexpected upstream call')}
}
import {local,updates} from './library.js'
import {featured,encode} from './catalog-cache.js'
import {search} from './search.js'
updates()
const searches=new Map(),responses=new Map()
let bytes=0
function response(path,params){
 const key=path+'?'+params
 const cached=responses.get(key)
 if(cached?.until>Date.now())return cached
 const value=local(path,params)
 if(!value)return null
 const data={...encode(value),pending:value.pending,until:Date.now()+(value.pending?2500:300000)}
 if(cached){responses.delete(key);bytes-=cached.size}
 if(data.size<1048576){
  while(responses.size>=1500||bytes+data.size>25165824){
   const first=responses.keys().next().value
   bytes-=responses.get(first).size;responses.delete(first)
  }
  responses.set(key,data);bytes+=data.size
 }
 return data
}
setInterval(()=>searches.clear(),600000).unref()


parentPort.on('message',({id,path,query,zip})=>{
 const searchParams=new URLSearchParams(query)
 const send=(code,body,type,ttl,gzip)=>parentPort.postMessage({id,code,body,type,ttl,gzip})
 const params=new URLSearchParams()
 if(path==='search/multi'||path.startsWith('discover/')){
  const page=Number(searchParams.get('page')||1)
  if(!Number.isInteger(page)||page<1||page>500)return send(400,'{}')
  if(page>1)params.set('page',page)
 }
 if(path.startsWith('discover/')){
  for(const k of ['with_genres',path.endsWith('tv')?'first_air_date_year':'primary_release_year','vote_average.gte']){
   const v=searchParams.get(k)
   if(v&&/^\d{1,5}$/.test(v))params.set(k,String(Number(v)))
  }
  const sort=searchParams.get('sort_by')
  if(['vote_average.desc',path.endsWith('tv')?'first_air_date.desc':'primary_release_date.desc'].includes(sort))params.set('sort_by',sort)
  params.set('vote_count.gte',sort==='vote_average.desc'?200:5)
  params.set(path.endsWith('tv')?'first_air_date.lte':'primary_release_date.lte',new Date().toISOString().slice(0,10))
 }else if(path==='search/multi'){
  const q=searchParams.get('query')?.trim()
  if(!q||q.length>100)return send(400,'{}')
  params.set('query',q.replace(/\s+/g,' ').toLowerCase())
  const type=searchParams.get('type')
  if(type==='movie'||type==='tv')params.set('type',type)
 }
 try{
  let data
  if(path==='featured'){
   const list=local('trending/all/week',params).results.filter(d=>d.backdrop_path&&d.overview&&['movie','tv'].includes(d.media_type)).slice(0,12)
   data=list.length?encode(list):featured
  }
  else if(path==='search/multi'){
   const key=Number(zip)+':'+params.toString()
   data=searches.get(key)
   if(!data){
    const result=search(params)
    data=zip?encode(result):{data:Buffer.from(JSON.stringify(result))}
    if(searches.size>=512)searches.delete(searches.keys().next().value)
    searches.set(key,data)
   }
  }
  else{
   if(!/^(shelves\/[0-9]|pair|pick\/(75|90|120|150|240)\/(0|35|53|10749|27|878|28|16|18)|rated\/(anime|movie|tv)|person\/[a-f0-9]{20}|tonight\/(75|90|120|150)|trending\/all\/week|movie\/(popular|top_rated)|tv\/popular|discover\/(movie|tv)|search\/multi|(movie|tv)\/\d{1,9}(\/season\/\d{1,4})?)$/.test(path))return send(404,'{}')
   data=response(path,params)
   if(!data)return send(404,'{}')
  }
  const ttl=data.pending?0:data.status?0:data.offline?15:path==='search/multi'?120:600
  send(data.status||200,zip?data.gzip:data.data,'application/json',ttl,zip)
 }catch(err){
  console.error('Catalog request failed',err.message)
  send(503,'{}')
 }
})
parentPort.postMessage({ready:true})
