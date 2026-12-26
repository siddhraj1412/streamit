import {existsSync,readFileSync,writeFileSync} from 'node:fs'
const next=existsSync('.index-current')&&readFileSync('.index-current','utf8')==='titles-next.sqlite'
if(!existsSync(next?'titles-next.sqlite':'titles.sqlite')){
 if(!existsSync('titles.sqlite'))await import('./index.mjs')
 writeFileSync('.index-current','titles.sqlite')
}
