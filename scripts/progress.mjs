import {DatabaseSync} from 'node:sqlite'
import {existsSync,readFileSync,statfsSync} from 'node:fs'
const file=existsSync('.index-current')&&readFileSync('.index-current','utf8')==='titles-next.sqlite'?'titles-next.sqlite':'titles.sqlite'
const db=new DatabaseSync('media.sqlite',{readOnly:true})
db.prepare('attach database ? as idx').run(file)
const total=db.prepare('select count(*) n from idx.titles').get().n
const records=db.prepare(`select substr(k,1,instr(k,'/')-1) kind,count(*) n from media
 where (k glob 'movie/[0-9]*' or k glob 'tv/[0-9]*') and k not like '%/season/%'
 and exists(select 1 from idx.titles where id=case when k like 'tv/%' then -cast(substr(k,4) as integer) else cast(substr(k,7) as integer) end)
 group by kind`).all()
const left=total-records.reduce((sum,row)=>sum+row.n,0)
const disk=statfsSync('.')
const bytes=db.prepare('pragma page_count').get().page_count*db.prepare('pragma page_size').get().page_size
const perTitle=bytes/Math.max(1,total-left)
const freeGiB=disk.bsize*disk.bavail/2**30
const importer=JSON.parse(db.prepare("select body from media where k='importStats'").get()?.body||"null")
console.log({importer,total,records,left,minimumDaysAtOnePerSecond:left/86400,minimumDaysAtTwoPerSecond:left/172800,minimumDaysAtFivePerSecond:left/432000,minimumDaysAtTenPerSecond:left/864000,
 freeGiB,currentMediaMiB:bytes/2**20,bytesPerIndexedTitle:perTitle,projectedAdditionalGiB:left*perTitle/2**30,
 remainingAverageBudgetKiB:(freeGiB-5)*2**20/left})
db.close()
