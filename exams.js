// Calendar days are stored as YYYY-MM-DD. UTC arithmetic avoids daylight-saving offsets.
let exams=[], plannerDay
function parseExamDate(text){
  const value=text.trim()
  const parts=value.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/)
  const iso=parts?parts[3]+'-'+parts[2].padStart(2,'0')+'-'+parts[1].padStart(2,'0'):value
  if(!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(iso))return ''
  const date=new Date(iso+'T00:00:00Z')
  return Number.isFinite(+date)&&date.toISOString().slice(0,10)===iso?iso:''
}
const displayDate=iso=>iso.split('-').reverse().join('.')
const daysUntil=(date,today)=>(Date.parse(date)-Date.parse(today))/86400000
// A link points to a deck root or to a full section path within that deck.
function includesScope(parent,child){
  return parent.deck===child.deck&&(!parent.section||parent.section===child.section||
    child.section.startsWith(parent.section+'::'))
}
function normalizeExam(x){
  const {deck,section,...exam}=x
  const links=x.links===undefined?(deck?[{deck,section}]:[]):x.links
  if(!Array.isArray(links)||!links.every(l=>l&&typeof l.deck==='string'&&l.deck&&typeof l.section==='string'))
    throw Error('Invalid exam links.')
  return {...exam,links}
}
function scopeName(link){
  const d=decks.find(d=>d.id===link.deck)
  let parts=link.section?link.section.split('::'):[]
  if(d?.semester){
    parts=parts.slice(1)
    if(parts.length)parts[0]=parts[0].replace(/^Semester \d+\s*/i,'')
    if(parts[0]==='Klausuren'&&parts.length>1)parts.shift()
  }else if(parts[0]===d?.name)parts.shift()
  return [d?.name||'Missing deck',...parts].join(' › ')
}
function examCards(links){
  const result=[]
  for(const d of decks){
    const paths=links.filter(link=>link.deck===d.id)
    if(!paths.length)continue
    for(const c of d.cards){
      if(paths.some(p=>includesScope(p,{deck:d.id,section:c.section||''})))result.push({c,d})
    }
  }
  return result
}
function chooseMaterial(initial,apply,options={}){
  let picked=initial.slice()
  const expanded=new Set(),nodes=[]
  const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'})
  function build(d,node){
    const link={deck:d.id,section:node.path}
    const id=nodes.length
    const item={link,id,label:node.path?node.label:d.name,count:node.count}
    nodes.push(item)
    if(picked.some(p=>includesScope(link,p)&&p.section!==link.section))expanded.add(id)
    item.children=[...node.children.values()].sort((a,b)=>collator.compare(a.label,b.label)).map(child=>build(d,child))
    return item
  }
  const roots=[]
  for(const d of decks){
    const allowed=options.within?.filter(link=>link.deck===d.id)
    if(allowed&&!allowed.length)continue
    const {root,paths}=sectionTree(d)
    if(!allowed||allowed.some(link=>!link.section))roots.push(build(d,root))
    else for(const link of allowed){
      const node=paths.get(link.section)
      if(node)roots.push(build(d,{...node,label:scopeName(link)}))
    }
  }
  dialog(options.title||'Choose study material',`
    <p>Expand a deck to find a subject or lecture. Check items across decks. A checked parent includes everything inside it.</p>
    <input autofocus id="scopeSearch" type="search" placeholder="Find a subject or section" aria-label="Find a subject or section">
    <div id="scopeTree"></div>
    <div class="scopeFooter"><b id="scopeCount" aria-live="polite"></b><button class="plain" id="clearScopes" type="button">Clear all</button></div>`,
    options.submit||'Apply selection',()=>apply(picked))
  const tree=$('#scopeTree')
  function draw(){
    const query=$('#scopeSearch').value.trim().toLowerCase()
    const offset=tree.scrollTop
    function renderNode(item,depth,showAll){
      const {id,link,label,count,children}=item
      const matches=showAll||label.toLowerCase().includes(query)
      const open=expanded.has(id)||!!query
      const nested=open?children.map(child=>renderNode(child,depth+1,matches)).join(''):''
      if(!matches&&!nested)return ''
      const checked=picked.some(p=>p.deck===link.deck&&p.section===link.section)
      const subset=!checked&&picked.some(p=>includesScope(link,p))
      const covered=!checked&&picked.some(p=>includesScope(p,link))
      const title=esc(scopeName(link))
      const toggle=children.length?`<button type="button" class="scopeToggle" aria-expanded="${open}" aria-label="${open?'Collapse':'Expand'} ${esc(label)}" ${query?'disabled':''}>${open?'⌄':'›'}</button>`:'<span class="scopeSpace"></span>'
      const caption=children.length?`<button type="button" class="scopeName" title="${title}" ${query?'disabled':''}>${esc(label)}</button>`:`<label class="scopeName" for="scope-${id}" title="${title}">${esc(label)}</label>`
      return `<div class="scopeRow" data-node="${id}" style="padding-left:${Math.min(depth,8)*16}px">
        ${toggle}<input type="checkbox" id="scope-${id}" aria-label="${title}" ${checked||covered?'checked':''} ${covered?'disabled':''} ${subset?'data-partial':''}>
        ${caption}<span>${count}</span></div>`+nested
    }
    tree.innerHTML=roots.map(r=>renderNode(r,0,false)).join('')||'<p>No matching sections</p>'
    tree.querySelectorAll('[data-partial]').forEach(box=>box.indeterminate=true)
    tree.scrollTop=offset
    $('#scopeCount').textContent=picked.length+' selected · '+examCards(picked).length+' cards'
    $('#clearScopes').disabled=!picked.length
    if(options.required)modal.querySelector('.primary').disabled=!picked.length
  }
  tree.onclick=e=>{
    const button=e.target.closest('button')
    if(!button)return
    const id=Number(button.closest('.scopeRow').dataset.node)
    if(expanded.has(id))expanded.delete(id)
    else expanded.add(id)
    draw()
    tree.querySelector('[data-node="'+id+'"] .scopeToggle')?.focus({preventScroll:true})
  }
  tree.onchange=e=>{
    const box=e.target
    const {link}=nodes[box.closest('.scopeRow').dataset.node]
    picked=picked.filter(p=>!includesScope(link,p))
    if(box.checked)picked.push(link)
    draw()
    document.getElementById(box.id)?.focus({preventScroll:true})
  }
  $('#clearScopes').onclick=()=>{picked=[];draw()}
  $('#scopeSearch').oninput=()=>{tree.scrollTop=0;draw()}
  draw()
}

function examLink(exam){
  const deck=decks.find(d=>d.id===exam.deck)
  if(!deck)return null
  if(exam.section&&!deck.cards.some(c=>c.section===exam.section||c.section?.startsWith(exam.section+'::')))return null
  return deck
}
async function readExams(){
    const data=(await call('loadExams')).map(normalizeExam)
    if(!data.every(x=>x&&typeof x.name==='string'&&typeof x.id==='string'&&
        typeof x.date==='string'&&parseExamDate(x.date)===x.date&&x.date)||
        new Set(data.map(x=>x.id)).size!==data.length)throw Error('Invalid exam data.')
    return data
}
async function openPlanner(){
  let data
  try{data=await readExams()}catch(error){
    notify('Could not open the exam planner. '+error.message)
    return
  }
  exams=data
  if(current)lastDeck=current.id
  current=null
  section=''
  session=null
  filterDeck=null
  view('planner',`<div class="planner">
    <h1>Exam planner</h1>
    <div class="planColumns">
      <form class="panel" id="examForm"></form>
      <section id="agenda" aria-label="Exam dates"></section>
    </div>
  </div>`)
  examForm()
  renderAgenda()
}
function examForm(exam){
  const form=$('#examForm')
  form.innerHTML=`<h2>${exam?'Edit exam':'Add exam'}</h2>
    <label for="subject">Exam name</label>
    <input id="subject" required maxlength="120" placeholder="e.g. Financial Management" value="${esc(exam?.name||'')}">
    <label for="examDate">Exam date</label>
    <div class="dateField"><input required placeholder="DD.MM.YYYY" id="examDate" autocomplete="off" value="${exam?displayDate(exam.date):''}">
    <button id="pickDate" type="button" aria-label="Choose a date" aria-expanded="false" title="Choose a date"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg></button></div>
    <div id="month" hidden></div>
    <label for="chooseMaterial">Study material <span>Optional</span></label>
    <div id="examSections"></div>
    <button type="button" id="chooseMaterial">Choose sections</button>
    <div class="actions">${exam?'<button type="button" id="cancelExam">Cancel</button>':''}
    <button class="primary" type="submit">${exam?'Save changes':'Add exam'}</button></div>`
  const name=$('#subject'), date=$('#examDate')
  name.oninput=()=>name.setCustomValidity('')
  date.oninput=()=>date.setCustomValidity('')
  $('#pickDate').onclick=()=>{
    const calendar=$('#month')
    calendar.hidden=!calendar.hidden
    $('#pickDate').setAttribute('aria-expanded',String(!calendar.hidden))
    if(!calendar.hidden)drawMonth((parseExamDate(date.value)||day(new Date())).slice(0,7))
  }
  let links=exam?.links.slice()||[]
  function showLinks(){
    $('#examSections').innerHTML=links.map((link,i)=>`<div class="chosenScope"><span>${esc(scopeName(link))}${examLink(link)?'':' (unavailable)'}</span><button type="button" aria-label="Remove ${esc(scopeName(link))}" data-remove="${i}">×</button></div>`).join('')
    $('#chooseMaterial').textContent=links.length?'Change sections · '+examCards(links).length+' cards':'Choose sections'
    $('#chooseMaterial').disabled=!decks.length
  }
  $('#examSections').onclick=e=>{
    const button=e.target.closest('[data-remove]')
    if(button){links.splice(Number(button.dataset.remove),1);showLinks()}
  }
  $('#chooseMaterial').onclick=()=>chooseMaterial(links,selection=>{links=selection;showLinks()})
  showLinks()
  if(exam){
    $('#cancelExam').onclick=()=>examForm()
    name.focus()
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if(busy)return
    const iso=parseExamDate(date.value)
    if(!name.value.trim())name.setCustomValidity('Enter an exam name.')
    if(!iso)date.setCustomValidity('Enter a valid date, for example 24.01.2027.')
    if(!form.reportValidity())return
    const record={id:exam?.id||crypto.randomUUID(),name:name.value.trim(),date:iso,links}
    saveExams(exam?exams.map(x=>x.id===record.id?record:x):[...exams,record],exam?'Exam updated':'Exam added')
  }
}
function drawMonth(ym){
  const date=new Date(ym+'-01T00:00:00Z')
  const calendar=$('#month')
  const month=date.getUTCMonth(), year=date.getUTCFullYear()
  const length=new Date(Date.UTC(year,month+1,0)).getUTCDate()
  const first=(date.getUTCDay()+6)%7
  const today=day(new Date()), selection=parseExamDate($('#examDate').value)
  calendar.innerHTML=`<div class="monthTop"><button type="button" aria-label="Previous month" data-step="-1">‹</button>
    <b>${date.toLocaleDateString('en-GB',{timeZone:'UTC',month:'long',year:'numeric'})}</b>
    <button type="button" aria-label="Next month" data-step="1">›</button></div>
    <div class="monthDays">${['Mo','Tu','We','Th','Fr','Sa','Su'].map(d=>'<span>'+d+'</span>').join('')}${'<i></i>'.repeat(first)}
    ${Array.from({length},(_,i)=>{
      const iso=ym+'-'+String(i+1).padStart(2,'0')
      return `<button type="button" class="${iso===selection?'primary':iso===today?'active':''}" data-date="${iso}">${i+1}</button>`
    }).join('')}</div>`
  calendar.onclick=e=>{
    const button=e.target.closest('button')
    if(!button)return
    if(button.dataset.step){
      date.setUTCMonth(month+Number(button.dataset.step))
      if(date.getUTCFullYear()>=1000&&date.getUTCFullYear()<=9999)drawMonth(date.toISOString().slice(0,7))
      return
    }
    $('#examDate').value=displayDate(button.dataset.date)
    $('#examDate').setCustomValidity('')
    $('#pickDate').click()
    $('#examDate').focus()
  }
}
function saveExams(next,message){
  run(async()=>{
    try{await call('saveExams',{exams:next})}
    catch(error){notify(error.message);return}
    exams=next
    examForm()
    renderAgenda()
    notify(message)
  })
}
function renderAgenda(){
  plannerDay=day(new Date())
  const sorted=[...exams].sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name))
  const upcoming=sorted.filter(x=>x.date>=plannerDay)
  const past=sorted.filter(x=>x.date<plannerDay).reverse()
  function row(x){
    const days=daysUntil(x.date,plannerDay)
    const when=days===0?'Today':days===1?'Tomorrow':days>1?days+' days left':'Past'
    const date=new Date(x.date+'T00:00:00Z')
    const count=examCards(x.links).filter(({c})=>due(c)).length
    const links=x.links.map((link,i)=>examLink(link)?
      `<button class="linkDeck" data-exam-op="open" data-link="${i}">${esc(scopeName(link))} →</button>`:
      `<p>${esc(scopeName(link))} (unavailable)</p>`).join('')
    return `<article class="examRow" data-exam="${exams.indexOf(x)}">
      <div class="dateTile"><span>${date.toLocaleDateString('en-GB',{timeZone:'UTC',month:'short'})}</span><b>${date.getUTCDate()}</b></div>
      <div class="examInfo"><h3>${esc(x.name)}</h3>
      <p>${date.toLocaleDateString('en-GB',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short',year:'numeric'})} · ${when}</p>
      ${links}
      ${x.links.length?`<button class="primary examStudy" data-exam-op="study" ${count?'':'disabled'}>${count?'Study '+count+' due':'No cards due'}</button>`:''}</div>
      <button class="plain" data-exam-op="edit">Edit</button><button class="plain danger" aria-label="Delete exam" title="Delete exam" data-exam-op="delete"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg></button></article>`
  }
  const agenda=$('#agenda')
  agenda.innerHTML=`<h2>Upcoming exams <span>${upcoming.length}</span></h2>
    ${upcoming.length?upcoming.map(row).join(''):'<div class="panel emptyAgenda"><h3>No upcoming exams</h3><p>Enter a name and date to start your countdown.</p></div>'}
    ${past.length?'<details><summary>Past exams ('+past.length+')</summary>'+past.map(row).join('')+'</details>':''}`
  agenda.onclick=e=>{
    const button=e.target.closest('[data-exam-op]')
    if(!button||busy)return
    const x=exams[button.closest('article').dataset.exam]
    switch(button.dataset.examOp){
      case 'edit':return examForm(x)
      case 'delete':return dialog('Delete exam?','<p>Remove '+esc(x.name)+' from the planner? Your cards will stay unchanged.</p>','Delete exam',()=>saveExams(exams.filter(y=>y!==x),'Exam deleted'))
      case 'study': {
        const queue=examCards(x.links).filter(({c})=>due(c))
        if(!queue.length)return renderAgenda()
        study(queue)
        session.fromPlanner=true
        return
      }
      case 'open':
        const link=x.links[button.dataset.link]
        current=examLink(link)
        if(!current)return renderAgenda()
        section=link.section
        if(section){
          const open=expandedPaths(current.id)
          const parts=section.split('::')
          for(let i=1;i<parts.length;i++)open.add(parts.slice(0,i).join('::'))
        }
        browse()
    }
  }
}
$('#planner').onclick=()=>act('planner')
setInterval(()=>{
  if(page!=='planner'||busy||modal.open)return
  if(day(new Date())!==plannerDay)return renderAgenda()
  for(const button of document.querySelectorAll('.examStudy')){
    const exam=exams[button.closest('article').dataset.exam]
    const count=examCards(exam.links).filter(({c})=>due(c)).length
    button.disabled=!count
    button.textContent=count?'Study '+count+' due':'No cards due'
  }
},30000)
