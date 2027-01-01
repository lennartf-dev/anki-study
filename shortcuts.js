// Undo snapshots include the queue so that the last answer can be undone after completion.
let filterDeck=null, lastDeck, visibleCards=[], autoTimer, voiceTimer
const undoStack=[], redoStack=[]
function clearHistory(){ undoStack.length=redoStack.length=0 }
function snapshot(){
  const reviewing=page==='review'||page==='done'
  const positions=new Map()
  if(reviewing)decks.forEach((d,i)=>d.cards.forEach((c,j)=>positions.set(c,[i,j])))
  return JSON.stringify({decks,page,section,filterDeck,deck:decks.indexOf(current),
    queue:reviewing?session.queue.map(({c})=>positions.get(c)):null,
    standard:session?.standard,index:session?.index,show:session?.show,fromDaily:session?.fromDaily,fromPlanner:session?.fromPlanner})
}
function checkpoint(){
  redoStack.length=0
  undoStack.push(snapshot())
  while(undoStack.length>1 && (undoStack.length>40 || undoStack.reduce((n,s)=>n+s.length,0)>16000000))undoStack.shift()
}
function historyKey(redo){
  if((modal.open||!modal.contains(document.activeElement))&&editable(document.activeElement))return document.execCommand(redo?'redo':'undo')
  if(modal.open||busy||page==='planner'||page==='daily')return
  const from=redo?redoStack:undoStack
  if(!from.length)return notify(redo?'Nothing to redo':'Nothing to undo')
  run(async()=>{
    const destination=redo?undoStack:redoStack
    destination.push(snapshot())
    const state=JSON.parse(from.pop())
    decks=state.decks
    current=decks[state.deck]
    section=state.section
    filterDeck=state.filterDeck
    session=null
    await save()
    if(state.queue){
      session={standard:state.standard,since:Date.now(),index:state.index,fromDaily:state.fromDaily,fromPlanner:state.fromPlanner,queue:state.queue.map(([i,j])=>({d:decks[i],c:decks[i].cards[j]}))}
      review(state.show)
    }else if(state.page==='activity')activity()
    else if(current)browse()
    else home()
  })
}
const flags=['','Red','Orange','Green','Blue','Pink','Turquoise','Purple']
function badges(c){
  return (c.marked?'★ ':'')+(c.flag?'<span class="flag f'+c.flag+'">⚑ '+flags[c.flag]+'</span> ':'')+
    (c.suspended?'Suspended · ':c.buried>Date.now()?'Buried · ':'')
}
function statusText(c){
  if(c.suspended)return 'Suspended'
  if(c.buried>Date.now())return 'Buried until '+new Date(c.buried).toLocaleDateString()
  return due(c)?'Due now':'Due '+new Date(c.due).toLocaleString()
}
function matchesCard(c,q){
  if(q==='is:suspended')return c.suspended
  if(q==='is:buried')return c.buried>Date.now()
  if(q==='tag:marked')return c.marked
  if(q.startsWith('tag:'))return c.tags?.some(t=>t.toLowerCase()===q.slice(4))
  if(q==='is:due')return due(c)
  if(/^flag:[0-7]$/.test(q))return (c.flag||0)===+q.slice(-1)
  const fold=s=>prefs.global.accentSearch?s.normalize('NFD').replace(/\p{M}/gu,''):s
  return fold(c.fields.join(' ').toLowerCase()).includes(fold(q))
}
function focused(){
  if(page==='review')return session.queue[session.index]
  if(page==='browse'){
    const el=document.activeElement.closest('details')||$('#cards details[open]')
    if(el)return {c:visibleCards[el.dataset.index],d:current}
  }
}
function activeDeck(){
  return focused()?.d||current||decks.find(d=>d.id===lastDeck)||decks[0]
}
function siblings({c,d}){
  return c.note?d.cards.filter(x=>x.note===c.note):[c]
}
function refresh(){
  if(page==='review'||page==='done')review(session.show)
  else if(page==='browse')browse()
  else if(page==='activity')activity()
  else home()
}
function scheduleAuto(){
  clearTimeout(autoTimer)
  if(page!=='review'||!session.auto||modal.open)return
  const p=profileFor(focused().d)
  const seconds=session.show?p.answerSecs:p.questionSecs
  if(!seconds)return
  autoTimer=setTimeout(()=>{
    if(page!=='review'||!session.auto||modal.open)return
    if(busy||document.hidden||!document.hasFocus())return scheduleAuto()
    if(p.waitAudio&&Array.from(main.querySelectorAll('audio')).some(a=>!a.paused))return scheduleAuto()
    const action=session.show?p.answerAction:p.questionAction
    if(action==='remind')return notify('Time is up')
    if(action==='bury')return command('bury')
    act(action==='flip'?'flip':'rate:'+['again','hard','good'].indexOf(action))
  },seconds*1000)
}
modal.addEventListener('close',scheduleAuto)
function dialog(title,content,submit,accept){
  clearTimeout(autoTimer)
  modal.innerHTML='<form><h2>'+esc(title)+'</h2>'+content+
    '<div class="actions"><button type="button" data-action="cancel">'+(submit?'Cancel':'Close')+'</button>'+
    (submit?'<button class="primary">'+esc(submit)+'</button>':'')+'</div></form>'
  const form=modal.querySelector('form')
  form.onsubmit=e=>{
    e.preventDefault()
    if(busy||!submit)return
    const values=Array.from(form.querySelectorAll('input,textarea,select'),el=>el.value)
    modal.close()
    accept(values)
  }
  modal.showModal()
}
function switchDeck(){
  if(!decks.length)return act('new')
  dialog('Study deck','<input autofocus type="search" placeholder="Find a deck"><div id="choices"></div>')
  const field=modal.querySelector('input')
  function filter(){
    const terms=field.value.toLowerCase().split(/\s+/)
    const matches=decks.filter(d=>terms.every(t=>d.name.toLowerCase().includes(t)))
    $('#choices').innerHTML=matches.map(d=>'<button type="button">'+esc(d.name)+'</button>').join('')||'<p>No matching decks</p>'
    const buttons=Array.from($('#choices').children)
    let i=0
    buttons.forEach((b,j)=>b.onclick=()=>{
      if(!matches[j])return
      modal.close()
      current=matches[j];section='';browse()
    })
    function highlight(){
      buttons.forEach((b,j)=>b.classList.toggle('active',i===j))
      buttons[i]?.scrollIntoView({block:'nearest'})
    }
    field.onkeydown=e=>{
      if(!matches.length)return
      if(e.key==='Enter'){e.preventDefault();buttons[i].click()}
      if(['ArrowUp','ArrowDown'].includes(e.key)){
        e.preventDefault()
        i=(i+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length
        highlight()
      }
    }
    highlight()
  }
  field.oninput=filter
  filter()
}
function editFields(mode,d,c){
  if(!d)return act('new')
  const fields=c?.fields||['','']
  const editing=mode==='edit'
  const labels=c?.layout?.split(',')||['Question','Answer']
  const deckSelect=editing?'':'<select aria-label="Deck">'+decks.map(deck=>'<option '+(deck===d?'selected':'')+' value="'+decks.indexOf(deck)+'">'+esc(deck.name)+'</option>').join('')+'</select>'
  dialog(editing?'Edit note':c?'Create copy':'Add a card',deckSelect+
    (c&&!c.text?'<p>Imported fields use Anki HTML. Keep media references intact.</p>':'')+
    fields.map((f,i)=>'<label>'+esc(labels[i]||'Field '+(i+1))+'<textarea '+(!i?'autofocus required':'')+(!c&&i===1?' required':'')+' rows="3">'+esc(f)+'</textarea></label>').join(''),
    editing?'Save changes':'Save card',values=>run(async()=>{
      checkpoint()
      if(editing)for(const card of siblings({d,c}))card.fields=values
      else {
        const dest=decks[+values.shift()]
        const added={fields:values,section:dest===d?(c?.section||section):'',text:c?!!c.text:true,ord:c?.ord||0,layout:c?.layout||''}
        if(c&&dest!==d&&!c.text){
          // Media identifiers belong to one package.
          if(values.some(v=>/<(?:img|audio)|\[sound:/i.test(v))) {
            undoStack.pop()
            return notify('Copy cards with media into their original deck.')
          }
        }
        dest.cards.push(added)
      }
      await save()
      refresh()
    }))
}
function info(pair){
  if(!pair)return notify('No previous card in this session.')
  const {c,d}=pair
  dialog('Card information','<p>'+esc(d.name)+'</p><p>'+esc(c.section||'')+'</p><p>'+badges(c)+statusText(c)+'</p><p>Interval · '+(c.minutes?delayLabel(c.minutes):(c.days||0)+' days')+' · '+(c.secondsSpent||0)+' seconds total</p><div class="wrap">'+render(sides(c)[0],d)+'</div>')
}
function change(pair,op,value){
  run(async()=>{
    const {c,d}=pair
    const group=['mark','buryNote','suspendNote','delete'].includes(op)?siblings(pair):[c]
    checkpoint()
    const suspended=!c.suspended, marked=!c.marked
    const tomorrow=new Date(studyBoundary(Date.now(),1))
    for(const card of group){
      switch(op){
        case 'flag':card.flag=card.flag===value?0:value;break
        case 'mark':card.marked=marked;break
        case 'bury':case 'buryNote':card.buried=card.buried>Date.now()?0:tomorrow.getTime();break
        case 'suspend':case 'suspendNote':card.suspended=suspended;break
        case 'reset':
          for(const k of ['memory','ease','lapses','step','phase','minutes','limitDate','limitKind','lastRated'])delete card[k]
          card.days=0;card.due=0;delete card.buried;card.suspended=false;break
        case 'date':{
          const target=new Date()
          target.setDate(target.getDate()+value)
          card.due=target.getTime()
          break
        }
      }
    }
    if(op==='delete')d.cards=d.cards.filter(x=>!group.includes(x))
    if(page==='review'&&!['flag','mark'].includes(op)){
      const prior=session.queue.slice(0,session.index).filter(x=>op!=='delete'||!group.includes(x.c))
      const remaining=session.queue.slice(session.index).filter(x=>!group.includes(x.c))
      session.queue=prior.concat(remaining)
      session.index=prior.length
    }
    await save()
    refresh()
  })
}
function command(op,pair=focused()){
  if(!pair)return
  const {d,c}=pair
  if(op==='info')return info(pair)
  if(op==='edit'||op==='copy')return editFields(op,d,c)
  if(op==='date')return dialog('Set due date','<label>Days from today<input autofocus required type="number" min="0" max="36500" value="1"></label>','Schedule',([n])=>change(pair,op,+n))
  if(op==='delete'||op==='reset'){
    const deleting=op==='delete'
    return dialog(deleting?'Delete this note?':'Reset this card?',deleting?'<p>This removes '+siblings(pair).length+' card(s) from Grove.</p>':'<p>The card will be new again in the next session.</p>',deleting?'Delete':'Reset',()=>change(pair,op))
  }
  change(pair,op)
}
const commands=[
  ['edit','Edit note','E'],['info','Card information','I'],['mark','Toggle mark','*'],
  ['bury','Bury card','–'],['buryNote','Bury note','='],['suspend','Toggle card suspension','@'],
  ['suspendNote','Toggle note suspension','!'],['date','Set due date','⌘⇧D'],
  ['copy','Create copy','⌘⌥E'],['reset','Reset card','⌘⌥N'],['delete','Delete note','⌘⌫']
]
function more(pair=focused()){
  dialog('Card actions','<div class="commands">'+commands.map(([,label,key])=>'<button type="button">'+label+'<kbd>'+key+'</kbd></button>').join('')+'</div>')
  modal.querySelectorAll('.commands button').forEach((b,i)=>b.onclick=()=>{
    modal.close()
    command(commands[i][0],pair)
  })
}

function help(){
  const groups={
    Navigation:[['Settings','⌘,'],['Decks','D'],['Study deck','S'],['Choose deck','/'],['Add card','A'],['Browse cards','B'],['Activity','T'],['Import','⌘⇧I'],['Export text','⌘E'],['Filter deck','F'],['Zoom in / out / reset','⌘+ / ⌘– / ⌘0'],['Find cards','⌘F'],['Save card','⌘Enter'],['Close / exit','Esc']],
    Review:[[prefs.global.space?'Reveal / Good':'Reveal','Space or Enter'],['Again / Hard / Good / Easy',prefs.global.keys.split('').join(' / ')],['Undo','U or ⌘Z'],['Redo','⌘⇧Z'],['More','M'],['Previous card info','⌘⌥I'],['Toggle flag','⌘1–7'],['Auto advance','⇧A'],['Deck options','O']],
    Cards:commands.map(([,label,key])=>[label,key]),
    Audio:[['Replay','R or F5'],['Pause / resume','5'],['Back / forward 5 seconds','6 / 7'],['Record voice','⇧V'],['Play recording','V']],
    Browser:[['Focus card list','⌘⇧L'],['Next / previous','⌘N / ⌘P'],['First / last','Home / End'],['Card info','⌘⇧I'],['Add card','⌘E'],['Toggle suspension','⌘J'],['Toggle burial','⌘⇧J'],['Toggle mark','⌘K'],['Add / remove tags','⌘⇧A / ⌘⌥⇧A'],['Filter deck','⌘G'],['Export','⌘⇧E']],
    Deck:[['Unbury','U'],['Custom study','C'],['Next / previous card','↓ / ↑']]
  }
  dialog('Keyboard shortcuts','<div class="guide">'+Object.entries(groups).map(([name,items])=>'<h3>'+name+'</h3>'+items.map(([label,key])=>'<span>'+label+'</span><kbd>'+key+'</kbd>').join('')).join('')+'</div>')
}
function replay(key){
  const clips=Array.from(main.querySelectorAll('audio'))
  if(!clips.length)return notify('No audio on this side.')
  const play=clip=>clip.play().catch(()=>notify('Unable to play this clip.'))
  const active=clips.find(a=>!a.paused)||clips.find(a=>a.currentTime&&!a.ended)||clips[0]
  if(key==='5')return active.paused?play(active):active.pause()
  if(key==='6'||key==='7'){
    active.currentTime=Math.max(0,active.currentTime+(key==='6'?-5:5))
    return
  }
  const start=session.show&&(key==='auto'||!profileFor(focused().d).replayQuestion)&&$('.answer audio')?clips.indexOf($('.answer audio')):0
  clips.forEach((clip,i)=>{
    clip.pause()
    clip.currentTime=0
    clip.onended=()=>{if(clips[i+1]?.isConnected)play(clips[i+1])}
  })
  play(clips[start])
}
async function recordVoice(){
  if(busy)return
  busy=true
  try {
    await call('record')
    dialog('Recording voice','<p>Recording locally for up to 60 seconds. Press V afterwards to listen.</p>')
    modal.querySelector('button').textContent='Stop recording'
    modal.addEventListener('close',()=>{
      clearTimeout(voiceTimer)
      call('stop').catch(e=>notify(e.message))
    },{once:true})
    voiceTimer=setTimeout(()=>modal.close(),60000)
  }catch(e){notify(e.message)}
  finally{busy=false}
}
function unbury(){
  const buried=current.cards.filter(c=>c.buried>Date.now())
  if(!buried.length)return notify('No cards buried in this deck.')
  run(async()=>{
    checkpoint()
    buried.forEach(c=>delete c.buried)
    await save()
    browse()
  })
}
function customStudy(){
  const d=current
  dialog('Custom study','<p>Review ahead in this section. Ratings update your schedule.</p><label>Number of cards<input autofocus type="number" min="1" value="10" required></label>','Study',([n])=>{
    const cards=selected().filter(c=>!c.suspended&&!(c.buried>Date.now())).slice(0,+n)
    if(!cards.length)return notify('No available cards.')
    study(cards.map(c=>({c,d})))
  })
}
function filterCards(){
  const d=activeDeck()
  if(!d)return notify('Import or create a deck first.')
  dialog('Filter deck','<p>Search '+esc(d.name)+' by text, is:due, tag:marked, or flag:1 through flag:7.</p><input required autofocus placeholder="Search cards">','Build',([q])=>{
    current=d
    section=''
    filterDeck={deck:d.id,query:q.trim().toLowerCase()}
    browse()
  })
}
function exportCards(){
  if(!decks.length)return notify('No cards to export.')
  const cards=current?selected():decks.flatMap(d=>d.cards)
  dialog('Export cards','<p>Save '+cards.length+' question and answer pairs as tab-separated text. Media files and scheduling are excluded.</p>','Choose file',()=>run(async()=>{
    const field=s=>s.replace(/\r?\n/g,'<br>').replaceAll('\t',' ')
    const lines=cards.map(c=>sides(c).map(field).join('\t'))
    if(await call('export',{text:['#separator:tab','#html:true',...lines].join('\n')}))notify('Cards exported')
  }))
}
function openBrowser(search){
  const d=activeDeck()
  if(!d)return notify('Import or create a deck first.')
  if(page!=='browse'){
    current=d
    section=''
    browse()
  }
  if(search)$('#search').select()
  else $('#cards summary')?.focus()
}
function startStudy(){
  const d=activeDeck()
  if(!d)return notify('Import or create a deck first.')
  if(current!==d)section=''
  current=d
  if(page!=='browse'||!normalQueue(d,selected()).length)return browse()
  study()
}
function editable(el){
  return el?.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(el?.tagName)
}
function moveRow(direction){
  const rows=Array.from(main.querySelectorAll('summary'))
  const i=rows.indexOf(document.activeElement)
  const next=direction==='home'?0:direction==='end'?rows.length-1:i+direction
  rows[Math.max(0,Math.min(rows.length-1,next))]?.focus()
}
function tagNote(pair,remove){
  dialog(remove?'Remove tags':'Add tags','<p>Current tags · '+esc(pair.c.tags?.join(' ')||'None')+'</p><input autofocus required placeholder="Tags separated by spaces">','Apply',([text])=>run(async()=>{
    checkpoint()
    const names=text.trim().split(/\s+/)
    for(const c of siblings(pair)){
      const tags=new Set(c.tags)
      names.forEach(t=>remove?tags.delete(t):tags.add(t))
      c.tags=Array.from(tags)
    }
    await save()
    refresh()
  }))
}
function handleKey(e){
  if(page==='recovery'||!page)return
  const cmd=e.metaKey||e.ctrlKey
  const key=e.key.toLowerCase()
  const enter=e.key==='Enter'||e.code==='NumpadEnter'
  const advance=enter||e.code==='Space'||e.key===' '
  const pair=focused()
  if(e.isComposing||e.defaultPrevented)return
  const take=fn=>{
    e.preventDefault()
    if(!busy&&!e.repeat)fn()
  }
  if(modal.open){
    if(cmd&&enter&&modal.querySelector('button.primary'))return take(()=>modal.querySelector('form').requestSubmit())
    if(cmd&&key==='w')return take(()=>modal.close())
    return
  }
  if(cmd&&key===',')return take(()=>options())
  if(page==='review'&&session.show&&!cmd&&!e.altKey&&!e.shiftKey){
    const rating=prefs.global.keys.toLowerCase().indexOf(key)
    if(rating>=0)return take(()=>act('rate:'+rating))
  }
  if(page==='browse'&&cmd&&e.shiftKey&&key==='l')return take(()=>moveRow('home'))
  if(!modal.contains(e.target)&&(editable(e.target)||editable(document.activeElement))){
    if(key==='escape')return take(()=>document.activeElement.blur())
    if(cmd&&key==='f'&&page==='browse')return take(()=>$('#search').select())
    return
  }
  if(cmd){
    if(page==='browse'){
      if(!e.altKey&&key==='w')return take(home)
      if(!e.altKey&&key==='g')return take(filterCards)
      if(!e.altKey&&key==='n')return take(()=>moveRow(1))
      if(!e.altKey&&key==='p')return take(()=>moveRow(-1))
      if(pair){
        if(e.shiftKey&&(key==='a'||e.code==='KeyA'))return take(()=>tagNote(pair,e.altKey))
        if(key==='j')return take(()=>change(pair,e.shiftKey?'bury':'suspend'))
        if(key==='k')return take(()=>change(pair,'mark'))
        if(e.shiftKey&&key==='i')return take(()=>info(pair))
        if(!e.shiftKey&&!e.altKey&&key==='e')return take(()=>editFields('add',current))
      }
    }
    // Option modifies the character on macOS, so use the physical code for these chords.
    if(e.altKey){
      if(!pair)return
      if(e.code==='KeyI')return take(()=>info(session?.queue[session.index-1]))
      if(e.code==='KeyN')return take(()=>command('reset',pair))
      if(e.code==='KeyE')return take(()=>command('copy',pair))
      return
    }
    if(['+','=','-','0'].includes(key))return take(()=>call('zoom',{step:key==='0'?0:key==='-'?-1:1}))
    if(key==='e')return take(exportCards)
    if(key==='z')return take(()=>historyKey(e.shiftKey))
    if(e.shiftKey&&key==='i')return take(()=>act('import'))
    if(e.shiftKey&&key==='d'&&pair)return take(()=>command('date',pair))
    if(key==='f')return take(()=>openBrowser(true))
    if(pair&&/^[1-7]$/.test(key))return take(()=>change(pair,'flag',+key))
    if(pair&&['backspace','delete'].includes(key))return take(()=>command('delete',pair))
    return
  }
  if(page==='browse'&&filterDeck&&key==='e'&&!document.activeElement.closest('details'))return take(()=>{filterDeck=null;browse()})
  if(key==='?'||key==='f1')return take(help)
  if(key==='/')return take(switchDeck)
  if(key==='escape')return take(()=>act(page==='review'||page==='done'?'exit':'home'))
  if(pair){
    const ops={'*':'mark','-':'bury','=':'buryNote','!':'suspendNote','@':'suspend'}
    if(Object.hasOwn(ops,key))return take(()=>command(ops[key],pair))
    if(key==='m')return take(()=>more(pair))
    if(key==='i'||key==='e')return take(()=>command(key==='i'?'info':'edit',pair))
  }
  if(e.altKey)return
  if(page==='review'){
    if(advance)return take(()=>{if(!session.show||prefs.global.space)act(session.show?'rate:2':'flip')})
    if(['r','f5','5','6','7'].includes(key))return take(()=>replay(key))
    if(key==='v')return take(()=>e.shiftKey?recordVoice():call('voice').catch(err=>notify(err.message)))
    if(key==='a'&&e.shiftKey)return take(()=>{
      const p=profileFor(pair.d)
      if(!session.auto&&!p.questionSecs&&!p.answerSecs)return notify('Set a delay in Settings → Audio & timers first.')
      session.auto=!session.auto
      review(session.show)
      notify(session.auto?'Auto advance on · '+(p.answerSecs?p.answerAction:'manual rating'):'Auto advance off')
    })
  }
  if(key==='u'&&(page==='review'||page==='done'))return take(()=>historyKey(false))
  if(page==='browse'){
    if(key==='r'&&filterDeck)return take(browse)
    if(key==='u')return take(unbury)
    if(key==='c')return take(customStudy)
    if(key==='home'||key==='end')return take(()=>moveRow(key))
    if(key==='arrowdown'||key==='arrowup')return take(()=>moveRow(key==='arrowdown'?1:-1))
    if(advance&&document.activeElement===document.body)return take(startStudy)
  }
  if(e.shiftKey&&key!=='t')return
  const globalKeys={
    d:home,s:startStudy,f:filterCards,a:()=>editFields('add',activeDeck()),b:()=>openBrowser(false),
    t:activity,o:()=>options(activeDeck())
  }
  if(Object.hasOwn(globalKeys,key))return take(globalKeys[key])
}
document.addEventListener('keydown',handleKey)
$('#keys').onclick=help
load()
