import {gzipSync} from 'node:zlib'
import seed from '../seed/catalog.json' with {type:'json'}

export function encode(value){
 const data=Buffer.from(JSON.stringify(value))
 const gzip=gzipSync(data,{level:4})
 return {data,gzip,size:data.length+gzip.length}
}
export const featured=encode(Object.values(seed).filter(x=>!Array.isArray(x)))
