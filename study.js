const $ = s => document.querySelector(s)
const main = $('main'), modal = $('dialog')
const call = (op, args={}) => window.webkit.messageHandlers.grove.postMessage({op,...args})
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const day = d => d.toLocaleDateString('sv-SE')
const due = c => !c.due || c.due <= Date.now()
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
  page=name
  $('time').textContent=new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})
  $('#activity').classList.toggle('active',name==='activity')
  $('#library').classList.toggle('active',name!=='activity')
  main.innerHTML=html
  window.scrollTo(0,0)
}
function home() {
  current=null
  section=''
  session=null
  const cards=decks.flatMap(d=>d.cards)
  const count=cards.filter(due).length
  const empty=!decks.length
  const options=tile('import','Import Anki deck','Open an .apkg file from your Mac','import')+tile('new','Create a deck','Write your own flashcards','new')
  view('home',`<section class="hero"><small>${empty?'Welcome to Grove':'Today’s review'}</small>
  <h1>${empty?'Your study space':count?count+' card'+(count===1?'':'s')+' due':'All caught up'}</h1>
  <p>${empty?'Bring your Anki decks or create new cards. Grove schedules your next review as you study.':cards.length+' cards across '+decks.length+' deck'+(decks.length===1?'':'s')}</p>
  ${count?'<button class="primary" data-action="study">Study now →</button>':''}</section>
  <div class="row"><h2>${empty?'Get started':'My decks'}</h2>${empty?'':'<button data-action="import" style="margin-left:auto">Import Anki deck</button><button class="primary" data-action="new">＋ New deck</button>'}</div>
  <div class="grid">${empty?options:decks.map((d,i)=>tile('deck',d.name,d.cards.filter(due).length+' due · '+d.cards.length+' cards','deck:'+i)).join('')}</div>
  ${empty?'<p class="hint">Your cards and study progress stay on this Mac.</p>':''}`)
}
function activity() {
  const history={}
  for(const d of decks) for(const [key,n] of Object.entries(d.history)) history[key]=(history[key]||0)+n
  const dates=Array.from({length:7},(_,i)=>{const date=new Date(); date.setDate(date.getDate()-6+i); return date})
  const peak=Math.max(1,...dates.map(d=>history[day(d)]||0))
  view('activity',`<small>Last seven days</small><h1>Activity</h1><section class="panel"><h2>${history[day(new Date())]||0} reviews today</h2>
  ${dates.map(d=>{const n=history[day(d)]||0;return `<div class="metric"><span style="width:115px">${d.toLocaleDateString('en-US',{weekday:'short',day:'numeric',month:'short'})}</span><div class="track"><div style="width:${100*n/peak}%"></div></div>${n}</div>`}).join('')}</section>`)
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
      try{name=decodeURIComponent(name)}catch{}
      const id=d.media[name], ext=name.split('.').pop()
      if(!/^\d+$/.test(id)||!/^\w+$/.test(ext)) return '<em>Missing media</em>'
      const src='grove://media/'+d.id+'/'+id+'/'+ext
      return tag==='img'?'<img loading="lazy" src="'+src+'">':'<audio controls preload="none" src="'+src+'"></audio>'
    }
    if(['hr','br'].includes(tag)) return '<'+tag+'>'
    const inner=Array.from(node.childNodes,clean).join('')
    return /^(div|b|strong|i|em|p|u|s|ol|ul|li|table|tbody|tr|th|td|sup|sub|code|pre|mark|h[1-6])$/.test(tag)?'<'+tag+'>'+inner+'</'+tag+'>':inner
  }
  return Array.from(template.content.childNodes,clean).join('')
}
function sides(c) {
  if(c.text) return c.fields.map(v=>esc(v).replaceAll('\n','<br>'))
  const [front,back='',...extra]=c.fields
  const cloze=/\{\{c(\d+)::([\s\S]*?)(?:::(.*?))?\}\}/gi
  const more=extra.map(v=>'<p>'+v+'</p>').join('')
  if(/\{\{c\d+::/i.test(front)) {
    const replace=show=>front.replace(cloze,(_,n,value,hint)=>Number(n)===c.ord+1?'<mark>'+(show?value:'['+(hint||'…')+']')+'</mark>':value)
    return [replace(false),replace(true)+'<br>'+back+more]
  }
  return c.ord===1?[back,front+more]:[front,back+more]
}
function selected() {return current.cards.filter(c=>!section||c.section===section)}
function browse() {
  session=null
  const groups=[...new Set(current.cards.map(c=>c.section).filter(Boolean))]
  const count=selected().filter(due).length
  view('browse',`<button class="plain" data-action="home">← All decks</button>
  <div class="row"><h2 class="wrap">${esc(current.name)}</h2><button data-action="delete" class="danger">Delete deck</button></div>
  <div class="row"><select id="section"><option value="">All sections</option>${groups.map(g=>`<option value="${esc(g)}" ${section===g?'selected':''}>${esc(g.split('::').pop())}</option>`).join('')}</select>
  <button data-action="add" style="margin-left:auto">＋ Add card</button><button data-action="study" class="primary" ${count?'':'disabled'}>Study ${count} due</button></div>
  <input type="search" placeholder="Search cards" id="search"><section id="cards" class="panel"></section>`)
  $('#section').onchange=e=>{section=e.target.value;browse()}
  $('#search').oninput=list
  list()
}
function list() {
  const query=$('#search').value.toLowerCase()
  const cards=selected().filter(c=>c.fields.join(' ').toLowerCase().includes(query))
  $('#cards').innerHTML=cards.map(c=>{
    const [q,a]=sides(c)
    return `<details><summary>${render(q,current)}</summary><div class="answer">${render(a,current)}</div><p>${due(c)?'Due now':'Due '+new Date(c.due).toLocaleString()}</p></details>`
  }).join('')||'<p>No cards here yet.</p>'
}
function study() {
  const queue=(current?[current]:decks).flatMap(d=>(current?selected():d.cards).filter(due).map(c=>({c,d})))
  session={queue,index:0}
  review(false)
}
function intervals(c) {
  const n=c.days||0
  return [0,n?Math.ceil(n*1.25):1,n?Math.ceil(n*2.4):3,n?Math.ceil(n*3.5):5]
}
function review(show) {
  const {queue,index}=session
  session.show=show
  const top=`<div class="row"><button data-action="exit">← End session</button><b>${index} / ${queue.length} reviewed</b></div>`
  if(index===queue.length) {
    view('done',`<section class="panel card center"><small>Session complete</small><h1>${index} reviewed</h1><p>Your next reviews are scheduled.</p><div class="actions center"><button class="primary" data-action="exit">Done</button></div></section>`)
    return
  }
  const {c,d}=queue[index], [front,back]=sides(c)
  view('review',top+`<div class="track"><div style="width:${100*index/queue.length}%"></div></div><section class="panel card"><small>${esc(c.section?.split('::').pop()||d.name)}</small>
  <div class="question">${render(front,d)}</div>${show?'<div class="answer">'+render(back,d)+'</div>':''}</section>
  ${show?'<div class="actions ratings">'+intervals(c).map((days,i)=>`<button data-action="rate:${i}">${i+1} · ${['Again','Hard','Good','Easy'][i]}<span>${days?days+'d':'1m'}</span></button>`).join('')+'</div>':'<div class="actions center"><button class="primary" data-action="flip">Show answer <kbd>Space</kbd></button></div>'}`)
}
async function save() {await call('save',{decks})}
async function rate(i) {
  const {c,d}=session.queue[session.index]
  const days=intervals(c)[i], date=new Date(), key=day(date)
  if(days) date.setDate(date.getDate()+days)
  else date.setMinutes(date.getMinutes()+1)
  Object.assign(c,{days,due:date.getTime()})
  d.history[key]=(d.history[key]||0)+1
  await save()
  session.index++
  review(false)
}
function promptFor(action) {
  modal.innerHTML=`<form><h2>${{new:'Create a deck',add:'Add a card',delete:'Delete this deck?'}[action]}</h2>
  ${action==='new'?'<input autofocus required placeholder="Deck name" maxlength="160">':action==='add'?'<textarea autofocus required placeholder="Question" rows="3"></textarea><textarea required placeholder="Answer" rows="4"></textarea>':'<p>This removes '+esc(current.name)+' and its review history from Grove. Your original file stays unchanged.</p>'}
  <div class="actions"><button type="button" data-action="cancel">Cancel</button><button class="${action==='delete'?'danger':'primary'}">${{new:'Create deck',add:'Save card',delete:'Delete deck'}[action]}</button></div></form>`
  modal.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    const values=Array.from(modal.querySelectorAll('input,textarea'),el=>el.value.trim())
    if(values.some(v=>!v))return
    modal.close()
    run(async()=>{
      if(action==='delete') {
        const id=current.id
        decks=decks.filter(d=>d!==current)
        await save()
        home()
        await call('remove',{id})
        return
      }
      if(action==='new') {
        current={id:crypto.randomUUID(),name:values[0],history:{},media:{},cards:[]}
        decks.push(current)
      } else current.cards.push({fields:values,section,text:true})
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
  run(async()=>{
    const [op,n]=action.split(':')
    switch(op) {
      case 'home': return home()
      case 'activity': return activity()
      case 'cancel': return modal.close()
      case 'new': case 'add': case 'delete': return promptFor(op)
      case 'deck': current=decks[n];section='';return browse()
      case 'exit': return current?browse():home()
      case 'study': return study()
      case 'flip': return review(true)
      case 'rate': return rate(+n)
      case 'import': {
        const d=await call('import')
        if(!d)return
        d.history={}
        if(decks.some(x=>x.name===d.name)) d.name+=' (copy)'
        decks.push(d)
        await save()
        current=d
        section=''
        browse()
        notify('Imported '+d.cards.length+' cards')
      }
    }
  })
}
async function load() {
  try {decks=await call('load');home()}
  catch(e){main.textContent=e.message;busy=true;$('#library').disabled=$('#activity').disabled=true}
}
$('#library').onclick=()=>act('home')
$('#activity').onclick=()=>act('activity')
document.onclick=e=>{const button=e.target.closest('[data-action]');if(button)act(button.dataset.action)}
document.onkeydown=e=>{
  if(page!=='review'||e.metaKey||e.ctrlKey||e.altKey||e.repeat)return
  if(e.code==='Space'){e.preventDefault();if(!session.show)act('flip')}
  if(session.show&&/^[1-4]$/.test(e.key))act('rate:'+(+e.key-1))
  if(e.key==='Escape')act('exit')
}
setInterval(()=>{if(!busy&&!modal.open){if(page==='home')home();if(page==='browse')$('[data-action=study]').disabled=!(selected().filter(due).length);if(page==='browse')$('[data-action=study]').textContent='Study '+selected().filter(due).length+' due'}},30000)
load()
