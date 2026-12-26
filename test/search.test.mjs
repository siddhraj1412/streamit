import test from 'node:test'
import assert from 'node:assert/strict'
import {search} from '../src/search.js'
const find=(query,type='',page=1)=>search(new URLSearchParams({query,type,page})).results
test('English, Unicode and partial inputs resolve locally',()=>{
 assert.ok(find('BREAKING bad','tv').some(d=>d.id===1396))
 assert.ok(find('DUNE','movie').some(d=>d.id===438631))
 assert.ok(find('Harry Pot','movie').length)
 for(const q of ['रामायणम्','คุณยายวรนาฏ','ゴジラ-0.0','蜘蛛','and or','"(*'])assert.ok(Array.isArray(find(q)))
})
test('filtering and pagination',()=>{
 const first=find('star','movie')
 const second=find('star','movie',2)
 assert.ok(first.length&&second.length)
 assert.ok([...first,...second].every(d=>d.media_type==='movie'))
 assert.ok(second.every(x=>!first.some(y=>y.id===x.id)))
})
