// Build a single rotating snapshot per local catalog refresh. The client downloads
// one chapter at a time and never requests extra provider data for these rows.
export const floors={movie:1000,tv:500,anime:200}
const date=d=>d.release_date||d.first_air_date||''
const genre=(d,id)=>d.genre_ids?.includes(id)
const movie=d=>d.media_type==='movie'
const series=d=>d.media_type==='tv'
const rank=(a,b)=>b.vote_average-a.vote_average||b.vote_count-a.vote_count
const newest=(a,b)=>date(b).localeCompare(date(a))
const released=d=>date(d)&&date(d)<=new Date().toISOString().slice(0,10)
export function rated(list,type){
 const minimum=floors[type]
 const results=list.filter(d=>d.vote_count>=minimum&&d.vote_average>=7&&released(d)&&
   (type==='anime'?d.original_language==='ja'&&genre(d,16):d.media_type===type))
   .sort(rank).slice(0,24)
 return {minimum,results}
}
const language=lang=>d=>d.original_language===lang
const era=year=>d=>+date(d).slice(0,4)>=year&&+date(d).slice(0,4)<year+10
const rows=(kind,names)=>Object.entries(names).map(([id,name])=>[name,d=>kind(d)&&genre(d,+id)])
const chapters=[
 ['New & noteworthy',[
  ['Recent movie releases',movie,newest],
  ['Series premieres',series,newest],
  ['Under 90 minutes',d=>movie(d)&&d.runtime>=55&&d.runtime<=90],
  ['Hidden gems',d=>d.vote_count>=80&&d.vote_count<500&&d.vote_average>=7,rank],
  ['After dark',d=>genre(d,9648)&&(genre(d,80)||genre(d,53))]]],
 ['On the edge',rows(movie,{28:'Action movies',12:'Adventure movies',53:'Thrillers',27:'Horror movies',80:'Crime movies'})],
 ['Series to settle into',rows(series,{18:'Drama TV',35:'Comedy TV',80:'Crime TV',9648:'Mystery series',10759:'Action & adventure TV'})],
 ['Other worlds',[
  ['Anime series',d=>series(d)&&language('ja')(d)&&genre(d,16)],
  ['Anime films',d=>movie(d)&&language('ja')(d)&&genre(d,16)],
  ['Sci-fi movies',d=>genre(d,878)],['Fantasy movies',d=>genre(d,14)],
  ['Sci-fi & fantasy TV',d=>genre(d,10765)]]],
 ['A change of pace',rows(movie,{35:'Comedy movies',10749:'Romance movies',10751:'Family movies',16:'Animation movies',18:'Drama movies'})],
 ['Across Asia',[
  ['Korean dramas',d=>language('ko')(d)&&genre(d,18)],
  ['Hindi cinema',d=>movie(d)&&language('hi')(d)],
  ['Japanese live action',d=>language('ja')(d)&&!genre(d,16)],
  ['Tamil cinema',d=>movie(d)&&language('ta')(d)],
  ['In Mandarin',language('zh')]]],
 ['The rewind', [2010,2000,1990,1980,1970].map(year=>[year+'s movies',d=>movie(d)&&era(year)(d)])],
 ['Real lives & big stories',[
  ['Documentary films',d=>movie(d)&&genre(d,99)],
  ['Documentary series',d=>series(d)&&genre(d,99)],
  ['Reality TV',d=>genre(d,10764)],
  ['History on film',d=>genre(d,36)],['War movies',d=>genre(d,10752)]]],
 ['Europe & beyond',[
  ['In Spanish',language('es')],['French cinema',d=>movie(d)&&language('fr')(d)],
  ['In German',language('de')],['In Italian',language('it')],['In Portuguese',language('pt')]]],
 ['The late show',[
  ['Epic runtimes',d=>movie(d)&&d.runtime>=150],
  ['Music movies',d=>genre(d,10402)],
  ['Westerns',d=>genre(d,37)],['Mystery movies',d=>movie(d)&&genre(d,9648)],
  ['Before 1970',d=>movie(d)&&date(d)<'1970']]]
]
export function chaptersFor(library){
 const today=new Date().toISOString().slice(0,10)
 const list=library.filter(d=>date(d)&&date(d)<=today&&d.poster_path&&!d.adult&&(d.vote_count==null||d.vote_count>=5))
 const score=d=>(d.vote_average||0)*Math.log10(20+(d.vote_count||0)) + Math.log1p(d.popularity||0)
 const popular=list.map(d=>({d,s:score(d)})).sort((a,b)=>b.s-a.s).map(x=>x.d)
 const used=new Set()
 for(const type of Object.keys(floors))for(const d of rated(library,type).results)used.add(d)
 return chapters.map(([chapter,definitions])=>{
  const shelves=[]
  for(const [name,match,sort] of definitions){
   const source=sort?list.filter(match).sort(sort):popular
   const selected=[]
   for(const d of source){
    if(used.has(d)||(!sort&&!match(d)))continue
    selected.push(d)
    if(selected.length===16)break
   }
   if(selected.length<4)continue
   for(const d of selected)used.add(d)
   const results=selected.map(({id,title,name,media_type,poster_path,release_date,first_air_date,runtime,genre_ids})=>({id,title,name,media_type,poster_path,release_date,first_air_date,runtime,genre_ids}))
   shelves.push({name,results})
  }
  return {chapter,shelves}
 })
}
