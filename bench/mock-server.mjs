process.env.STREAMIT_TEST='1'
import {Server} from 'node:http'
import {setTimeout as delay} from 'node:timers/promises'
import seed from '../seed/catalog.json' with {type:'json'}

process.env.PORT='0'
process.env.TMDB_API_KEY='mock'
let calls=[],active=0,peak=0
const payload=JSON.stringify({results:seed['trending/all/week'],total_pages:10})
process.on('test-upstream',()=>calls.push(performance.now()))
globalThis.fetch=async url=>{
 calls.push(performance.now())
 peak=Math.max(++active,peak)
 await delay(80)
 active--
 if(url.pathname.endsWith('/movie/999999999'))return new Response('{}',{status:429,headers:{'Retry-After':'3'}})
 return new Response(payload)
}
process.on('message',()=>process.send({calls,peak,rss:Math.round(process.memoryUsage().rss/1048576),cpu:process.cpuUsage()}))
const listen=Server.prototype.listen
Server.prototype.listen=function(){
 return listen.call(this,{port:0,host:'127.0.0.1',backlog:arguments[0]?.backlog||2048},()=>process.send(this.address().port))
}
await import(process.argv[2]||'../src/server.js')

