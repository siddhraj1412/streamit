import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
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

const types={svg:'image/svg+xml',json:'application/json',html:'text/html',css:'text/css',js:'text/javascript',woff2:'font/woff2',txt:'text/plain'}
const assets=new Map(['404.html','offline.html','favicon.svg','sw.js','index.html','app.js','style.css','manrope.woff2','font-license.txt','picks.json'].map(file=>{
 const data=readFileSync('public/'+file)
 return ['/'+file,{data,gzip:gzipSync(data),type:types[file.split('.')[1]]}]
}))
createServer(async(req,res)=>{
 const send=(code,body,type='application/json',ttl=0,gzip=false)=>{
  res.writeHead(code,{'Content-Type':type,'Cache-Control':ttl?'public,max-age='+ttl+',stale-while-revalidate=300':'no-store','Vary':'Accept-Encoding',...(gzip?{'Content-Encoding':'gzip'}:{}),'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'})
  res.end(body)
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return send(405,'{}')
 if(!req.url.startsWith('/')||req.url.length>2048)return send(400,'{}')
 const {pathname,searchParams}=new URL('http://localhost'+req.url)
 const asset=assets.get(pathname==='/'||/^\/person\/[a-f0-9]{20}$/.test(pathname)||/^\/(watch\/)?(movie|tv)\/\d+(\/\d+\/\d+)?$/.test(pathname)?'/index.html':pathname)
 const zip=/\bgzip\b/.test(req.headers['accept-encoding']||'')
 if(asset)return send(200,zip?asset.gzip:asset.data,asset.type,asset.type==='font/woff2'?86400:asset.type==='text/html'||pathname==='/sw.js'?0:300,zip)
 if(!pathname.startsWith('/api/'))return send(404,assets.get('/404.html').data,'text/html; charset=utf-8')
 const path=pathname.slice(5)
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
   const key=params.toString()
   data=searches.get(key)
   if(!data){
    data=encode(search(params))
    if(searches.size>=512)searches.delete(searches.keys().next().value)
    searches.set(key,data)
   }
  }
  else{
   if(!/^(pair|rated\/(anime|movie|tv)|person\/[a-f0-9]{20}|tonight\/(75|90|120|150)|trending\/all\/week|movie\/(popular|top_rated)|tv\/popular|discover\/(movie|tv)|search\/multi|(movie|tv)\/\d{1,9}(\/season\/\d{1,4})?)$/.test(path))return send(404,'{}')
   data=response(path,params)
   if(!data)return send(404,'{}')
  }
  const ttl=data.pending?0:data.status?0:data.offline?15:path==='search/multi'?120:600
  send(data.status||200,zip?data.gzip:data.data,'application/json',ttl,zip)
 }catch(err){
  res.setHeader('Retry-After',err.retry||5)
  send(503,'{}')
 }
}).listen({backlog:2048,port:process.env.PORT||3000},()=>console.log('Streamit ready on port',process.env.PORT||3000))
