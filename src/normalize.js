export function normalize(s){
 return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g,'').replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()
}
