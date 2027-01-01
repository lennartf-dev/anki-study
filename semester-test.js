// Run against a temporary copy of a library containing a semester deck.
async function testSemester(){
  const check=(ok,message)=>{if(!ok)throw Error(message)}
  const wait=async()=>{
    for(let i=0;i<600;i++){
      if(page&&!busy)return
      await new Promise(resolve=>setTimeout(resolve,50))
    }
    throw Error('Timed out waiting for library')
  }
  await wait()
  const original=decks.find(d=>semesterGroups(d).length)
  check(original,'No semester deck')
  const count=original.cards.length
  const expected=original.cards.map(c=>JSON.stringify(c)).sort()
  const rows=()=>Array.from(document.querySelectorAll('.branch'))
  const click=async selector=>{
    const button=$(selector)
    check(button&&!button.disabled,'Unavailable '+selector)
    button.click()
    await wait()
  }
  await click('[data-action="deck:'+decks.indexOf(original)+'"]')
  await click('[data-action="split"]')
  await click('dialog button.primary')
  check(page==='home','Split failed')
  await load()
  const parts=decks.filter(d=>d.mediaId===original.id)
  check(parts.length===semesterGroups(original).length,'Wrong number of semesters')
  const after=parts.flatMap(d=>d.cards).map(c=>JSON.stringify(c)).sort()
  check(count===after.length&&expected.every((s,i)=>s===after[i]),'Card or schedule changed')
  for(const d of parts){
    check(JSON.stringify(Object.entries(d.media).sort())===JSON.stringify(Object.entries(original.media).sort()),'Media lost')
    check(d.cards.every(c=>Number(c.section.split('::')[1].match(/Semester (\d+)/)[1])===d.semester),'Wrong semester')
    await click('[data-action="deck:'+decks.indexOf(d)+'"]')
    await click('#branches .toggle')
    const branches=rows()
    const first=branches.find(r=>r.querySelector('.toggle[aria-expanded=true]'))
    const second=branches.find(r=>r.querySelector('.toggle[aria-expanded=false]')&&r.style.paddingLeft===first.style.paddingLeft)
    if(second){
      const label=second.querySelector('.toggle').ariaLabel.replace('Expand ','')
      second.querySelector('.toggle').click()
      $('#branches .toggle[aria-expanded=true]').click()
      check(rows().some(r=>r.querySelector('.toggle')?.ariaLabel==='Collapse '+label),'Sibling collapsed')
    }
    await click('#collapse')
    check(!$('#branches .toggle[aria-expanded=true]'),'Collapse all')
    await click('#branches .toggle')
    await click('#branches .branch:has(.toggle[aria-expanded=true]) .pick')
    const parent=section
    check(selected().length===d.cards.filter(c=>c.section===parent||c.section.startsWith(parent+'::')).length,'Parent count')
    await click('#branches .branch[style*="13px"] .pick')
    check(section.startsWith(parent+'::'),'Child selection')
    const expectedQueue=normalQueue(d,selected()).map(x=>x.c)
    if(expectedQueue.length){
      await click('[data-action=study]')
      check(session.queue.length===expectedQueue.length&&session.queue.every(({c,d:deck},i)=>deck===d&&c===expectedQueue[i]),'Study scope')
      await click('[data-action=exit]')
      check($('#branches .toggle[aria-expanded=true]'),'Expansion lost')
    }
    await click('#library')
  }
  await click('[data-action="deck:'+decks.indexOf(parts[0])+'"]')
  await click('[data-action=delete]')
  await click('dialog button.danger')
  await load()
  check(!decks.some(d=>d.id===parts[0].id),'Delete failed')
  for(const d of decks.filter(d=>d.mediaId===original.id)){
    const c=d.cards.find(c=>c.fields.some(f=>f.includes('<img ')))
    if(c){
      study([{d,c}])
      review(true)
      const image=main.querySelector('img')
      check(image&&image.src.includes(original.id),'Wrong media path')
      image.loading='eager'
      await image.decode()
    }
  }
  return 'PASS '+parts.map(d=>d.cards.length).join(', ')+' cards'
}
testSemester().then(result=>call('result',{result})).catch(e=>call('result',{result:String(e)}))
