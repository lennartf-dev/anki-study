// The plan is separate from the exam list. Only actual ratings change cards.
let plans=[], planDate='', planToday='', dayMode='', planRows=[]
const calendarLabel=iso=>new Date(iso+'T00:00:00Z').toLocaleDateString('en-GB',{
  timeZone:'UTC',weekday:'long',day:'numeric',month:'long'
})
const upcomingSubjects=date=>exams.filter(x=>x.date>=date)
  .sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name))
function eligible(c,date){
  const cutoff=date===planToday?Date.now():new Date(date+'T00:00:00').getTime()
  return !c.suspended&&!(c.buried>cutoff)
}
function automaticRows(today){
  const claimed=new Set()
  return upcomingSubjects(today).map(exam=>{
    const reviews=[],fresh=[]
    let learned=0,reviewed=0,shared=0
    for(const pair of examCards(exam.links)){
      const {c}=pair
      if(claimed.has(c)){shared++;continue}
      claimed.add(c)
      if(c.studiedOn===today){
        if(c.firstStudyToday)learned++
        else reviewed++
      }else if(due(c)){
        if(c.due)reviews.push(pair)
        else fresh.push(pair)
      }
    }
    // Count today's completed new cards in the starting balance so the goal
    // stays steady after a partial session. Finish by the day before the exam.
    const days=Math.max(1,daysUntil(exam.date,today))
    const quota=Math.ceil((fresh.length+learned)/days)
    const queue=reviews.sort((a,b)=>a.c.due-b.c.due).concat(fresh.slice(0,Math.max(0,quota-learned)))
    const done=learned+reviewed
    return {name:exam.name,exam,done,queue,total:done+queue.length,shared,
      newCount:Math.max(learned,quota),reviewCount:reviews.length+reviewed}
  })
}
function manualRows(items,date){
  return items.map(item=>{
    const queue=[]
    let done=0,total=0
    const goals=item.goals.map(goal=>{
      const pool=examCards([goal])
      const completed=Math.min(goal.count,pool.filter(({c})=>c.studiedOn===date).length)
      const pending=pool.filter(({c})=>c.studiedOn!==date&&eligible(c,date))
      // Overdue reviews, then unseen cards, then future reviews by due date.
      const rank=c=>!c.due?1:c.due<=Date.now()?0:2
      pending.sort((a,b)=>rank(a.c)-rank(b.c)||(a.c.due||0)-(b.c.due||0))
      const selected=pending.slice(0,goal.count-completed)
      queue.push(...selected)
      done+=completed
      total+=goal.count
      return {...goal,completed,missing:goal.count-completed-selected.length}
    })
    return {item,goals,queue,total,done,name:item.name,exam:exams.find(e=>e.id===item.examId)}
  })
}
function dailyRecord(date=planDate){
  return plans.find(p=>p.date===date)||{date,mode:upcomingSubjects(date).some(e=>e.links.length)?'auto':'manual',items:[]}
}
async function openDaily(){
  try{
    const [subjects,saved]=await Promise.all([readExams(),call('loadPlans')])
    if(!saved.every(p=>p&&parseExamDate(p.date)===p.date&&['auto','manual'].includes(p.mode)&&
      Array.isArray(p.items)&&p.items.every(i=>i&&typeof i.name==='string'&&Array.isArray(i.goals)&&
      i.goals.every(g=>typeof g.deck==='string'&&typeof g.section==='string'&&Number.isInteger(g.count)&&g.count>0))))
      throw Error('Invalid study plan data.')
    exams=subjects
    plans=saved
  }catch(error){notify('Cannot load study plan. '+error.message);return}
  if(current)lastDeck=current.id
  current=null
  section=''
  session=null
  filterDeck=null
  planToday=planDate=day(new Date())
  dayMode=dailyRecord().mode
  showDaily()
}
async function persistPlan(mode,items=dailyRecord().items){
  const record={date:planDate,mode,items}
  const next=plans.filter(p=>p.date!==planDate).concat(record)
  try{await call('savePlans',{plans:next})}
  catch(error){notify('Plan was not saved. '+error.message);return}
  plans=next
  dayMode=mode
  showDaily()
}
function chooseLectures(exam,item,initial=item?.goals||[],draft){
  const within=exam?.links.length?exam.links:undefined
  if(within&&!within.some(examLink))return notify('Update the unavailable sections in Exam Planner first.')
  chooseMaterial(initial,links=>{
    const conflict=dailyRecord().items.find(other=>other.id!==item?.id&&other.goals.some(g=>
      links.some(link=>includesScope(g,link)||includesScope(link,g))))
    if(conflict){
      dialog('Already planned','<p>Some of this material is already in '+esc(conflict.name)+'. Choose different lectures or edit that subject.</p>',
        'Choose again',()=>chooseLectures(exam,item,links,draft))
      return
    }
    setAmounts(exam,item,links,draft)
  },{title:exam?'Choose lectures for '+exam.name:'Choose lectures',within,required:true,submit:'Set card counts'})
}
function setAmounts(exam,item,links,draft=item){
  const suggested=draft?.name||exam?.name||links[0].section.split('::').pop()||examLink(links[0])?.name||''
  const lines=links.map((link,index)=>{
    const cards=examCards([link]).filter(({c})=>eligible(c,planDate)||c.studiedOn===planDate)
    const limit=cards.length
    const old=draft?.goals.find(g=>g.deck===link.deck&&g.section===link.section)
    const value=Math.min(limit,old?.count||20)
    const label=esc(scopeName(link))
    return `<label class="goalInput"><span>${label}<small>${limit} available</small></span>
      <input type="number" aria-label="Cards for ${label}" name="amount${index}" min="0" max="${limit}" required value="${value}"></label>`
  }).join('')
  dialog('Set daily targets',`<p>${calendarLabel(planDate)}</p>
    <label>Subject<input id="planName" required maxlength="120" value="${esc(suggested)}"></label>
    <p>Set cards per lecture. Enter 0 to skip one. Reviews due come first, then new cards, then early reviews.</p>
    <div id="amounts">${lines}</div>
    <div class="scopeFooter"><button class="plain" id="reselect" type="button">Change lectures</button><b id="goalTotal"></b></div>`,
    'Save plan',([name,...numbers])=>run(async()=>{
      const goals=links.map(({deck,section},i)=>({deck,section,count:Number(numbers[i])})).filter(g=>g.count>0)
      const next={id:item?.id||crypto.randomUUID(),examId:exam?.id||item?.examId||'',name:name.trim(),goals}
      const items=dailyRecord().items
      await persistPlan('manual',item?items.map(i=>i.id===item.id?next:i):[...items,next])
    }))
  function update(){
    const total=Array.from(modal.querySelectorAll('#amounts input')).reduce((n,el)=>n+Number(el.value),0)
    $('#goalTotal').textContent=total+' cards'
    modal.querySelector('.primary').disabled=!$('#planName').value.trim()||!(total>0)
  }
  modal.querySelector('form').oninput=update
  $('#reselect').onclick=()=>{
    const fields=modal.querySelectorAll('#amounts input')
    const goals=links.map((link,i)=>({...link,count:Number(fields[i].value)}))
    const edited={name:$('#planName').value.trim(),goals}
    modal.close()
    chooseLectures(exam,item,links,edited)
  }
  update()
}
function dayCard(row,index){
  const {name,exam,queue,done,total,goals}=row
  const remaining=queue.length
  const when=exam?'Exam · '+displayDate(exam.date):'Manual subject'
  const details=goals?goals.map(goal=>`<div class="goalLine"><span>${esc(scopeName(goal))}${goal.missing?' · '+goal.missing+' unavailable':''}</span><b>${goal.completed} / ${goal.count}</b></div>`).join(''):
    `<p>${row.newCount} new · ${row.reviewCount} reviews${row.shared?' · '+row.shared+' shared cards assigned to earlier exams':''}</p>`
  const disabled=!remaining||planDate!==planToday
  const button=planDate!==planToday?'Planned':remaining?done?'Resume':'Start studying':done&&done===total?'Completed':'Nothing due'
  const edit=goals?`<button data-plan="lectures">Choose lectures</button><button data-plan="edit">Edit</button><button class="plain danger" data-plan="remove">Remove</button>`:''
  return `<article class="panel subjectPlan" data-index="${index}">
    <div class="planLine"><div class="wrap"><small>${when}</small><h3>${esc(name)}</h3></div><b>${done} / ${total}</b></div>
    <progress value="${done}" max="${total||1}"></progress>
    ${details}
    ${!goals&&!exam.links.some(examLink)?'<button data-action="planner">Link material in Exam Planner</button>':''}
    <div class="actions">${edit}<button class="primary" data-plan="start" ${disabled?'disabled':''}>${button}</button></div></article>`
}
function showDaily(){
  const auto=dayMode==='auto', items=dailyRecord().items
  const subjects=upcomingSubjects(planDate)
  const unplanned=subjects.filter(e=>!items.some(i=>i.examId===e.id))
  planRows=auto?automaticRows(planToday):manualRows(items,planDate)
  const done=planRows.reduce((n,r)=>n+r.done,0)
  const total=planRows.reduce((n,r)=>n+r.total,0)
  const explain=auto?'Due reviews come first. New cards are spread across the days left before each exam. Shared cards go to the earliest exam.':
    'Pick lectures and set a card count for each. Your choices apply only to this date.'
  const dateNav=auto?'':`<div class="dateNav"><button data-plan="prev" aria-label="Previous day" ${planDate===planToday?'disabled':''}>‹</button>
    <button data-plan="today">Today</button><button data-plan="next" aria-label="Next day">›</button></div>`
  const add=decks.length?'<button data-plan="add">＋ Add subject</button>':'<button data-action="home">Open decks</button>'
  const empty=auto?`<h3>No upcoming exams</h3><p>Link your study material to an exam to get daily targets.</p><button data-action="planner">Open Exam Planner</button>`:
    `<h3>Choose what to study</h3><p>${decks.length?'Select lectures from any deck, even without an exam.':'Create or import a deck to get started.'}</p>${add}`
  const y=page==='daily'?window.scrollY:0
  view('daily',`<div class="dailyPage">
    <div class="planLine"><h1>Study plan</h1><div class="modeSwitch"><button data-plan="auto" aria-pressed="${auto}">Automatic</button><button data-plan="manual" aria-pressed="${!auto}">Manual</button></div></div>
    <section class="daySummary"><div class="planLine"><small>${calendarLabel(planDate)}</small>${dateNav}</div>
      <h2>${done} of ${total} cards studied</h2><progress max="${total||1}" value="${done}"></progress><p>${explain}</p></section>
    <div class="planLine dayHeading"><h2>${planDate===planToday?'Today’s subjects':'Planned subjects'}</h2>
      ${auto&&subjects.length?'<button data-action="planner">Manage exams</button>':!auto&&items.length?add:''}</div>
    <div id="dayRows">${planRows.map(dayCard).join('')||'<section class="panel dayEmpty">'+empty+'</section>'}</div>
    ${!auto&&unplanned.length?`<h3 class="dayHeading">Add from your exams</h3>${unplanned.map(e=>`<div class="panel planLine examChoice"><b class="wrap">${esc(e.name)}</b><button data-plan="assign" data-exam="${exams.indexOf(e)}">Choose lectures</button></div>`).join('')}`:''}
    </div>`)
  window.scrollTo(0,y)
  $('.dailyPage').onclick=e=>{
    const button=e.target.closest('[data-plan]')
    if(!button||busy)return
    if(day(new Date())!==planToday)return act('daily')
    const row=planRows[button.closest('article')?.dataset.index]
    const op=button.dataset.plan
    switch(op){
      case 'prev':case 'today':case 'next':{
        const date=new Date(planDate+'T00:00:00Z')
        date.setUTCDate(date.getUTCDate()+(op==='prev'?-1:1))
        planDate=op==='today'?planToday:date.toISOString().slice(0,10)
        return showDaily()
      }
      case 'auto':case 'manual':
        if(op===dayMode)return
        planDate=planToday
        return run(()=>persistPlan(op))
      case 'add':return chooseLectures()
      case 'assign':return chooseLectures(exams[button.dataset.exam])
      case 'lectures':return chooseLectures(row.exam,row.item)
      case 'edit':return setAmounts(row.exam,row.item,row.goals)
      case 'remove':return dialog('Remove from this day?','<p>'+esc(row.name)+' will stay in your library. Your reviews and exams will not change.</p>',
        'Remove',()=>run(()=>persistPlan('manual',items.filter(i=>i!==row.item))))
      case 'start':{
        if(planDate!==planToday||!row.queue.length)return
        study(row.queue)
        session.fromDaily=true
        return
      }
    }
  }
}
$('#daily').onclick=()=>act('daily')
setInterval(()=>{
  if(page!=='daily'||modal.open||busy)return
  if(day(new Date())!==planToday)return act('daily')
  if(dayMode==='auto'){
    const fresh=automaticRows(planToday)
    if(fresh.some((row,i)=>row.total!==planRows[i]?.total))showDaily()
  }
},30000)
