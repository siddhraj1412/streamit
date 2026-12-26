const $=s=>document.querySelector(s), main=$('main'), modal=$('dialog')
const paths={
 home:'M3 10l9-8 9 8v11h-6v-7H9v7H3z',discover:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 8l-2 6-6 2 2-6z',history:'M3 12a9 9 0 1 0 2-6L2 9m0-5v5h5M12 7v5l4 2',
 search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6',
 save:'M5 3h14v18l-7-5-7 5z',play:'M6 3v18l15-9z',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5M12 7v.5',
 close:'M5 5l14 14M5 19L19 5',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',
 trend:'M2 18l7-7 4 4 9-10M15 5h7v7',check:'M3 12l6 6L21 6',plus:'M12 4v16M4 12h16',
 film:'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4',
 tv:'M2 5h20v13H2zM8 21h8',star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z'}
const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="${['play','star'].includes(k)?'currentColor':'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`
const esc=s=>String(s??'').replaceAll('\u2014',' · ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const img=(path,w=342)=>'https://image.tmdb.org/t/p/w'+(lite?(w>500?500:w>185?185:92):w)+path
const title=d=>esc(d.title||d.name), year=d=>(d.release_date||d.first_air_date||'').slice(0,4)
const type=d=>d.media_type|| (d.title?'movie':'tv'), key=d=>type(d)+'/'+d.id
const rating=d=>d.vote_average?'<b>'+icon('star')+Number(d.vote_average).toFixed(1)+'</b>':''
const items=new Map()
function remember(d){items.set(key(d),d);return key(d)}
function read(k){try{return JSON.parse(localStorage.getItem(k))||[]}catch{return []}}
function write(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{alert('Storage unavailable. Changes will only last this session.')}}
let saved=read('saved'),recent=read('recent'),featured=[],generation=0,timer
const savedLabel=d=>saved.some(x=>key(x)===key(d))?icon('check')+'Saved':icon('plus')+'My List'
const api=async path=>{
 const feeds=window.streamitFeeds
 const url=!feeds?'/api/'+path:feeds.includes(path)?'/feeds/'+path.replaceAll('/','-')+'.json':'/api/catalog?route='+path.replace('?','&')
 const r=await fetch(url)
 if(!r.ok)throw Object.assign(Error(),{retry:Number(r.headers.get('Retry-After'))})
 return r.json()
}
$('#search').innerHTML=icon('search')+'<span>Search movies, shows...</span><kbd>/</kbd>'
const navIcons=['home','film','tv','discover','save','history']
document.querySelectorAll('nav a').forEach((a,i)=>a.innerHTML=icon(navIcons[i])+a.textContent)
$('#search').onclick=()=>{navigate('/#search');$('#query')?.focus()}
document.onkeydown=e=>{
 if(e.key==='Escape'&&playing&&!$('.expanded')&&!document.fullscreenElement){details(playing);return}
 if(e.key==='/'&&!modal.open&&e.target.tagName!=='INPUT'){e.preventDefault();$('#search').click()}
 if(e.key==='Escape'&&$('.expanded')){$('iframe').update({type:'vidrift:fullscreen',on:false});return}
 if(e.key==='Escape'&&!modal.open&&$('#query'))navigate('/#home')
}
function cards(list){
 return list.filter(d=>!d.adult&&type(d)!=='person').map(d=>`<button class="card" data-info="${remember(d)}">
 <div class="poster">${d.poster_path?`<img loading="lazy" src="${img(d.poster_path)}" alt="">`:title(d)}
 ${d.duration?`<progress value="${d.time}" max="${d.duration}"></progress>`:''}</div>
 <strong>${title(d)}</strong><small>${d.role?esc(d.role)+' · ':d.runtime?d.runtime+' min · ':''}${year(d)?year(d)+' · ':''}${type(d)==='tv'?'TV Show':'Movie'}${d.time?' · '+Math.floor(d.time/60)+'m watched':''}</small></button>`).join('')
}
function meta(d){
 const length=d.runtime?Math.floor(d.runtime/60)+'h '+d.runtime%60+'m':d.number_of_seasons?d.number_of_seasons+' Season'+(d.number_of_seasons===1?'':'s'):''
 return '<div class="meta">'+[rating(d),year(d),length,...(d.genres||[]).slice(0,2).map(g=>esc(genres[g.id]||g.name))].filter(Boolean).join('<i></i>')+'</div>'
}
function actions(d,hero=false){
 const resume=recent.find(x=>key(d)===key(x))
 return `<div class="actions"><button class="primary" data-play="${remember(d)}">${icon('play')}${resume?'Resume':'Watch Now'}</button>
 ${hero?`<button data-info="${key(d)}">${icon('info')}More Info</button>`:''}
 <button data-save="${key(d)}" aria-label="Toggle My List">${savedLabel(d)}</button></div>`
}
const lite=localStorage.getItem('lite')==='true'||(localStorage.getItem('lite')===null&&navigator.connection?.saveData===true)
const liteButton=$('#lite')
liteButton.setAttribute('aria-pressed',String(lite))
liteButton.textContent=lite?'Saver on':'Data saver'
liteButton.title='Use smaller images, pause featured stories and prefer 480p'
liteButton.onclick=()=>{localStorage.setItem('lite',String(!lite));location.reload()}
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{})
window.addEventListener('offline',()=>{if(!playing)location.reload()})
let paused=false,story
function hero(index){
 const box=$('#hero'),d=featured[index]
 if(!box||!d)return
 story?.cancel()
 box.dataset.index=index
 box.innerHTML=`<img class="back" fetchpriority="high" src="${img(d.backdrop_path,innerWidth<700?780:1280)}" alt="">
 <article><label><em></em> Trending this week · ${String(index+1).padStart(2,'0')}</label>
 <h1>${title(d)}</h1>
 <div class="meta">${type(d)==='tv'?'TV series':'Movie'} · ${year(d)} · ${(d.genre_ids||[]).map(id=>genres[id]).filter(Boolean).slice(0,2).join(' / ')}</div>
 <p>${esc(d.overview)}</p>${actions(d,true)}</article>
 <div class="upNext">${[1,2,3].map(offset=>{const i=(index+offset)%featured.length;return `<button data-slide="${i}" aria-label="Show ${title(featured[i])}"><img decoding="async" src="${img(featured[i].backdrop_path,300)}" alt=""><strong>${title(featured[i])}</strong></button>`}).join('')}</div>
 <aside><button data-step="-1" aria-label="Previous feature">${icon('prev')}</button>
 <div class="story">${featured.map((x,i)=>`<button aria-label="Feature ${title(x)}" class="${i<index?'past':i===index?'present':''}" data-slide="${i}"><span></span></button>`).join('')}</div>
 <button data-step="1" aria-label="Next feature">${icon('next')}</button><button id="pauseStory" aria-label="${paused?'Play':'Pause'} slideshow">${paused?'▶':'Ⅱ'}</button></aside>`
 story=box.querySelector('.present span').animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:8500,fill:'forwards'})
 story.onfinish=()=>{if(box.isConnected)hero((index+1)%featured.length)}
 $('#pauseStory').onclick=event=>{
  paused=!paused
  event.currentTarget.textContent=paused?'▶':'Ⅱ'
  event.currentTarget.setAttribute('aria-label',(paused?'Play':'Pause')+' slideshow')
  syncStory()
 }
 
 syncStory()
}
function syncStory(){
 const box=$('#hero')
 if(!box||!story)return
 if(paused||document.hidden||box.getBoundingClientRect().bottom<0)story.pause()
 else if(story.playState==='paused')story.play()
}
document.addEventListener('visibilitychange',syncStory)
window.addEventListener('scroll',syncStory,{passive:true})
function tonight(){
 const row=rail('Time for a movie?','film')
 const options=document.createElement('div')
 options.className='moods'
 options.innerHTML=[75,90,120,150].map(n=>'<button data-limit="'+n+'">Up to '+n+' min</button>').join('')
 row.before(options)
 let serial=0
 options.onclick=async e=>{
  const limit=e.target.dataset.limit
  if(!limit)return
  const id=++serial
  options.querySelector('.active')?.classList.remove('active')
  e.target.classList.add('active')
  const data=await api('tonight/'+limit)
  if(id!==serial)return
  row.innerHTML=cards(data.results)
  row.scrollLeft=0
 }
 new IntersectionObserver(([entry],observer)=>{if(entry.isIntersecting){observer.disconnect();if(!serial)options.children[1].click()}},{rootMargin:'180px'}).observe(row)
}
async function personPage(path,tries=0){
 const id=generation
 if(!tries)main.innerHTML=skeleton()
 const person=await api(path).catch(()=>null)
 if(id!==generation)return
 if(!person){location.replace(navigator.onLine?'/404.html':'/offline.html');return}
 const {name,profile_path,films}=person
 if(person.pending&&tries<8)setTimeout(()=>{if(id===generation)personPage(path,tries+1)},3500)
 document.title=name.replaceAll('\u2014',' · ')+' · Streamit'
 const lead=films.find(x=>x.backdrop_path)
 main.innerHTML=`<section class="detail person">${lead?'<img class="back" src="'+img(lead.backdrop_path,780)+'" alt="">':''}
 ${profile_path?'<img class="portrait" fetchpriority="high" src="'+img(profile_path,342)+'" alt="">':''}
 <article><label>${person.character==='Director'||person.character==='Creator'?person.character:'Film credits'}</label><h1>${esc(name)}</h1>
 <p>${films.length} ${films.length===1?'credit':'credits'} in Streamit · ${films.filter(x=>type(x)==='movie').length} movies · ${films.filter(x=>type(x)==='tv').length} series</p>
 ${person.biography?`<details class="bio"><summary>Biography</summary><p>${esc(person.biography)}</p></details>`:''}<button class="jump">Browse credits ↓</button></article></section>
 <section><div class="heading"><h2>Filmography</h2><small>Most popular first</small>${select('creditFilter',[['all','All titles'],['movie','Movies'],['tv','TV Shows'],['directed','Directed']])}</div><div class="grid"></div></section>`
 $('.jump').onclick=()=>$('#creditFilter').scrollIntoView({block:'center'})
 const render=()=>$('.grid').innerHTML=cards(films.filter(x=>$('#creditFilter').value==='all'||type(x)===$('#creditFilter').value||($('#creditFilter').value==='directed'&&x.role?.split(' / ').some(r=>['Director','Creator'].includes(r)))))||'No matching credits.'
 $('#creditFilter').onchange=render;render()
}
function pairShelf(shared){
 const section=document.createElement('section')
 section.className='pair'
 section.innerHTML=skeleton(2)
 main.append(section)
 let index=0
 async function start(){
  try{
   let pairs
   if(shared){
    const films=await Promise.all(shared.map(id=>api('movie/'+id)))
    const cast=films[0].cast.find(x=>films[1].cast.some(y=>x.slug===y.slug))
    pairs=[{films,actor:cast?.name,slug:cast?.slug}]
   }else pairs=(await api('pair')).results
   function render(){
    const {actor,slug,films}=pairs[index]
    const minutes=films.reduce((sum,x)=>sum+x.runtime,0)
    const link=location.origin+'/#pair/'+films.map(x=>x.id).join('/')
    section.innerHTML=`<div class="double"><div><label>Two movies · ${Math.floor(minutes/60)}h ${minutes%60}m total</label>
     <h2>${actor?`Both starring <a href="/person/${slug}">${esc(actor)}</a>`:'Two films for tonight'}</h2>
     <p>${films.map(x=>title(x)).join('  +  ')}</p>
     <div class="actions">${pairs.length>1?'<button class="primary" data-swap>Another pair</button>':''}<button data-copy>Copy link</button></div></div><div class="duo">${cards(films)}</div></div>`
    const swap=section.querySelector('[data-swap]')
    if(swap)swap.onclick=()=>{index=(index+1)%pairs.length;render()}
    section.querySelector('[data-copy]').onclick=async e=>{
     try{await navigator.clipboard.writeText(link);e.target.textContent='Copied'}catch{prompt('Share this pair',link)}
    }
   }
   render()
  }catch{section.innerHTML=shared?'<p>Pair unavailable</p>':''}
 }
 if(shared)start()
 else new IntersectionObserver(([entry],observer)=>{if(entry.isIntersecting){observer.disconnect();start()}},{rootMargin:'200px'}).observe(section)
}
function skeleton(n=6){return '<div class="skeleton" aria-label="Loading">'+ '<div></div>'.repeat(n)+'</div>'}
function nativePlayer(frame){
 const theater=frame.closest('.theater')
 const post=(type,data)=>frame.contentWindow?.postMessage({type:'vidrift:'+type,...data},origin)
 const report=()=>post('fullscreen-state',{on:document.fullscreenElement===theater||theater.classList.contains('expanded')})
 theater.onfullscreenchange=report
 frame.onload=()=>{report();if(lite)post('quality-preference',{label:'480p'})}
 frame.update=m=>{
  if(m.type!=='vidrift:fullscreen')return
  if(m.on&&!m.fill&&document.fullscreenEnabled){
   theater.requestFullscreen().catch(()=>{theater.classList.add('expanded');report()})
  }else{
   if(!m.on&&document.fullscreenElement===theater)document.exitFullscreen()
   theater.classList.toggle('expanded',!!m.on)
   report()
  }
 }
}
function rail(name,symbol,trending=false){
 const section=document.createElement('section')
 section.innerHTML=`<div class="heading"><h2>${icon(symbol)}${name}</h2>
 ${trending?'<div class="tabs"><button class="active" data-tab="all">All</button><button data-tab="movie">Movies</button><button data-tab="tv">TV Shows</button></div>':''}
 <button aria-label="Previous" data-scroll="-1">${icon('prev')}</button><button aria-label="Next" data-scroll="1">${icon('next')}</button></div>
 <div class="row">${skeleton()}</div>`
 main.append(section)
 return section.lastElementChild
}
function moodShelf(){
 const row=rail('Pick a mood','star')
 const controls=document.createElement('div')
 controls.className='moods'
 row.before(controls)
 fetch('/picks.json').then(r=>r.json()).then(groups=>{
  const names=Object.keys(groups)
  controls.innerHTML=names.map(n=>'<button>'+esc(n)+'</button>').join('')+'<button class="shuffle">Surprise me</button>'
  let list
  controls.onclick=e=>{
   const button=e.target.closest('button')
   if(!button)return
   if(button.classList.contains('shuffle'))return details(list[Math.floor(Math.random()*list.length)])
   controls.querySelector('.active')?.classList.remove('active')
   button.classList.add('active')
   list=groups[button.textContent]
   row.innerHTML=cards(list)
   row.scrollLeft=0
  }
  controls.firstElementChild.click()
 }).catch(()=>row.parentElement.remove())
}
function nearHome(node,run){
 if(!window.IntersectionObserver)return run()
 const io=new IntersectionObserver(([entry])=>{
  if(entry.isIntersecting){io.disconnect();if(node.isConnected)run()}
 },{rootMargin:lite?'60px':'300px'})
 io.observe(node)
}
function personalized(){
 const watched=new Set([...recent,...saved].map(key).concat(read('finished')))
 const seed=[...recent,...saved].find(x=>x.genres?.length||x.genre_ids?.length)
 if(!seed)return
 const genre=seed.genres?.[0]?.id||seed.genre_ids[0]
 const row=rail((recent.includes(seed)?'Because you watched ':'Because you saved ')+title(seed),'save')
 nearHome(row,async()=>{
  try{
   const {results}=await api('discover/'+type(seed)+'?with_genres='+genre)
   const choices=results.filter(x=>!watched.has(key(x)))
   if(!choices.length)row.parentElement?.remove()
   else row.innerHTML=cards(choices)
  }catch{row.parentElement?.remove()}
 })
}
function homeChapters(id){
 let index=0
 function nextChapter(){
  if(index===10||id!==generation)return
  const more=document.createElement('button')
  more.className='moreShelves'
  more.textContent='Explore more collections'
  main.append(more)
  async function load(){
   if(more.disabled||!more.isConnected)return
   more.disabled=true
   more.textContent='Loading collections…'
   try{
    const {chapter,shelves}=await api('shelves/'+index)
    if(id!==generation)return
    more.remove()
    index++
    if(shelves.length){
     const heading=document.createElement('div')
     heading.className='chapterLabel'
     heading.textContent=String(index).padStart(2,'0')+' / '+chapter
     main.append(heading)
     for(const {name,results} of shelves){
      const row=rail(esc(name),'film')
      row.closest('section').classList.add('collectionRail')
      nearHome(row,()=>{row.innerHTML=cards(results)})
     }
    }
    nextChapter()
   }catch{
    more.disabled=false
    more.textContent='Retry collections'
   }
  }
  more.onclick=load
  if(!lite&&window.IntersectionObserver)nearHome(more,load)
 }
 nextChapter()
}

async function home(){
 const id=generation
 main.innerHTML='<div id="hero"></div>'
 quickPick()
 const jobs=[['Trending Now','trend','trending/all/week'],['Popular Movies','film','movie/popular'],['Popular TV Shows','tv','tv/popular'],['Top Rated Movies','star','rated/movie'],['Top Rated Series','star','rated/tv'],['Top Rated Anime','star','rated/anime']]
 if(recent.length){const row=rail('Continue Watching','play');row.classList.add('resumes');row.innerHTML=resumeCards()}
 const loadHero=async()=>{
 try{featured=await api('featured');if(id===generation)hero(0)}
 catch{if(id===generation)$('#hero').innerHTML='<button data-retry>Reload spotlight</button>'}}
 loadHero()
 for(const [name,symbol,path] of jobs){
  const row=rail(name,symbol,symbol==='trend')
  if(symbol==='trend'){
   row.classList.add('ranked')
   personalized()
   pairShelf()
   tonight()
   moodShelf()
  }
  const load=async()=>{
   if(id!==generation)return
   try{const data=await api(path)
    if(id!==generation)return
    if(data.minimum){
     const note=document.createElement('small')
     note.className='voteFloor'
     note.textContent='At least '+data.minimum.toLocaleString('en-US')+' votes'
     row.previousElementSibling.after(note)
    }
    row.list=data.results.filter(x=>x.poster_path&&type(x)!=='person'&&!x.adult)
    if(!row.list.length){row.closest('section').remove();return}
    row.innerHTML=cards(row.list.filter(x=>!row.tab||row.tab==='all'||type(x)===row.tab))
   }catch{row.innerHTML='<button data-retry>Retry loading titles</button>'}
  }
  if(symbol==='trend'||!window.IntersectionObserver)load()
  else{
   const observer=new IntersectionObserver(entries=>{if(entries[0].isIntersecting){observer.disconnect();load()}},{rootMargin:'240px'})
   observer.observe(row)
  }
 }
 homeChapters(id)
}
const genres={28:'Action',12:'Adventure',16:'Animation',35:'Comedy',80:'Crime',99:'Documentary',18:'Drama',10751:'Family',14:'Fantasy',27:'Horror',9648:'Mystery',10749:'Romance',878:'Science Fiction',53:'Thriller',10759:'Action & Adventure',10765:'Sci-Fi & Fantasy',10764:'Reality'}
const symbols={28:'💥',12:'🧭',16:'🎨',35:'😂',80:'🕵️',99:'🎥',18:'🎭',10751:'🏡',14:'🪄',27:'👻',9648:'🔎',10749:'💕',878:'🚀',53:'⚡',10759:'🗺️',10765:'🛸',10764:'📺'}
for(const id in genres)genres[id]=symbols[id]+' '+genres[id]
function select(k,options){return '<select aria-label="'+k+'" id="'+k+'">'+options.map(([v,l])=>`<option value="${v}">${l}</option>`).join('')+'</select>'}
function browse(route){
 const search=route==='search', discover=route==='discover'
 main.innerHTML=`<section class="page"><h1>${{search:'Search',movie:'Movies',tv:'TV Shows',discover:'Discover',list:'My List'}[route]}</h1>
 <div class="filters">${search?'<input type="search" id="query" placeholder="Search movies and TV shows" maxlength="100" aria-label="Search titles">':route==='list'?'':(discover?select('format',[['movie','Movies'],['tv','TV Shows']]):'')+
 select('genre',[])+select('year',[['','Any year'],...Array.from({length:90},(_,i)=>Array(2).fill(new Date().getFullYear()-i))])+select('score',[['','Any rating'],[8,'8+ stars'],[7,'7+ stars'],[6,'6+ stars']])+select('sort',[['popularity','Most popular'],['vote_average','Top rated'],['date','Newest']])}</div>
 <div class="grid"></div><div id="status"></div></section>`
 const grid=$('.grid'), status=$('#status')
 if(discover)moodShelf()
 if(search){
  grid.classList.add('matches')
  $('.filters').insertAdjacentHTML('beforeend',select('kind',[['','All titles'],['movie','Movies'],['tv','TV Shows']]))
  grid.insertAdjacentHTML('beforebegin','<div id="suggestions"></div>')
 }
 function suggestions(){
  const previous=read('queries')
  const labels=previous.length?previous:['Dune','Breaking Bad','Interstellar','Friends','Harry Potter','The Last of Us']
  const box=$('#suggestions')
  box.innerHTML='<h2>'+(previous.length?'Recent searches':'Try a title')+'</h2><div class="moods">'+labels.map(t=>'<button>'+esc(t)+'</button>').join('')+(previous.length?'<button class="clear">Clear history</button>':'')+'</div>'
  box.onclick=e=>{
   if(e.target.tagName!=='BUTTON')return
   if(e.target.classList.contains('clear')){write('queries',[]);suggestions();return}
   $('#query').value=e.target.textContent
   load()
  }
 }
 if(route==='list'){grid.innerHTML=cards(saved);if(!saved.length)status.innerHTML='Your list is empty. Save a title to watch it later.';return}
 let page=1,request=0
 const format=()=>$('#format')?.value||route
 function updateGenres(){
  const exclude=format()==='tv'?[28,12,14,27,10749,878,53]:[10759,10765,10764]
  $('#genre').innerHTML='<option value="">🎞️ All genres</option>'+Object.entries(genres).filter(([v])=>!exclude.includes(+v)).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')
 }
 async function load(reset=true){
  const n=++request
  if(reset){grid.innerHTML='';page=1}
  const q=$('#query')?.value.trim().replace(/\s+/g,' ').toLowerCase()
  if(search)$('#suggestions').hidden=!!q
  if(search&&!q){status.textContent='';suggestions();return}
  const f=format(),date=f==='tv'?'first_air_date':'primary_release_date'
  const params=new URLSearchParams(search?{query:q,page}:{page,with_genres:$('#genre').value,[f==='tv'?'first_air_date_year':'primary_release_year']:$('#year').value,'vote_average.gte':$('#score').value,sort_by:($('#sort').value==='date'?date:$('#sort').value)+'.desc'})
  if(search)params.set('type',$('#kind').value)
  status.innerHTML=skeleton()
  try{
   const data=await api((search?'search/multi':'discover/'+f)+'?'+params)
   if(n!==request||!grid.isConnected)return
   grid.insertAdjacentHTML('beforeend',search?data.results.map(d=>`<button class="match" data-info="${remember(d)}">
    ${d.poster_path?`<img loading="lazy" alt="" src="${img(d.poster_path,92)}">`:`<span>${icon(type(d)==='movie'?'film':'tv')}</span>`}
    <div><strong>${title(d)}</strong><small>${type(d)==='tv'?'TV Show':'Movie'}${year(d)?' · '+year(d):''}${d.original_title&&d.original_title!==(d.title||d.name)?' · '+esc(d.original_title):''}</small></div>${icon('next')}</button>`).join(''):cards(data.results))
   status.innerHTML=page<Math.min(500,data.total_pages)?'<button>Load more</button>':grid.children.length?'':'No titles found. Try a different search or filter.'
   page++
  }catch(err){
   if(n!==request||!grid.isConnected)return
   if(search&&page===1){
    const matches=Array.from(items.values()).filter(d=>(d.title||d.name||'').toLowerCase().includes(q))
    grid.innerHTML=cards(matches.slice(0,40))
   }
   const local=search&&page===1&&grid.children.length
   const message=local?'Showing previously loaded titles.':err.retry?'Catalog busy.':'Connection failed.'
   status.innerHTML=message+' <button>Retry</button>'
   const button=status.querySelector('button')
   if(err.retry){
    button.disabled=true
    button.textContent='Retry in '+err.retry+'s'
    setTimeout(()=>{button.disabled=false;button.textContent='Retry'},err.retry*1000)
   }
  }
 }
 status.onclick=e=>{if(e.target.closest('button'))load(page===1)}
 function schedule(ms){
  request++
  clearTimeout(timer)
  status.textContent=''
  timer=setTimeout(load,ms)
 }
 if(search){
  suggestions()
  $('#query').focus()
  $('#query').oninput=()=>schedule(220)
  $('#kind').onchange=()=>schedule(0)
  $('#query').onkeydown=e=>{if(e.key==='Enter')schedule(0)}
 }
 else{updateGenres();$('.filters').onchange=e=>{if(e.target.id==='format')updateGenres();schedule(250)};load()}
}
function navigate(url){
 if(location.pathname+location.hash!==url)history.pushState({},'',url)
 route()
}
function route(){
 clearTimeout(timer);generation++;story?.cancel()
 playing=null
 if(modal.open)modal.close()
 const r=location.hash.slice(1)||'home'
 const match=location.pathname.match(/^\/(watch\/)?(tv|movie)\/(\d+)(?:\/(\d+)\/(\d+))?$/)
 const active=match?match[2]:r
 document.querySelectorAll('header a').forEach(a=>a.classList.toggle('current',a.hash==='#'+active))
 document.title='Streamit · Movies & TV Shows'
 window.scrollTo(0,0)
 if(location.pathname.startsWith('/person/'))return personPage(location.pathname.slice(1))
 const pair=r.match(/^pair\/(\d+)\/(\d+)$/)
 if(pair){main.innerHTML='';return pairShelf(pair.slice(1))}
 if(match)return mediaPage(match[2]+'/'+match[3],!!match[1],+match[4]||1,+match[5]||1)
 if(r==='history'){
  main.innerHTML='<section class="page"><h1>Continue Watching</h1><div id="history" class="resumes"></div></section>'
  $('#history').innerHTML=resumeCards()||'<p>Start a movie or episode and your progress will appear here.</p>'
 }else if(['movie','tv','discover','list','search'].includes(r))browse(r)
 else home()
}
window.onpopstate=route
function details(d){navigate('/'+key(d))}
function compact(d){
 const {seasons,cast,similar,episodes,credits,...rest}=d
 return rest
}
function resumeCards(){
 return recent.map(d=>`<div class="resumeTile"><button data-play="${remember(d)}">
 ${d.backdrop_path?'<img src="'+img(d.backdrop_path,500)+'" alt="">':''}
 ${icon('play')}<div><strong>${title(d)}</strong><small>${type(d)==='tv'?'S'+d.season+' · E'+d.episode+' · ':''}${Math.ceil((d.duration-d.time)/60)} min left</small></div>
 <progress max="${d.duration}" value="${d.time}"></progress></button>
 <button class="remove" data-remove="${key(d)}" aria-label="Remove ${title(d)} from Continue Watching">${icon('close')}</button></div>`).join('')
}
function play(d,s,e){
 const last=recent.find(x=>key(x)===key(d))
 navigate('/watch/'+key(d)+(type(d)==='tv'?'/'+(s||last?.season||1)+'/'+(e||last?.episode||1):''))
}
const origin='https://embed.vidrift.net'
let playing
async function mediaPage(path,watch,s,e){
 const id=generation
 main.innerHTML=skeleton()
 let d
 try{d=await api(path)}catch{
  if(id===generation)location.replace(navigator.onLine?'/404.html':'/offline.html')
  return
 }
 if(id!==generation)return
 const last=recent.find(x=>key(x)===path)
 if(!watch)s=last?.season||1
 const tv=type(d)==='tv'
 document.title=title(d)+' · Streamit'
 remember(d)
 const poster=d.poster_path?'<img class="art" src="'+img(d.poster_path)+'" alt="">':''
 const info=[['Released',d.release_date||d.first_air_date],['Language',d.original_language?.toUpperCase()],['Status',d.status],[tv?'Creator':'Director',d.director],['Episodes',d.number_of_episodes]].filter(x=>x[1])
 const bg=d.backdrop_path?'<img class="back" src="'+img(d.backdrop_path,innerWidth>750?1280:780)+'" alt="">':''
 main.innerHTML=`<div class="crumb"><a href="#${type(d)}">${tv?'TV Shows':'Movies'}</a>${icon('next')}<button data-info="${path}">${title(d)}</button>${watch?icon('next')+'Watching':''}</div>
 ${watch?`<section class="theater watchPage"><iframe title="VidRift player" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>
 <div class="heading"><h2>${title(d)}</h2><small id="now">${tv?'S'+s+' · E'+e:''}</small><button data-info="${path}">${icon('info')} Details</button></div></section>`:
 `<section class="detail">${bg}${poster}<article>
 <label>${tv?'TV SERIES':'MOVIE'}</label>
 <h1>${title(d)}</h1>${meta(d)}<p>${esc(d.overview)}</p>
 ${actions(d)}${d.trailer?'<button class="trailer">Watch trailer ↗</button>':''}</article></section>
 <section class="facts">${info.map(([k,v])=>`<div><small>${k}</small><strong>${d.directorSlug&&v===d.director?d.directors.map(p=>`<a class="director" href="/person/${p.slug}">${esc(p.name)} ↗</a>`).join(""):esc(v)}</strong></div>`).join('')}</section>`}
 ${tv&&!watch?`<section class="episodeSection"><div class="heading"><h2>Episodes</h2>
 ${d.seasons?.length?select('season',d.seasons.filter(x=>x.season_number).map(x=>[x.season_number,'Season '+x.season_number])):'<input aria-label="Season" id="season" type="number" min="1" max="999" value="'+s+'">'}
 <input id="filterEpisodes" type="search" aria-label="Search episodes" placeholder="Find an episode"></div><div id="episodes"></div></section>`:''}
 ${d.cast?.length&&!watch?`<section><h2>Cast</h2><div class="cast">${d.cast.map(x=>`<a href="/person/${x.slug}"><div>${x.profile_path?'<img loading="lazy" src="'+img(x.profile_path,185)+'" alt="">':'<span>'+esc(x.name[0])+'</span>'}<strong>${esc(x.name)}</strong><small>${esc(x.character)}</small></div></a>`).join('')}</div></section>`:''}`
 if($('.trailer'))$('.trailer').onclick=()=>{
  modal.innerHTML='<button class="close" data-close aria-label="Close">'+icon('close')+'</button><iframe title="Trailer" allowfullscreen src="https://www.youtube-nocookie.com/embed/'+encodeURIComponent(d.trailer)+'"></iframe>'
  modal.showModal()
 }
 if(watch){
  const frame=$('iframe')
  playing={...compact(d),season:s,episode:e,time:0}
  const time=last?.season===s&&last.episode===e?last.time:0
  if(time)frame.addEventListener('load',()=>frame.contentWindow?.postMessage({type:'vidrift:resume',currentTime:time},origin),{once:true})
  nativePlayer(frame)
  frame.src=origin+'/embed/'+path+(tv?'/'+s+'/'+e:'')+'?brandColor=c2ff53&exit=1&autonext=0&fs=parent&mobileSheets=fullscreen&uiScale='+(innerWidth<700?'0.85':'1')
  return
 }
 if(tv){
  const box=$('#episodes'),season=$('#season'),filter=$('#filterEpisodes')
  season.value=s
  async function load(attempt=0){
   const number=Number(season.value)||1
   box.innerHTML='Loading…'
   const data=await api(path+'/season/'+number).catch(()=>({episodes:[]}))
   if(number!==Number(season.value)||!box.isConnected)return
   function render(){
    const query=filter.value.trim().toLowerCase()
    box.innerHTML=data.episodes.filter(x=>(x.episode_number+' '+x.name).toLowerCase().includes(query)).map(x=>{
     const active=number===(watch?s:last?.season)&&x.episode_number===(watch?e:last?.episode)
     const still=x.still_path||d.backdrop_path
     return `<button class="${active?'selected':''}" data-play="${path}" data-season="${number}" data-episode="${x.episode_number}">
     ${still?'<img loading="lazy" src="'+img(still,300)+'" alt="">':''}<div><strong>${x.episode_number}. ${esc(x.name)}</strong><small>${active?(watch?'Playing · ':'Resume · '):''}${x.runtime?x.runtime+' min ':''}${esc(x.air_date)}</small><p>${esc(x.overview)}</p></div>${icon('play')}</button>`
    }).join('')||(data.episodes.length?'No episodes match.':'<form><input aria-label="Episode number" placeholder="Episode number" type="number" min="1" max="9999" required><button>Play episode</button></form>')
    if(box.querySelector('form'))box.querySelector('form').onsubmit=event=>{event.preventDefault();play(d,number,box.querySelector('input').value)}
   }
   filter.oninput=render;render()
   if(data.pending&&attempt<3)setTimeout(()=>{if(box.isConnected&&number===Number(season.value))load(attempt+1)},6000)
  }
  season.onchange=()=>load();load()
 }
 const row=rail('More like this','film')
 const related=d.similar?.length?d.similar:(await api('discover/'+type(d)+'?with_genres='+(d.genres?.[0]?.id||''))).results
 row.innerHTML=cards(related.filter(x=>x.id!==d.id))
 if(d.pending&&!watch){
  let attempts=0
  const check=async()=>{
   if(generation!==id)return
   const fresh=await api(path).catch(()=>null)
   if(id!==generation)return
   if(fresh&&!fresh.pending){if($('#filterEpisodes')?.value)return;const y=scrollY;await mediaPage(path,false,s,e);window.scrollTo(0,y)}
   else if(++attempts<3)setTimeout(check,8000)
  }
  setTimeout(check,4000)
 }
}


window.onmessage=e=>{
 if(e.origin!==origin||!playing||e.source!==$('iframe')?.contentWindow)return
 const m=e.data||{}
 $('iframe').update?.(m)
 if(m.type==='vidrift:exit'){details(playing);return}
 if(m.type==='vidrift:episode'&&type(playing)==='tv'&&Number(m.season)>0&&Number(m.episode)>0){
  playing.season=Number(m.season);playing.episode=Number(m.episode)
  history.replaceState({},'','/watch/'+key(playing)+'/'+playing.season+'/'+playing.episode)
  $('#now').textContent='S'+playing.season+' · E'+playing.episode
 }
 if(m.type==='vidrift:ended'||(m.type==='vidrift:progress'&&m.duration>0&&m.currentTime>=m.duration*.97)){
  const watched=read('finished')
  if(!watched.includes(key(playing)))write('finished',[key(playing),...watched].slice(0,500))
 }
 if(m.type==='vidrift:ended'){
  recent=recent.filter(x=>key(x)!==key(playing))
  write('recent',recent)
 }
 if(m.type==='vidrift:progress'&&Number.isFinite(m.currentTime)&&Number.isFinite(m.duration)&&m.duration>0){
  playing={...playing,time:m.currentTime,duration:m.duration,season:Number(m.season)||playing.season,episode:Number(m.episode)||playing.episode}
  recent=recent.filter(x=>key(x)!==key(playing))
  if(playing.time<playing.duration*.97)recent.unshift(playing)
  recent=recent.slice(0,20);write('recent',recent)
 }
}
modal.onclose=()=>{modal.innerHTML=''}
document.addEventListener('click',e=>{
 const aLink=e.target.closest('a[href^="#"]')
 const profile=e.target.closest('a[href^="/person/"]')
 if(profile&&!e.ctrlKey&&!e.metaKey){e.preventDefault();navigate(profile.pathname);return}
 if(aLink&&!e.ctrlKey&&!e.metaKey){e.preventDefault();navigate('/'+aLink.hash);return}
 if(e.target===modal&&e.clientX!==undefined){
  const r=modal.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()
 }
 const b=e.target.closest('button')
 if(!b)return
 const a=b.dataset
 if('close'in a)modal.close()
 if('retry'in a)route()
 if(a.remove){recent=recent.filter(x=>key(x)!==a.remove);write('recent',recent);route()}
 if(a.step)hero((Number($('#hero').dataset.index)+Number(a.step)+featured.length)%featured.length)
 if(a.slide)hero(+a.slide)
 if(a.info){
  const q=$('#query')?.value.trim()
  if(q)write('queries',[q,...read('queries').filter(t=>t!==q)].slice(0,8))
  details(items.get(a.info))
 }
 if(a.play)play(items.get(a.play),a.season,a.episode)
 if(a.save){
  const d=compact(items.get(a.save))
  saved=saved.some(x=>key(x)===a.save)?saved.filter(x=>key(x)!==a.save):[d,...saved]
  write('saved',saved);if(location.hash==='#list')route()
  document.querySelectorAll('[data-save="'+a.save+'"]').forEach(btn=>btn.innerHTML=savedLabel(d))
 }
 if(a.scroll||a.tab){
  const row=b.closest('section').lastElementChild
  if(a.scroll)row.scrollBy({left:row.clientWidth*Number(a.scroll),behavior:'smooth'})
  else{
   b.parentElement.querySelector('.active').classList.remove('active');b.classList.add('active')
   row.tab=a.tab
   if(row.list)row.innerHTML=cards(row.list.filter(x=>a.tab==='all'||type(x)===a.tab))||'No titles in this category.'
   row.scrollLeft=0
  }
 }
})
route()

document.addEventListener('error',e=>{
 const image=e.target
 if(image.tagName!=='IMG'||image.classList.contains('missingArt'))return
 if(image.closest('.ticket,.poster,.cast,.resumeTile,.upNext')){
  image.src='/favicon.svg'
  image.classList.add('missingArt')
 }else image.hidden=true
},true)

function quickPick(){
 const panel=document.createElement('section')
 panel.className='pick'
 panel.innerHTML=`<div class="pickBar">
 <div class="pickTitle"><svg viewBox="0 0 44 44" aria-hidden="true"><path fill="currentColor" d="M21 1c2 15 5 18 21 21-16 2-19 5-21 21C18 27 15 24 0 22 15 19 18 16 21 1"/><circle cx="36" cy="7" r="4" fill="currentColor"/></svg>
 <div><h2>One for tonight</h2><small>Set the time and mood. Get one movie.</small></div></div>
 <div class="pickControls">
 ${select('timeBudget',[[120,'Up to 2 hours'],[75,'75 min'],[90,'90 min'],[150,'2½ hours'],[240,'4 hours']])}
 ${select('pickMood',[[0,'Any mood'],[35,'Make me laugh'],[53,'Keep me guessing'],[10749,'Romance'],[27,'Scare me'],[878,'Sci-fi'],[28,'Action'],[16,'Animation'],[18,'Drama']])}
 <button class="primary" id="chooseFilm">Pick for me ${icon('next')}</button></div></div>
 <div class="pickResult" aria-live="polite"></div>`
 main.append(panel)
 const time=$('#timeBudget'),mood=$('#pickMood'),output=panel.lastElementChild
 time.setAttribute('aria-label','Maximum runtime')
 mood.setAttribute('aria-label','Mood')
 const seen=new Set()
 let serial=0
 async function choose(){
  const request=++serial
  const valid=()=>panel.isConnected&&request===serial
  output.innerHTML='<div class="pickLoading">Choosing a movie…</div>'
  try{
   const {results}=await api('pick/'+time.value+'/'+mood.value)
   if(!valid())return
   const skip=new Set([...recent.map(key),...read('finished')])
   const choices=results.filter(id=>!seen.has(id)&&!skip.has('movie/'+id))
   if(!choices.length){
    output.innerHTML='<p>No more matches. Try a different mood or allow more time.</p><button data-reset>Start over</button>'
    return
   }
   const fromList=saved.find(x=>type(x)==='movie'&&choices.includes(x.id))
   const id=fromList?.id||choices[Math.floor(Math.random()*Math.min(6,choices.length))]
   const d=await api('movie/'+id)
   if(!valid())return
   if(!d.runtime||d.runtime>+time.value||(+mood.value&&!d.genres?.some(g=>g.id===+mood.value))){
    seen.add(id)
    output.innerHTML='<button data-another>Movie details changed. Try again</button>'
    return
   }
   seen.add(id)
   const end=new Date(Date.now()+d.runtime*60000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})
   const genre=d.genres?.find(g=>g.id===+mood.value)||d.genres?.[0]
   output.innerHTML=`<div class="ticket">
   <img alt="" src="${img(d.poster_path)}">
   <div><small>${fromList?'From My List · ':''}${esc(genre?.name||'Movie')} · ${d.runtime} min · Ends at ${end}</small>
   <h3>${title(d)} <span>${year(d)}</span></h3>
   <p>${esc(d.overview||d.tagline||'')}</p>
   <div class="actions"><button class="primary" data-play="${remember(d)}">${icon('play')}Watch now</button>
   <button data-another>Another pick</button><button data-info="${key(d)}">Details</button></div></div></div>`
   if(output.getBoundingClientRect().bottom>innerHeight-85)panel.scrollIntoView({block:"start"})
  }catch{if(valid())output.innerHTML='<button data-another>Couldn’t load a pick. Try again</button>'}
 }
 $('#chooseFilm').onclick=choose
 time.onchange=mood.onchange=()=>{if(output.childElementCount)choose()}
 output.onclick=e=>{
  if(e.target.closest('[data-reset]')){seen.clear();mood.value='0';time.value='120';choose()}
  if(e.target.closest('[data-another]'))choose()
 }
}
