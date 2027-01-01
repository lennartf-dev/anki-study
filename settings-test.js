async function testSettings(){
  const check=(ok,message)=>{if(!ok)throw Error(message)}
  const wait=async()=>{
    for(let i=0;i<500;i++){
      if(page&&!busy)return
      await new Promise(resolve=>setTimeout(resolve,30))
    }
    throw Error('Timed out')
  }
  async function press(key){
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
    await wait()
  }
  await wait()
  check(page==='home','home')
  if(decks.length===1&&decks[0].name==='Settings fixture'){
    check(profileFor(decks[0]).newLimit===7&&prefs.base.newLimit!==7,'restore override')
    check(decks[0].cards[0].days===1&&decks[0].cards[0].phase==='review','restore graduation')
    return 'restart'
  }
  $('#settings').click()
  check(modal.open&&$('#intervalPreview').textContent.includes('10m → 1d'),'preview')
  for(const button of Array.from($('#prefNav').children)){
    $('[data-tab="'+button.dataset.tab+'"]').click()
    check(!$('#prefError').textContent,'tab '+button.textContent)
  }
  modal.close()
  for(const d of decks)check(normalQueue(d).length<=prefs.base.newLimit,'new card cap')
  const c={fields:['q','a'],text:true}
  current={id:crypto.randomUUID(),cards:[c],name:'Settings fixture',history:{},media:{}}
  decks=[current]
  browse()
  await press('o')
  check($('#prefScope').value===current.id,'scope')
  const field=$('[data-pref=newLimit]')
  field.value=7
  field.dispatchEvent(new Event('input',{bubbles:true}))
  $('#settingsForm').requestSubmit()
  await wait()
  check(profileFor(current).newLimit===7&&!modal.open,'override')
  study()
  await press(' ')
  check(session.preview[2].label==='10m','first button')
  const start=Date.now()
  await press('3')
  check(c.phase==='learn'&&Math.abs(c.due-start-600000)<5000,'learn')
  check(page==='review'&&session.index===1,'learn ahead')
  await press(' ')
  check(session.preview[2].label==='1d','graduate button')
  await press('3')
  check(c.days===1&&!c.minutes&&c.due===studyBoundary(Date.now(),1),'graduate')
  const lapse=choices(c,prefs.base)[0]
  check(lapse.minutes===10&&lapse.phase==='relearn'&&choices(lapse,prefs.base)[2].days===1,'relearn')
  const p={...prefs.base,fsrs:true}
  const fs=choices({},p)[2]
  check(fs.memory&&choices(fs,p,fs.due)[2].days>0,'FSRS')
  check(normalQueue({cards:Array.from({length:400},()=>({}))}).length===prefs.base.newLimit,'limit')
  return 'settings and intervals'
}
testSettings().then(result=>call('result',{result:'PASS '+result})).catch(e=>call('result',{result:String(e)+' '+e.stack}))
