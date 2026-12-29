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
    if(exams[0].links.length){
      const target=exams[0].links[0]
      const links=exams[0].links
      check(links.length===Math.min(decks.length,2),'Restored multiple links')
      const expected=decks.flatMap(d=>d.cards.filter(c=>due(c)&&links.some(l=>l.deck===d.id&&
        (!l.section||c.section===l.section||c.section.startsWith(l.section+'::')))))
      if(expected.length){
        await click('.examStudy')
        check(page==='review'&&session.queue.length===expected.length&&session.queue.every(({c},i)=>c===expected[i]),'Combined due cards')
        check(new Set(session.queue.map(x=>x.c)).size===expected.length,'No duplicates')
        await click('[data-action=exit]')
        check(page==='planner','Return to planner')
      }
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
    const legacy={deck:decks[0].id,section:decks[0].cards[0]?.section||''}
    check(normalizeExam(legacy).links[0].section===legacy.section,'Legacy section')
    check(normalizeExam({deck:'',section:''}).links.length===0,'Legacy empty')
    await click('#chooseMaterial')
    const roots=()=>Array.from(document.querySelectorAll('.scopeRow')).filter(r=>r.style.paddingLeft==='0px')
    for(let i=0;i<Math.min(2,decks.length);i++){
      const branch=roots()[i]
      if(branch.querySelector('.scopeToggle')){
        branch.querySelector('.scopeName').click()
        const child=roots()[i].nextElementSibling
        if(child.querySelector('.scopeToggle')){
          child.querySelector('.scopeToggle').click()
          roots()[i].nextElementSibling.nextElementSibling.querySelector('input').click()
        }else child.querySelector('input').click()
        check(roots()[i].querySelector('input').indeterminate,'Only the child selected')
      }else branch.querySelector('input').click()
    }
    await click('dialog button.primary')
    const n=document.querySelectorAll('.chosenScope').length
    check(n===Math.min(2,decks.length),'Multiple selections')
    await click('#chooseMaterial')
    await click('#clearScopes')
    await click('dialog [data-action=cancel]')
    check(document.querySelectorAll('.chosenScope').length===n,'Cancel preserves selection')
  }
  await submit()
  check(exams.length===1&&exams[0].date==='2096-02-29','Add leap date')
  await click('[data-exam-op=edit]')
  $('#subject').value='Edited & saved'
  const original=JSON.stringify(exams[0].links)
  if(decks.length){
    await click('#chooseMaterial')
    await click('dialog button.primary')
  }
  await submit()
  check(JSON.stringify(exams[0].links)===original,'Edit scope')
  $('#subject').value='Earlier'
  $('#examDate').value='2095-10-12'
  await submit()
  check(exams.length===2,'Second exam')
  return 'PASS date entry, picker, links, edit'
}
testPlanner().then(result=>call('result',{result})).catch(e=>call('result',{result:String(e)}))
