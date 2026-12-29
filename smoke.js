async function check() {
  const wait = async fn=>{
    for(let i=0;i<100;i++){
      if(fn())return
      await new Promise(resolve=>setTimeout(resolve,30))
    }
    throw Error('Timed out '+fn+' '+document.body.innerText.slice(-120)+' '+document.querySelector('[role=status]').textContent+' '+modal.open+' '+busy)
  }
  await wait(()=>page==='home')
  act('new')
  await wait(()=>!busy)
  modal.querySelector('input').value='Test'
  modal.querySelector('form').requestSubmit()
  await wait(()=>page==='browse'&&!busy)
  act('add')
  await wait(()=>!busy)
  modal.querySelectorAll('textarea').forEach((el,i)=>el.value=['Question','Answer'][i])
  modal.querySelector('form').requestSubmit()
  await wait(()=>!busy&&document.querySelector('summary'))
  act('study')
  await wait(()=>page==='review'&&!busy)
  document.dispatchEvent(new KeyboardEvent('keydown',{code:'Space'}))
  await wait(()=>$('.ratings')&&!busy)
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'3'}))
  await wait(()=>page==='done'&&!busy)
  await load()
  if(decks[0].cards[0].days!==3||decks[0].history[day(new Date())]!==1)throw Error('Persistence')
  if(sides({fields:['{{c1::A::hint}}','B'],ord:0})[0]!=='<mark>[hint]</mark>')throw Error('Cloze')
  if(render('<script>bad</script><img src="x.png" onerror="bad">',{id:'test',media:{'x.png':'0'}}).includes('bad'))throw Error('Markup')
}
check().then(()=>call('result',{result:'PASS'})).catch(e=>call('result',{result:String(e)}))
