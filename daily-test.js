async function testDaily(){
  const check=(ok,message)=>{if(!ok)throw Error(message+' on '+page)}
  const wait=async()=>{
    for(let i=0;i<600;i++){
      if(page&&!busy)return
      await new Promise(resolve=>setTimeout(resolve,30))
    }
    throw Error('Timed out waiting for daily plan')
  }
  async function click(selector){
    const button=$(selector)
    check(button&&!button.disabled,'Unavailable '+selector)
    button.click()
    await wait()
  }
  const plan=cmd=>click('[data-plan="'+cmd+'"]')
  const submit=()=>click('dialog button.primary')
  const rate=async()=>{await click('[data-action=flip]');await click('[data-action="rate:2"]')}
  const today=day(new Date())
  const later=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10)
  await wait()
  await click('#daily')
  check(page==='daily','Navigation')
  if(plans.length){
    check(dayMode==='manual'&&planRows.length===1,'Manual plan after restart')
    check(planRows[0].done===1&&planRows[0].queue.length===4,'Progress after restart')
    await plan('start')
    check(session.queue.length===4,'Resume')
    for(let i=0;i<4;i++)await rate()
    check(page==='done','Complete')
    await click('[data-action=exit]')
    check(page==='daily'&&planRows[0].done===5&&$('[data-plan=start]').disabled,'Finished')
    await plan('edit')
    $('#amounts input').value='4'
    await submit()
    check(planRows[0].total===7&&planRows[0].queue.length===2,'Increase a goal')
    await plan('remove')
    await submit()
    check(!planRows.length,'Remove')
    return 'PASS relaunch, resume, completion, editing and removal'
  }
  if(decks.length){
    check(dayMode==='manual','No exams defaults to manual')
    await plan('add')
    const root=$('.scopeToggle')
    root.click()
    $('.scopeRow .scopeToggle[aria-expanded=false]').click()
    const boxes=Array.from(modal.querySelectorAll('#scopeTree input'))
    const child=boxes.find(box=>box.getAttribute('aria-label').split(' › ').length>=3)
    check(child,'Real library subsection')
    child.click()
    await submit()
    check($('#amounts input').max>0,'Available cards')
    await click('dialog [data-action=cancel]')
  }
  const d={id:crypto.randomUUID(),name:'Semester',history:{},media:{},cards:[]}
  for(const section of ['Finance::Lecture A','Finance::Lecture B','Marketing::Lecture C'])
    for(let i=0;i<10;i++)d.cards.push({section,fields:[section+' '+i,'Answer'],text:true})
  const second={...d,id:crypto.randomUUID(),name:'Other',cards:[{section:'Extra',fields:['More','Answer']}]}
  decks=[d,second]
  d.cards[0].due=Date.now()-100
  d.cards[1].suspended=true
  d.cards[2].buried=Date.now()+3600000
  d.cards[3].due=Date.now()+86400000
  await save()
  const scope=section=>({deck:d.id,section})
  const mock=[
    {id:'A',date:later(4),name:'Finance',links:[scope('Finance'),{deck:second.id,section:'Extra'}]},
    {id:'B',date:later(6),name:'Marketing',links:[scope('Marketing'),scope('Finance::Lecture A')]}
  ]
  await call('saveExams',{exams:mock})
  await click('#daily')
  check(dayMode==='auto'&&planRows.length===2,'Auto mode')
  check(planRows[0].total===6&&planRows[0].queue[0].c.due,'Due then 5 new')
  check(planRows[1].total===2&&planRows[1].shared===10,'Overlap')
  await plan('start')
  await rate()
  await rate()
  historyKey(false)
  await wait()
  check(session.index===1&&session.fromDaily,'Undo')
  await click('[data-action=exit]')
  check(planRows[0].total===6&&planRows[0].done===1,'Auto progress')
  await plan('manual')
  await plan('next')
  check(planDate===later(1),'Tomorrow')
  await plan('assign')
  check(!$('#scopeTree').textContent.includes('Marketing'),'Restrict exam scopes')
  await click('.scopeToggle')
  await click('#scope-1')
  await submit()
  await submit()
  check(planRows.length===1&&$('[data-plan=start]').disabled,'Future plan')
  await plan('today')
  check(planRows.length===0,'Independent dates')
  await plan('assign')
  await click('.scopeToggle')
  await click('#scope-1')
  await click('#scope-2')
  await submit()
  const fields=modal.querySelectorAll('#amounts input')
  fields[0].value='2'
  fields[1].value='3'
  await submit()
  check(planRows[0].done===1&&planRows[0].total===5,'Two lecture targets')
  check(planRows[0].queue.filter(x=>x.c.section==='Finance::Lecture B').length===3,'Exact lecture quota')
  check(planRows[0].queue.every(x=>due(x.c)),'No unavailable cards')
  await plan('lectures')
  check(modal.querySelectorAll('input[type=checkbox]:checked').length===2,'Saved lectures reopened')
  await submit()
  check($('#amounts input').value==='2','Lecture count retained')
  await submit()
  await plan('auto')
  await plan('manual')
  check(planRows[0].total===5,'Preserve manual selections')
  return 'PASS dates, automatic pacing, overlap, undo, targeting, manual amounts'
}
testDaily().then(result=>call('result',{result})).catch(e=>call('result',{result:String(e)}))
