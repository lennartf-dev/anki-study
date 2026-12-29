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
function examLink(exam){
  const deck=decks.find(d=>d.id===exam.deck)
  if(!deck)return null
  if(exam.section&&!deck.cards.some(c=>c.section===exam.section||c.section?.startsWith(exam.section+'::')))return null
  return deck
}
async function openPlanner(){
  let data
  try{
    data=await call('loadExams')
    if(!data.every(x=>x&&typeof x.name==='string'&&typeof x.id==='string'&&
        typeof x.date==='string'&&parseExamDate(x.date)===x.date&&x.date&&
        typeof x.section==='string'&&typeof x.deck==='string')||
        new Set(data.map(x=>x.id)).size!==data.length)throw Error('Invalid exam data.')
  }catch(error){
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
    <label for="examDeck">Deck <span>Optional</span></label>
    <select id="examDeck"><option value="">No linked deck</option>${decks.map(d=>`<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('')}</select>
    <div id="examSections"></div>
    <div class="actions">${exam?'<button type="button" id="cancelExam">Cancel</button>':''}
    <button class="primary" type="submit">${exam?'Save changes':'Add exam'}</button></div>`
  const name=$('#subject'), date=$('#examDate'), deck=$('#examDeck')
  name.oninput=()=>name.setCustomValidity('')
  date.oninput=()=>date.setCustomValidity('')
  $('#pickDate').onclick=()=>{
    const calendar=$('#month')
    calendar.hidden=!calendar.hidden
    $('#pickDate').setAttribute('aria-expanded',String(!calendar.hidden))
    if(!calendar.hidden)drawMonth((parseExamDate(date.value)||day(new Date())).slice(0,7))
  }
  let path=''
  function chooseScope(initial=''){
    const box=$('#examSections')
    box.replaceChildren()
    const d=decks.find(d=>d.id===deck.value)
    path=''
    if(!d)return
    const {root}=sectionTree(d)
    function addLevel(node){
      if(!node.children.size)return
      const label=document.createElement('label')
      label.textContent=node===root?'Section':'Subsection'
      const select=document.createElement('select')
      select.add(new Option(node===root?'All sections':'All subsections',''))
      const children=[...node.children.values()].sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true}))
      for(const child of children)select.add(new Option(child.label,child.path))
      label.append(select)
      box.append(label)
      select.onchange=()=>{
        while(label.nextSibling)label.nextSibling.remove()
        path=select.value||node.path
        if(select.value)addLevel(node.children.get(path))
      }
      const match=children.find(c=>initial===c.path||initial.startsWith(c.path+'::'))
      if(match){
        select.value=match.path
        path=match.path
        addLevel(match)
      }
    }
    addLevel(root)
  }
  deck.onchange=()=>chooseScope()
  if(exam){
    $('#cancelExam').onclick=()=>examForm()
    deck.value=examLink(exam)?exam.deck:''
    chooseScope(exam.section)
    name.focus()
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if(busy)return
    const iso=parseExamDate(date.value)
    if(!name.value.trim())name.setCustomValidity('Enter an exam name.')
    if(!iso)date.setCustomValidity('Enter a valid date, for example 24.01.2027.')
    if(!form.reportValidity())return
    const record={id:exam?.id||crypto.randomUUID(),name:name.value.trim(),date:iso,deck:deck.value,section:path}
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
    const deck=examLink(x), days=daysUntil(x.date,plannerDay)
    const when=days===0?'Today':days===1?'Tomorrow':days>1?days+' days left':'Past'
    const date=new Date(x.date+'T00:00:00Z')
    const link=deck?[deck.name,x.section.split('::').pop()].filter(Boolean).join(' › '):''
    return `<article class="examRow" data-exam="${exams.indexOf(x)}">
      <div class="dateTile"><span>${date.toLocaleDateString('en-GB',{timeZone:'UTC',month:'short'})}</span><b>${date.getUTCDate()}</b></div>
      <div class="examInfo"><h3>${esc(x.name)}</h3>
      <p>${date.toLocaleDateString('en-GB',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short',year:'numeric'})} · ${when}</p>
      ${deck?`<button class="linkDeck" data-exam-op="open" title="${esc(x.section||deck.name)}">${esc(link)} →</button>`:x.deck?'<p>Deck or section unavailable</p>':''}</div>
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
      case 'open':
        current=examLink(x)
        if(!current)return renderAgenda()
        section=x.section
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
  if(page==='planner'&&!busy&&!modal.open&&day(new Date())!==plannerDay)renderAgenda()
},30000)
