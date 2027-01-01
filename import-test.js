// Runs only in the isolated smoke-test bundle.
async function integration(){
  const wait=async predicate=>{
    for(let i=0;i<1200;i++){
      if(predicate())return
      await new Promise(resolve=>setTimeout(resolve,50))
    }
    throw Error('Timed out waiting for '+predicate)
  }
  const check=(condition,message)=>{if(!condition)throw Error(message)}
  await wait(()=>page==='home')
  check(decks.length===0,'Test library must start empty')
  $('#activity').click()
  await wait(()=>!busy&&page==='activity')
  $('#library').click()
  await wait(()=>!busy&&page==='home')
  $('[data-action="import"]').click()
  await wait(()=>!busy)
  check(page==='browse'&&current?.cards.length,'Import did not reach browser: '+$('[role=status]').textContent)
  const n=current.cards.length
  const files=Object.keys(current.media).length
  const sections=new Set(current.cards.map(c=>c.section)).size
  const notes=new Set(current.cards.map(c=>c.note)).size
  check(visibleCards.length===Math.min(n,60),'Browser page size')
  if(n>60){
    $('#next').click()
    check(visibleCards[0]===current.cards[60],'Pagination')
  }
  const sample=new Map()
  const sources=new Set()
  let missing=0,images=0
  for(const c of current.cards){
    const html=sides(c).map(s=>render(s,current)).join('')
    missing+=(html.match(/Missing media/g)||[]).length
    images+=(html.match(/<img /g)||[]).length
    for(const match of html.matchAll(/<img [^>]*src="([^"]+)"/g))sources.add(match[1])
    if(html.includes('<img '))sample.set(c.layout,c)
    if(c.layout?.startsWith('Occlusion,Image,')&&c.fields[0].includes('image-occlusion:rect:'))
      check(html.includes('mask target'),'Missing active mask')
  }
  const urls=Array.from(sources)
  let failed=0
  for(let i=0;i<urls.length;i+=8){
    await Promise.all(urls.slice(i,i+8).map(async url=>{
      const img=new Image()
      img.src=url
      try{await img.decode()}catch{failed++}
      img.removeAttribute('src')
    }))
  }
  check(!failed&&!missing,'Failed images '+failed+', missing references '+missing)
  for(const c of sample.values()){
    study([{c,d:current}])
    review(true)
    const imgs=Array.from(main.querySelectorAll('img'))
    imgs.forEach(img=>img.loading='eager')
    await wait(()=>imgs.every(img=>img.complete))
    check(imgs.every(img=>img.naturalWidth>0),'Failed to display image in '+c.layout)
  }
  study()
  const card=session.queue[0].c
  act('flip')
  await wait(()=>!busy)
  act('rate:2')
  await wait(()=>!busy)
  check(card.minutes===10,'Rating not saved')
  await load()
  check(decks.length===1&&decks[0].cards.length===n&&decks[0].cards.some(c=>c.minutes===10),'Reload failed')
  check(Object.keys(decks[0].media).length===files,'Missing media after reload')
  check(page==='home'&&!busy,'Reload failed to display library')
  $('#activity').click()
  await wait(()=>!busy&&page==='activity')
  $('#library').click()
  await wait(()=>!busy&&page==='home')
  $('[data-action="deck:0"]').click()
  await wait(()=>!busy&&page==='browse')
  return 'PASS '+JSON.stringify({n,notes,sections,files,images,missing,decoded:urls.length,layoutsTested:sample.size})
}
integration().then(result=>call('result',{result})).catch(e=>call('result',{result:String(e)}))
