import {DatabaseSync} from 'node:sqlite'
import {credits} from '../src/people.js'
const db=new DatabaseSync('media.sqlite')
db.exec('pragma busy_timeout=5000')
const p=credits(db)
const pending=db.prepare('select 1 from changed limit 1')
while(pending.get())p.update()
console.log(db.prepare('select count(*) listings from listings').get())
db.close()
