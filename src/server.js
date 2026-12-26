import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import {Worker} from 'node:worker_threads'

// Keep SQLite and synchronous compression off the socket accept loop.
const queue=new Map()
let sequence=0
const worker=new Worker(new URL('./catalog-worker.js',import.meta.url))
await new Promise((resolve,reject)=>{
 worker.once('error',reject)
 worker.once('message',resolve)
})
worker.on('error',e=>{console.error(e);process.exit(1)})
worker.on('message',({id,code,body,type,ttl,gzip,upstream})=>{
 if(upstream){process.emit('test-upstream');return}
 const send=queue.get(id)
 queue.delete(id)
 if(send)send(code,body,type,ttl,gzip)
})

const types={svg:'image/svg+xml',json:'application/json',html:'text/html',css:'text/css',js:'text/javascript',woff2:'font/woff2',txt:'text/plain'}
const assets=new Map(['privacy.html','copyright.html','terms.html','policies.css','404.html','offline.html','favicon.svg','sw.js','index.html','app.js','style.css','manrope.woff2','font-license.txt','picks.json'].map(file=>{
 const data=readFileSync('public/'+file)
 return ['/'+file,{data,gzip:gzipSync(data),type:types[file.split('.')[1]]}]
}))
createServer({keepAliveTimeout:30000,headersTimeout:45000},(req,res)=>{
 const send=(code,body,type='application/json',ttl=0,gzip=false)=>{
  if(code===503)res.setHeader('Retry-After','5')
  res.writeHead(code,{'Content-Type':type,'Cache-Control':ttl?'public,max-age='+ttl+',stale-while-revalidate=300':'no-store','Vary':'Accept-Encoding',...(gzip?{'Content-Encoding':'gzip'}:{}),'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'})
  res.end(body)
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return send(405,'{}')
 if(!req.url.startsWith('/')||req.url.length>2048)return send(400,'{}')
 const {pathname,searchParams}=new URL('http://localhost'+req.url)
 const asset=assets.get(pathname==='/'||/^\/person\/[a-f0-9]{20}$/.test(pathname)||/^\/(watch\/)?(movie|tv)\/\d+(\/\d+\/\d+)?$/.test(pathname)?'/index.html':/^\/(privacy|terms|copyright)$/.test(pathname)?pathname+'.html':pathname)
 const zip=/\bgzip\b/.test(req.headers['accept-encoding']||'')
 if(asset)return send(200,zip?asset.gzip:asset.data,asset.type,asset.type==='font/woff2'?86400:asset.type==='text/html'||pathname==='/sw.js'?0:300,zip)
 if(!pathname.startsWith('/api/'))return send(404,assets.get('/404.html').data,'text/html; charset=utf-8')
 const path=pathname.slice(5)
 if(queue.size>=4096)return send(503,'{}')
 const id=++sequence
 queue.set(id,send)
 res.once('close',()=>queue.delete(id))
 worker.postMessage({id,path,query:searchParams.toString(),zip})
}).listen({backlog:8192,host:process.env.STREAMIT_HOST,port:process.env.PORT||3000},()=>console.log('Streamit ready on port',process.env.PORT||3000))
