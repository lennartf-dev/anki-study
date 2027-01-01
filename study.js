const $ = s => document.querySelector(s)
const main = $('main'), modal = $('dialog')
const call = (op, args={}) => window.webkit.messageHandlers.grove.postMessage({op,...args})
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const day = d => d.toLocaleDateString('sv-SE')
const due = c => !c.suspended && !(c.buried>Date.now()) && ( !c.due || c.due <= Date.now())
const icons = {
  import:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  new:'M12 5v14M5 12h14',
  deck:'M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5'
}
const tile = (type,title,detail,action) => `<button class="option" data-action="${action}"><span class="icon"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[type]}"/></svg></span><div><h3>${esc(title)}</h3><p>${esc(detail)}</p></div><b>→</b></button>`
let decks=[], current, section='', session, busy=false, timer, page
function notify(message) {
  const box=$('[role=status]')
  box.textContent=message
  box.hidden=false
  clearTimeout(timer)
  timer=setTimeout(()=>box.hidden=true,5500)
}
function view(name,html) {
  clearTimeout(autoTimer)
  page=name
  $('time').textContent=new Date().toLocaleDateString(prefs.global.language,{weekday:'long',month:'long',day:'numeric'})
  $('#activity').classList.toggle('active',name==='activity')
  $('#daily').classList.toggle('active',name==='daily')
  $('#planner').classList.toggle('active',name==='planner')
  $('#library').classList.toggle('active',!['activity','planner','daily'].includes(name))
  main.innerHTML=html
  window.scrollTo(0,0)
}
function home() {
  if(current)lastDeck=current.id
  current=null
  section=''
  session=null
  const cards=decks.flatMap(d=>d.cards)
  const counts=decks.map(d=>normalQueue(d).length)
  const count=counts.reduce((a,b)=>a+b,0)
  const empty=!decks.length
  filterDeck=null
  const options=tile('import','Import Anki deck','Open an .apkg file from your Mac','import')+tile('new','Create a deck','Write your own flashcards','new')
  view('home',`<section class="hero"><small>${empty?'Welcome to Grove':'Today’s review'}</small>
  <h1>${empty?'Your study space':count?count+' card'+(count===1?'':'s')+' due':'All caught up'}</h1>
  <p>${empty?'Bring your Anki decks or create new cards. Grove schedules your next review as you study.':cards.length+' cards across '+decks.length+' deck'+(decks.length===1?'':'s')}</p>
  ${count?'<button class="primary" data-action="study">Study now →</button>':''}</section>
  <div class="row"><h2>${empty?'Get started':'My decks'}</h2>${empty?'':'<button data-action="import" style="margin-left:auto">Import Anki deck</button><button class="primary" data-action="new">＋ New deck</button>'}</div>
  <div class="grid">${empty?options:decks.map((d,i)=>tile('deck',d.name,counts[i]+' due · '+d.cards.length+' cards','deck:'+i)).join('')}</div>
  ${empty?'<p class="hint">Your cards and study progress stay on this Mac.</p>':''}`)
}
function activity() {
  const history={}
  for(const d of decks) for(const [key,n] of Object.entries(d.history)) history[key]=(history[key]||0)+n
  const dates=Array.from({length:7},(_,i)=>{const date=new Date(studyBoundary(Date.now())); date.setDate(date.getDate()-6+i); return date})
  const peak=Math.max(1,...dates.map(d=>history[day(d)]||0))
  view('activity',`<small>Last seven days</small><h1>Activity</h1><section class="panel"><h2>${history[studyDay()]||0} reviews today</h2>
  ${dates.map(d=>{const n=history[day(d)]||0;return `<div class="metric"><span style="width:115px">${d.toLocaleDateString(prefs.global.language,{weekday:'short',day:'numeric',month:'short'})}</span><div class="track"><div style="width:${100*n/peak}%"></div></div>${n}</div>`}).join('')}</section>`)
}
// Only recreate known card elements. Never mount package HTML or run template scripts.
function render(html,d) {
  const template=document.createElement('template')
  template.innerHTML=html.replace(/\[sound:([^\]]+)\]/gi,(_,file)=>'<audio src="'+esc(file)+'"></audio>')
  const clean=node=>{
    if(node.nodeType===3) return esc(node.data)
    if(node.nodeType!==1) return ''
    const tag=node.localName
    if(['script','style','iframe','object'].includes(tag)) return ''
    if(tag==='img'||tag==='audio') {
      let name=node.getAttribute('src')||''
      if(!Object.hasOwn(d.media,name))try{name=decodeURIComponent(name)}catch{}
      const id=d.media[name], ext=name.split('.').pop()
      if(!/^\d+$/.test(id)||!/^\w+$/.test(ext)) return '<em>Missing media</em>'
      const src='grove://media/'+mediaOwner(d)+'/'+id+'/'+ext
      return tag==='img'?'<img loading="lazy" src="'+src+'">':'<audio controls preload="none" src="'+src+'"></audio>'
    }
    if(tag==='grove-box'){
      const rect=['left','top','width','height'].map(k=>Number(node.getAttribute(k)))
      if(!rect.every(n=>Number.isFinite(n)&&n>=0&&n<=1))return ''
      const style=rect.map((n,i)=>['left','top','width','height'][i]+':'+(n*100)+'%').join(';')
      return '<span class="mask '+(node.hasAttribute('active')?'target':'')+'" style="'+style+'"></span>'
    }
    if(['hr','br'].includes(tag)) return '<'+tag+'>'
    const inner=Array.from(node.childNodes,clean).join('')
    if(tag==='grove-stack')return '<div class="stack">'+inner+'</div>'
    if(tag==='li'&&node.classList.contains('ok'))return '<li class="correct">✓ '+inner+'</li>'
    if(tag==='span'&&node.classList.contains('key'))return ''
    return /^(div|b|strong|i|em|p|u|s|ol|ul|li|table|tbody|tr|th|td|sup|sub|code|pre|mark|h[1-6])$/.test(tag)?'<'+tag+'>'+inner+'</'+tag+'>':inner
  }
  return Array.from(template.content.childNodes,clean).join('')
}
function sides(c) {
  if(c.text) return c.fields.map(v=>esc(v).replaceAll('\n','<br>'))
  const f=c.fields
  const lines=items=>items.filter(Boolean).join('<br>')
  if(c.layout==='Front,FrontImage,Topic,Core,Back,Images,Source')
    return [lines([f[0],f[1]]),lines([f[3],f[4],f[5],f[2],f[6]])]
  if(c.layout==='ID,Topic,Source,Count,Question,Context,FrontOptions,BackOptions,Why')
    return [lines([f[4],f[5],f[3],f[6]]),lines([f[7],f[8],f[1],f[2]])]
  if(c.layout?.startsWith('ID (hidden),Header,Image,Question Mask,')){
    const mask=i=>'<grove-stack>'+f[2]+f[i]+'</grove-stack>'
    return [lines([f[1],mask(3),f[4]]),lines([mask(9),...f.slice(5,9)])]
  }
  if(c.layout?.startsWith('Occlusion,Image,Header,')&&f[0].includes('image-occlusion:rect:')){
    const boxes=Array.from(f[0].matchAll(/\{\{c(\d+)::image-occlusion:rect:([^}]+)\}\}/g))
    const image=answer=>{
      const masks=boxes.map(([,number,params])=>{
        const active=+number===c.ord+1
        const rect=Object.fromEntries(params.split(':').map(p=>p.split('=')))
        if(active?answer:rect.oi!=='1')return ''
        return '<grove-box '+(active?'active ':'')+['left','top','width','height'].map(k=>k+'="'+Number(rect[k])+'"').join(' ')+'></grove-box>'
      }).join('')
      return '<grove-stack>'+f[1]+masks+'</grove-stack>'
    }
    return [lines([f[2],image(false)]),lines([image(true),...f.slice(3)])]
  }
  const [front,back='',...extra]=c.fields
  const cloze=/\{\{c(\d+)::([\s\S]*?)(?:::(.*?))?\}\}/gi
  const more=extra.map(v=>'<p>'+v+'</p>').join('')
  if(/\{\{c\d+::/i.test(front)) {
    const replace=show=>front.replace(cloze,(_,n,value,hint)=>Number(n)===c.ord+1?'<mark>'+(show?value:'['+(hint||'…')+']')+'</mark>':value)
    return [replace(false),replace(true)+'<br>'+back+more]
  }
  return c.ord===1?[back,front+more]:[front,back+more]
}
function selected() {
  const available=current.cards.filter(c=>!section||c.section===section||c.section?.startsWith(section+'::'))
  return filterDeck?.deck===current.id?available.filter(c=>matchesCard(c,filterDeck.query)):available
}
function browse() {
  lastDeck=current.id
  session=null
  if(filterDeck?.deck!==current.id)filterDeck=null
  const tree=sectionTree(current)
  if(!tree.paths.has(section))section=''
  const hasSections=tree.root.children.size>0
  const split=semesterGroups(current).length?'<button data-action="split">Split by semester</button>':''
  view('browse',`<div class="deckhead"><button class="plain" data-action="home">← All decks</button>
    <h2 class="wrap">${esc(current.name)}</h2>${split}<button data-action="delete" class="plain danger">Delete deck</button></div>
    ${filterDeck?'<p>Filtered deck · '+esc(filterDeck.query)+' · R to rebuild · E to clear</p>':''}
    <div class="${hasSections?'explorer':''}">
      ${hasSections?'<aside><div class="sectionhead"><h3>Sections</h3><button class="plain" id="collapse">Collapse all</button></div><div id="branches" aria-label="Deck sections"></div></aside>':''}
      <div class="cardlist">
        <p id="trail" class="wrap"></p><h2 id="selected" class="wrap"></h2>
        <div class="studybar"><button data-action="add">＋ Add card</button><button data-action="study" class="primary">Study</button></div>
        <input type="search" placeholder="Search cards" id="search"><section id="cards" class="panel"></section>
      </div>
    </div>`)
  if(hasSections)mountSections(tree)
  $('#search').value=prefs.global.searchText
  $('#search').oninput=()=>list()
  updateSelection(tree)
}
function list(offset=0) {
  const query=$('#search').value.toLowerCase()
  const cards=selected().filter(c=>matchesCard(c,query))
  const limit=60
  visibleCards=cards.slice(offset,offset+limit)
  const pager=cards.length>limit?'<div class="pager"><button id="prev" '+(offset?'':'disabled')+'>← Previous</button><span>'+(offset+1)+'–'+(offset+visibleCards.length)+' of '+cards.length+'</span><button id="next" '+(offset+limit<cards.length?'':'disabled')+'>Next →</button></div>':''
  $('#cards').innerHTML=pager+visibleCards.map((c,i)=>{
    const [q,a]=sides(c)
    return `<details data-index="${i}"><summary>${badges(c)}${render(q,current)}</summary><div class="answer">${render(a,current)}</div><p>${statusText(c)} ${esc(c.tags?.join(' ')||'')}</p><button data-action="manage:${i}">Card actions</button></details>`
  }).join('')||'<p>No cards here yet.</p>'
  if(pager){
    $('#prev').onclick=()=>list(offset-limit)
    $('#next').onclick=()=>list(offset+limit)
  }
}
function study(custom) {
  const queue=custom||(current?[current]:decks).flatMap(d=>normalQueue(d,current?selected():d.cards))
  session={queue,index:0,auto:false,standard:!custom,since:Date.now()}
  review(false)
}
setInterval(()=>{
  if(page!=='review'||modal.open||busy)return
  const p=profileFor(focused().d)
  const clock=$('#reviewClock')
  if(clock)clock.textContent=Math.min(p.cap,Math.floor(((session.stopped||Date.now())-session.started)/1000))+'s'
  if(prefs.global.timebox&&Date.now()-session.since>=prefs.global.timebox*60000){
    session.since=Date.now()
    notify('Time for a break · '+session.index+' reviews completed')
  }
},500)
function review(show) {
  const {queue,index}=session
  session.show=show
  const top=`<div class="row"><button data-action="exit">← End session</button><b>${prefs.global.counts?(queue.length-index)+' remaining':''}</b><button data-action="more">More <kbd>M</kbd></button></div>`
  if(index===queue.length) {
    view('done',`<section class="panel card center"><small>Session complete</small><h1>${index} reviewed</h1><p>Your next reviews are scheduled.</p><div class="actions center"><button class="primary" data-action="exit">Done</button></div></section>`)
    return
  }
  const {c,d}=queue[index], [front,back]=sides(c)
  const p=profileFor(d)
  if(session.active!==c||session.activeIndex!==index){
    session.started=Date.now()
    session.stopped=null
    session.active=c
    session.activeIndex=index
  }
  if(show&&p.stopTimer)session.stopped??=Date.now()
  session.preview=show?choices(c,p):null
  lastDeck=d.id
  view('review',top+`<div class="track"><div style="width:${100*index/queue.length}%"></div></div><section class="panel card">${p.timer?'<span id="reviewClock" style="float:right"></span>':''}<small>${session.auto?'Auto · ':''}${badges(c)}${esc(c.section?.split('::').pop()||d.name)}</small>
  <div class="question">${render(front,d)}</div>${show?'<div class="answer">'+render(back,d)+'</div>':''}</section>
  ${show?'<div class="actions ratings">'+session.preview.map(({label},i)=>`<button data-action="rate:${i}">${prefs.global.keys[i]} · ${['Again','Hard','Good','Easy'][i]}<span>${prefs.global.intervals?label:''}</span></button>`).join('')+'</div>':'<div class="actions center"><button class="primary" data-action="flip">Show answer <kbd>Space</kbd></button></div>'}`)
  if(p.autoplay&&main.querySelector(show?'.answer audio':'.question audio'))replay('auto')
  scheduleAuto()
}
async function save() {
  if(!await call('save',{decks,backupPrefs:prefs.global}))notify('Library saved. Automatic backup failed.')
}
async function rate(i) {
  const {c,d}=session.queue[session.index]
  checkpoint()
  const key=day(new Date())
  if(c.studiedOn!==key){
    c.firstStudyToday=!c.due
    c.studiedOn=key
  }
  applyRating(c,d,i)
  const today=studyDay()
  d.history[today]=(d.history[today]||0)+1
  await save()
  session.index++
  nextLearning()
  review(false)
}
function promptFor(action) {
  modal.innerHTML=`<form><h2>${{new:'Create a deck',delete:'Delete this deck?'}[action]}</h2>
  ${action==='new'?'<input autofocus required placeholder="Deck name" maxlength="160">':'<p>This removes '+esc(current.name)+' and its review history from Grove. Your original file stays unchanged.</p>'}
  <div class="actions"><button type="button" data-action="cancel">Cancel</button><button class="${action==='delete'?'danger':'primary'}">${{new:'Create deck',delete:'Delete deck'}[action]}</button></div></form>`
  modal.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    const values=Array.from(modal.querySelectorAll('input,textarea'),el=>el.value.trim())
    if(values.some(v=>!v))return
    modal.close()
    run(async()=>{
      if(action==='delete') {
        clearHistory()
        const id=mediaOwner(current)
        decks=decks.filter(d=>d!==current)
        await save()
        home()
        if(!decks.some(d=>mediaOwner(d)===id))await call('remove',{id})
        return
      }
      checkpoint()
      current={id:crypto.randomUUID(),name:values[0],history:{},media:{},cards:[]}
      decks.push(current)
      await save()
      browse()
    })
  }
  modal.showModal()
}
async function run(fn) {
  if(busy)return
  busy=true
  try {await fn()}catch(err){
    notify(err.message||String(err))
    await load()
  } finally {busy=false}
}
function act(action) {
  if(page==='recovery'&&action!=='cancel')return run(load)
  run(async()=>{
    const [op,n]=action.split(':')
    switch(op) {
      case 'split': return splitSemester()
      case 'home': return home()
      case 'activity': return activity()
      case 'daily': return openDaily()
      case 'planner': return openPlanner()
      case 'cancel': return modal.close()
      case 'new': case 'delete': return promptFor(op)
      case 'add': return editFields('add',current)
      case 'more': return more()
      case 'manage': return more({d:current,c:visibleCards[n]})
      case 'deck': current=decks[n];section='';return browse()
      case 'exit': return session?.fromDaily?openDaily():session?.fromPlanner?openPlanner():current?browse():home()
      case 'study': return study()
      case 'flip': return review(true)
      case 'rate': return rate(+n)
      case 'import': {
        const box=$('[role=status]')
        clearTimeout(timer)
        box.textContent='Importing deck and verifying media…'
        box.hidden=false
        let d
        try {d=await call('import')}
        catch(error){notify(error.message||String(error));return}
        box.hidden=true
        if(!d)return
        if(d.error||!Array.isArray(d.cards)||!d.cards.length)return notify(d.error||'No cards found in this file.')
        clearHistory()
        d.history={}
        if(decks.some(x=>x.name===d.name)) d.name+=' (copy)'
        decks.push(d)
        try {await save()}catch(error){
          decks.pop()
          await call('remove',{id:d.id})
          throw error
        }
        current=d
        section=''
        browse()
        notify('Imported '+d.cards.length+' cards')
      }
    }
  })
}
async function load() {
  if(!page)try{await loadPreferences()}catch(e){notify('Settings failed to load · '+e.message)}
  try {
    decks=await call('load')
    clearHistory()
    home()
  } catch(e) {
    view('recovery','<section class="panel"><h2>Could not open your library</h2><p>'+esc(e.message||String(e))+'</p><button class="primary" id="retry">Try again</button></section>')
    $('#retry').onclick=()=>run(load)
  }
}
$('#library').onclick=()=>act('home')
$('#activity').onclick=()=>act('activity')
document.onclick=e=>{const button=e.target.closest('[data-action]');if(button)act(button.dataset.action)}
setInterval(()=>{
  if(busy||modal.open)return
  if(page==='home'&&document.activeElement===document.body)home()
  if(page==='browse'){
    const n=normalQueue(current,selected()).length
    $('[data-action=study]').disabled=!n
    $('[data-action=study]').textContent='Study '+n+' due'
  }
},30000)
