// Preserve original section strings on cards. Shorter labels are for display only.
const mediaOwner=d=>d.mediaId||d.id
function semesterGroups(deck){
  if(deck.semester||!deck.cards.length)return []
  const groups=new Map()
  for(const card of deck.cards){
    const [rootName,term]=card.section?.split('::')||[]
    const match=term?.match(/^Semester (\d+)\b/i)
    if(rootName!==deck.name||!match)return []
    const number=Number(match[1])
    if(!groups.has(number))groups.set(number,[])
    groups.get(number).push(card)
  }
  return groups.size>1?[...groups].sort(([a],[b])=>a-b):[]
}
function splitSemester(){
  const source=current, groups=semesterGroups(source)
  if(!groups.length)return
  const parts=groups.map(([semester,cards],i)=>({
    ...source,id:crypto.randomUUID(),mediaId:mediaOwner(source),semester,
    name:source.name+' · Semester '+semester,cards,
    // Legacy daily totals have no card IDs. Count them once in Activity.
    history:i===0?source.history:{}
  }))
  if(parts.some(part=>decks.some(d=>d.name===part.name)))return notify('A semester deck with this name already exists.')
  const summary=parts.map(d=>'<p>'+esc(d.name)+' · '+d.cards.length+' cards</p>').join('')
  dialog('Split by semester?',summary+'<p>Grove will back up the library and replace this deck with the semester decks above. Card schedules and media stay intact.</p>','Split deck',()=>run(async()=>{
    const next=decks.flatMap(d=>d===source?parts:[d])
    await call('save',{decks:next,backup:true})
    decks=next
    clearHistory()
    current=null
    lastDeck=parts[0].id
    home()
    notify('Created '+parts.length+' semester decks')
  }))
}
function sectionTree(d){
  const root={path:'',label:'All sections',children:new Map(),count:0}
  const paths=new Map([['',root]])
  const matched=filterDeck?.deck===d.id
  for(const card of d.cards){
    const included=!matched||matchesCard(card,filterDeck.query)
    let parent=root,path=''
    if(included)root.count++
    if(!card.section)continue
    for(const label of card.section.split('::')){
      path=path?path+'::'+label:label
      if(!paths.has(path)){
        const node={path,label,children:new Map(),count:0}
        paths.set(path,node)
        parent.children.set(path,node)
      }
      parent=paths.get(path)
      if(included)parent.count++
    }
  }
  const first=[...root.children.values()][0]
  if(first&&root.children.size===1&&first.children.size&&first.count===root.count&&
     (d.semester||first.label===d.name)){
    root.children=first.children
    if(d.semester){
      for(const node of root.children.values())node.label=node.label.replace(/^Semester \d+\s*/i,'')||node.label
      const only=[...root.children.values()][0]
      if(root.children.size===1&&only.children.size&&only.label==='Klausuren'&&
         !d.cards.some(c=>c.section===only.path))root.children=only.children
    }
  }
  return {root,paths}
}
const expandedByDeck=new Map()
function expandedPaths(id){
  if(!expandedByDeck.has(id)){
    let saved=[]
    try{saved=JSON.parse(localStorage.getItem('grove-sections-'+id)||'[]')}catch{}
    expandedByDeck.set(id,new Set(Array.isArray(saved)?saved:[]))
  }
  return expandedByDeck.get(id)
}
function mountSections(tree){
  const box=$('#branches'), open=expandedPaths(current.id)
  const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'})
  let rows=[]
  function persist(){
    try{localStorage.setItem('grove-sections-'+current.id,JSON.stringify([...open]))}catch{}
  }
  function draw(){
    const scroll=box.scrollTop
    rows=[]
    function item(node,depth){
      const index=rows.push(node)-1
      const branch=node!==tree.root&&node.children.size>0
      const expanded=open.has(node.path)
      const toggle=branch?`<button class="toggle" aria-expanded="${expanded}" aria-label="${expanded?'Collapse':'Expand'} ${esc(node.label)}"><svg width="14" height="14" viewBox="0 0 16 16"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`:'<span class="spacer"></span>'
      const row=`<div class="branch" data-row="${index}" style="padding-left:${Math.min(depth,6)*13}px">${toggle}<button class="pick" aria-pressed="${section===node.path}" title="${esc(node.path||node.label)}"><span>${esc(node.label)}</span><b>${node.count}</b></button></div>`
      const children=node===tree.root||expanded?[...node.children.values()].sort((a,b)=>collator.compare(a.label,b.label)):[]
      return row+children.map(child=>item(child,node===tree.root?0:depth+1)).join('')
    }
    box.innerHTML=item(tree.root,0)
    box.scrollTop=scroll
    $('#collapse').disabled=!open.size
  }
  box.onclick=e=>{
    const row=e.target.closest('.branch')
    if(!row||busy)return
    const node=rows[row.dataset.row]
    if(e.target.closest('.toggle')){
      if(open.has(node.path))open.delete(node.path)
      else open.add(node.path)
      persist()
      draw()
      box.querySelector('[data-row="'+row.dataset.row+'"] .toggle')?.focus({preventScroll:true})
    }else if(e.target.closest('.pick')){
      section=node.path
      $('#search').value=''
      draw()
      updateSelection(tree)
      box.querySelector('.pick[aria-pressed=true]')?.focus({preventScroll:true})
      window.scrollTo(0,0)
    }
  }
  box.onkeydown=e=>{
    const row=e.target.closest('.branch')
    if(!row||!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    e.preventDefault()
    const i=+row.dataset.row
    const toggle=row.querySelector('.toggle')
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      if(toggle&&(toggle.getAttribute('aria-expanded')==='true')===(e.key==='ArrowLeft'))toggle.click()
      return
    }
    const next=e.key==='Home'?0:e.key==='End'?rows.length-1:i+(e.key==='ArrowDown'?1:-1)
    box.querySelectorAll('.pick')[next]?.focus()
  }
  $('#collapse').onclick=()=>{open.clear();persist();draw()}
  draw()
  box.querySelector('.pick[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
}
function updateSelection(tree){
  const node=tree.paths.get(section)||tree.root
  const trail=section.split('::').slice(0,-1).join(' › ')
  $('#selected').textContent=node.label
  $('#trail').textContent=trail
  $('#trail').hidden=!trail
  const n=normalQueue(current,selected()).length
  const button=$('[data-action=study]')
  button.textContent='Study '+n+' due'
  button.disabled=!n
  list()
}
