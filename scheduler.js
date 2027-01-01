// Day-based intervals use the local study-day boundary. Short steps use elapsed minutes.
function studyBoundary(now,offset=0){
  const date=new Date(now)
  const hour=prefs.global.rollover
  const previous=date.getHours()<hour?1:0
  date.setDate(date.getDate()+offset-previous)
  date.setHours(hour,0,0,0)
  return +date
}
function studyDay(now=Date.now()){return day(new Date(studyBoundary(now)))}
function parseSteps(value){
  return value.trim().split(/\s+/).filter(Boolean).map(step=>{
    const m=step.match(/^(\d+)([mhd]?)$/)
    if(!m||Number(m[1])<1)throw Error('Use whole steps such as 1m 10m 1h 1d.')
    const minutes=Number(m[1])*({h:60,d:1440}[m[2]]||1)
    if(minutes>525600)throw Error('Individual steps cannot exceed one year.')
    return minutes
  })
}
function delayLabel(minutes){
  if(minutes>=1440&&minutes%1440===0)return minutes/1440+'d'
  if(minutes>=60&&minutes%60===0)return minutes/60+'h'
  return minutes+'m'
}
function classicChoices(c,p){
  const initial=p.ease/100
  const ease=c.ease||initial
  const lapse=c.phase==='relearn'
  const graduate=(days,change=0)=>({days:Math.min(p.maximum,Math.max(1,Math.round(days))),
    ease:Math.max(1.3,Math.round((ease+change)*100)/100),phase:'review',step:0})
  const step=(minutes,index,relearning=false,days=0,penalty=0)=>({
    minutes,step:index,phase:relearning?'relearn':'learn',days,ease:Math.max(1.3,ease-penalty)})
  if(c.phase==='learn'||lapse||(!c.days&&c.phase!=='review')){
    const steps=parseSteps(lapse?p.relearn:p.learn)
    const index=Math.min(c.step||0,Math.max(0,steps.length-1))
    const graduated=lapse?Math.max(1,c.days||p.minimum):p.good
    const easy=lapse?graduated+1:p.easy
    const learning=(delay,n)=>step(delay,n,lapse,lapse?graduated:0)
    if(!steps.length)return [graduate(1),graduate(1),graduate(graduated),graduate(easy)]
    const hard=index?steps[index]:Math.round(steps[1]?(steps[0]+steps[1])/2:steps[0]+Math.min(1440,steps[0]/2))
    return [learning(steps[0],0),learning(hard,index),
      steps[index+1]?learning(steps[index+1],index+1):graduate(graduated),graduate(easy)]
  }
  const old=Math.max(1,c.days)
  const late=Math.max(0,Math.floor((Date.now()-c.due)/86400000))||0
  const factor=p.modifier/100
  const hard=Math.max(p.hard>=100?old+1:1,Math.round(old*p.hard/100*factor))
  const good=Math.max(hard+1,Math.round((old+late/2)*ease*factor))
  const easy=Math.max(good+1,Math.round((old+late)*ease*p.bonus/100*factor))
  const lost=Math.min(p.maximum,Math.max(p.minimum,Math.round(old*p.lapse/100)))
  const first=parseSteps(p.relearn)[0]
  return [first?step(first,0,true,lost,.2):graduate(lost,-.2),
    graduate(hard,-.15),graduate(good),graduate(easy,.15)]
}
function fsrsChoices(c,p,now){
  const model=FSRS.fsrs({
    request_retention:p.retention/100,maximum_interval:p.maximum,
    learning_steps:parseSteps(p.learn).map(delayLabel),
    relearning_steps:parseSteps(p.relearn).map(delayLabel),
    w:p.weights.trim()?p.weights.trim().split(/[\s,]+/).map(Number):FSRS.default_w
  })
  const card=c.memory?{...c.memory,due:new Date(c.due),last_review:new Date(c.memory.last_review)}:FSRS.createEmptyCard(now)
  if(!c.memory&&c.days){
    Object.assign(card,{state:2,reps:1,stability:c.days,difficulty:5,scheduled_days:c.days,
      last_review:new Date(c.lastRated||c.due-c.days*86400000),due:new Date(c.due)})
  }
  const result=model.repeat(card,new Date(now))
  return [1,2,3,4].map(grade=>{
    const next=result[grade].card
    const memory={...next,due:+next.due,last_review:+next.last_review}
    return {memory,phase:['new','learn','review','relearn'][next.state],step:next.learning_steps,
      days:next.scheduled_days,minutes:next.scheduled_days?0:Math.max(1,Math.round((+next.due-now)/60000))}
  })
}
function choices(c,p,now=Date.now()){
  const options=p.fsrs?fsrsChoices(c,p,now):classicChoices(c,p)
  return options.map(opt=>{
    let days=opt.days
    if(!opt.minutes&&days>=7&&p.easyDays.some(n=>n<100)){
      const radius=Math.min(3,Math.floor(days*.1)+1)
      const score=n=>p.easyDays[(new Date(studyBoundary(now,n)).getDay()+6)%7]-Math.abs(n-opt.days)*6
      for(let n=opt.days-radius;n<=Math.min(p.maximum,opt.days+radius);n++)if(score(n)>score(days))days=n
    }
    const minutes=opt.minutes||days*1440
    const date=opt.minutes&&opt.minutes<1440?now+minutes*60000:studyBoundary(now,Math.max(1,Math.round(minutes/1440)))
    return {...opt,days,due:date,label:delayLabel(minutes)}
  })
}
const isLearning=c=>c.phase==='learn'||c.phase==='relearn'
function remainingLimits(d,p){
  const key=studyDay()
  let fresh=0,reviewed=0
  for(const c of d.cards)if(c.limitDate===key){
    if(c.limitKind==='new')fresh++
    if(c.limitKind==='review')reviewed++
  }
  const reviews=Math.max(0,p.reviewLimit-reviewed-(p.ignoreLimit?0:fresh))
  return {fresh:Math.max(0,Math.min(p.newLimit-fresh,p.ignoreLimit?Infinity:reviews)),reviews}
}
function shuffled(list){
  for(let i=list.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    ;[list[i],list[j]]=[list[j],list[i]]
  }
  return list
}
function mixQueues(extra,normal,mode){
  if(mode==='after')return normal.concat(extra)
  if(mode==='before')return extra.concat(normal)
  const rows=[]
  let i=0,j=0
  while(i<extra.length||j<normal.length){
    if(j>=normal.length||(i<extra.length&&(i+1)/(extra.length+1)<(j+1)/(normal.length+1)))rows.push(extra[i++])
    else rows.push(normal[j++])
  }
  return rows
}
function normalQueue(d,cards=d.cards){
  const p=profileFor(d),limits=remainingLimits(d,p)
  const fresh=[],reviews=[],learning=[],interday=[],ahead=[]
  const now=Date.now(),start=studyBoundary(now)
  for(const c of cards){
    if(!due(c)){
      if(isLearning(c)&&!c.suspended&&!(c.buried>now)&&c.due<=now+prefs.global.ahead*60000)ahead.push(c)
      continue
    }
    if(isLearning(c))(c.lastRated<start?interday:learning).push(c)
    else if(c.due)reviews.push(c)
    else fresh.push(c)
  }
  const byTime=(a,b)=>a.due-b.due
  const bySection=(a,b)=>(a.section||'').localeCompare(b.section||'')
  const template=(a,b)=>(a.ord||0)-(b.ord||0)
  const randomNotes=items=>{
    const ranks=new Map()
    const rank=c=>{
      const id=c.note||c
      if(!ranks.has(id))ranks.set(id,Math.random())
      return ranks.get(id)
    }
    items.sort((a,b)=>rank(a)-rank(b)||template(a,b))
  }
  switch(p.gather){
    case 'deck':fresh.sort(bySection);break
    case 'reverse':fresh.reverse();break
    case 'random':shuffled(fresh);break
    case 'notes':randomNotes(fresh);break
    case 'deckRandom':randomNotes(fresh);fresh.sort(bySection);break
  }
  const order={due:byTime,deck:(a,b)=>bySection(a,b)||byTime(a,b),
    dueDeck:(a,b)=>byTime(a,b)||bySection(a,b),
    short:(a,b)=>a.days-b.days,long:(a,b)=>b.days-a.days,
    low:(a,b)=>(a.ease||p.ease/100)-(b.ease||p.ease/100),
    high:(a,b)=>(b.ease||p.ease/100)-(a.ease||p.ease/100),
    overdue:(a,b)=>(now-b.due)/(b.days||1)-(now-a.due)/(a.days||1)}
  if(p.order==='random')shuffled(reviews)
  else if(p.order==='reverse')reviews.reverse()
  else if(order[p.order])reviews.sort(order[p.order])
  const rev=reviews.slice(0,limits.reviews)
  const newcomers=fresh.slice(0,Math.min(limits.fresh,p.ignoreLimit?Infinity:limits.reviews-rev.length))
  if(p.sort==='random'||p.sort==='templateRandom')shuffled(newcomers)
  if(p.sort==='template'||p.sort==='templateRandom')newcomers.sort(template)
  if(p.sort==='notes')randomNotes(newcomers)
  const merged=mixQueues(newcomers,mixQueues(interday.sort(byTime),rev,p.interdayMix),p.mix)
  const result=learning.sort(byTime).concat(merged,ahead.sort(byTime))
  return result.map(c=>({c,d}))
}
function applyRating(c,d,index){
  const p=profileFor(d),now=Date.now(),today=studyDay(now)
  const result=session.preview?.[index]||choices(c,p,now)[index]
  const wasReview=!!c.days&&!isLearning(c)
  if(c.limitDate!==today&&!isLearning(c)){
    c.limitDate=today
    c.limitKind=c.due?'review':'new'
  }
  if(!index&&wasReview){
    c.lapses=(c.lapses||0)+1
    if(p.leech&&c.lapses>=p.leech){
      c.tags=[...new Set([...(c.tags||[]),'leech'])]
      if(p.leechAction==='suspend')c.suspended=true
      notify(c.suspended?'Leech tagged and suspended':'Leech tagged')
    }
  }
  if(!p.fsrs)delete c.memory
  delete c.minutes
  const {label,...state}=result
  if(result.minutes&&result.minutes<1440)state.due=now+result.minutes*60000
  Object.assign(c,state,{lastRated:now,secondsSpent:(c.secondsSpent||0)+Math.min(p.cap,Math.round(((session.stopped||now)-session.started)/1000))})
  if(c.note&&(p.buryNew||p.buryReview||p.buryLearning)){
    for(const sibling of d.cards){
      if(sibling===c||sibling.note!==c.note)continue
      const bury=isLearning(sibling)?p.buryLearning&&sibling.minutes>=1440:sibling.due?p.buryReview:p.buryNew
      if(bury)sibling.buried=studyBoundary(now,1)
    }
    session.queue=session.queue.filter((pair,i)=>i<=session.index||!(pair.c.buried>now))
  }
}
function nextLearning(){
  if(!session.standard)return
  const {queue,index}=session
  // Bring a due step forward even when it was queued for learn ahead.
  const dueIndex=queue.findIndex(({c},i)=>i>=index&&isLearning(c)&&due(c))
  if(dueIndex>=index){
    queue.splice(index,0,queue.splice(dueIndex,1)[0])
    return
  }
  const seen=new Set(queue.slice(index).map(x=>x.c))
  const cutoff=Date.now()+(index===queue.length?prefs.global.ahead*60000:0)
  const candidate=queue.slice(0,index).filter(({c})=>!seen.has(c)&&isLearning(c)&&!c.suspended&&
    !(c.buried>Date.now())&&c.due<=cutoff).sort((a,b)=>a.c.due-b.c.due)[0]
  if(candidate)queue.splice(index,0,candidate)
}
