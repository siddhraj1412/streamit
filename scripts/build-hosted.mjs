import {cpSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import snapshot from '../seed/hosted.json' with {type:'json'}
cpSync('public','dist',{recursive:true})
mkdirSync('dist/feeds',{recursive:true})
for(const [key,data] of Object.entries(snapshot.fixed)){
 writeFileSync('dist/feeds/'+key.replaceAll('/','-')+'.json',JSON.stringify(data))
}
const feeds=JSON.stringify(Object.keys(snapshot.fixed))
const index=readFileSync('public/index.html','utf8')
writeFileSync('dist/index.html',index.replaceAll('?v=13','?v=hosted2').replace('<script type="module"',`<script>window.streamitFeeds=${feeds}</script>\n<script type="module"`))
for(const name of ['privacy','copyright','terms']){
 const file='dist/'+name+'.html'
 const html=readFileSync(file,'utf8').replaceAll('Local edition','Hosted edition').replaceAll('local copy','hosted copy')
  .replace('This is a local installation.', 'This copy runs on Vercel.')
  .replace(/Streamit searches a local index[^<]+/,'Vercel processes these requests. The site uses a bundled catalog and may send search terms, filters and title or person IDs to TMDB when live metadata is enabled. Search results may be cached in your browser for two minutes.')
 writeFileSync(file,html)
}
