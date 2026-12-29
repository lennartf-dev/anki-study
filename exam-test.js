async function testPlanner(){
  const check=(ok,message)=>{if(!ok)throw Error(message)}
  const wait=async()=>{
    for(let i=0;i<200;i++){
      if(page&&!busy)return
      await new Promise(resolve=>setTimeout(resolve,30))
    }
    throw Error('Timed out waiting for planner')
  }
  async function click(selector){
    const button=$(selector)
    check(button,'Missing '+selector)
    button.click()
    await wait()
  }
  async function submit(){
    $('#examForm').requestSubmit()
    await wait()
  }
  await wait()
  await click('#planner')
  check(page==='planner','Planner navigation')
  if(exams.length){
    check(exams.length===2&&exams[0].name==='Edited & saved'&&exams[0].date==='2096-02-29','Persistence')
    check($('.examRow h3').textContent==='Earlier','Date ordering')
    if(exams[0].deck){
      const target=exams[0]
      await click('.linkDeck')
      check(page==='browse'&&current.id===target.deck&&section===target.section&&selected().length,'Section link')
      await click('#planner')
    }
    await click('[data-exam-op=delete]')
    await click('dialog [data-action=cancel]')
    check(exams.length===2,'Cancel deletion')
    while(exams.length){
      await click('[data-exam-op=delete]')
      await click('dialog .primary')
    }
    check((await call('loadExams')).length===0,'Delete')
    return 'PASS relaunch, scope, deletion'
  }
  check(parseExamDate('29.02.2027')===''&&parseExamDate('31.04.2028')==='','Impossible dates')
  check(daysUntil('2028-03-27','2028-03-26')===1,'Calendar days')
  await click('#pickDate')
  await click('[data-step="1"]')
  const iso=$('[data-date]').dataset.date
  await click('[data-date]')
  check(parseExamDate($('#examDate').value)===iso,'Calendar selection')
  $('#subject').value='New exam'
  $('#examDate').value='29.02.2096'
  if(decks.length){
    $('#examDeck').selectedIndex=1
    $('#examDeck').onchange()
    for(let i=0;i<2;i++){
      const level=$('#examSections').querySelectorAll('select')[i]
      if(!level)break
      level.selectedIndex=1
      level.onchange()
    }
  }
  await submit()
  check(exams.length===1&&exams[0].date==='2096-02-29','Add leap date')
  await click('[data-exam-op=edit]')
  $('#subject').value='Edited & saved'
  const original=exams[0].section
  await submit()
  check(exams[0].section===original,'Edit scope')
  $('#subject').value='Earlier'
  $('#examDate').value='2095-10-12'
  await submit()
  check(exams.length===2,'Second exam')
  return 'PASS date entry, picker, links, edit'
}
testPlanner().then(result=>call('result',{result})).catch(e=>call('result',{result:String(e)}))
