const deckDefaults={
  learn:'1m 10m',relearn:'10m',good:1,easy:4,ease:250,hard:120,bonus:130,modifier:100,
  lapse:0,maximum:36500,minimum:1,leech:8,leechAction:'suspend',
  newLimit:20,reviewLimit:200,ignoreLimit:false,gather:'deck',sort:'template',
  order:'due',mix:'mix',interdayMix:'mix',buryNew:false,buryReview:false,buryLearning:false,
  fsrs:false,retention:90,weights:'',easyDays:[100,100,100,100,100,100,100],
  autoplay:true,replayQuestion:true,cap:60,timer:false,stopTimer:false,
  questionSecs:0,answerSecs:0,questionAction:'flip',answerAction:'bury',waitAudio:true
}
const globalDefaults={rollover:4,ahead:20,counts:true,intervals:true,playButtons:true,
  timebox:0,keys:'1234',space:true,theme:'system',fontSize:25,answerSize:19,zoom:100,
  minimal:false,motion:true,accentSearch:false,searchText:'',language:'en-GB',backups:12,backupMinutes:30,
  weekly:10,monthly:9}
let prefs={base:{...deckDefaults},global:{...globalDefaults},overrides:{}}
function profileFor(d,config=prefs){
  return d&&config.overrides[d.id]?{...config.base,...config.overrides[d.id]}:config.base
}
async function loadPreferences(){
  const raw=await call('loadSettings')
  const config={...raw,base:{...deckDefaults,...raw.base},global:{...globalDefaults,...raw.global},overrides:raw.overrides||{}}
  validatePrefs(config.base,config.global)
  for(const override of Object.values(config.overrides))validatePrefs({...config.base,...override},config.global)
  prefs=config
  applyAppearance()
}
function applyAppearance(){
  const g=prefs.global
  const root=document.documentElement
  root.dataset.theme=g.theme
  root.classList.toggle('still',!g.motion)
  root.classList.toggle('minimal',g.minimal)
  root.classList.toggle('hideAudio',!g.playButtons)
  root.style.setProperty('--qSize',g.fontSize+'px')
  root.style.setProperty('--aSize',g.answerSize+'px')
  root.style.zoom=g.zoom+'%'
  root.style.setProperty('--scale',g.zoom/100)
}
const mixOptions={mix:'Mix with reviews',before:'Before reviews',after:'After reviews'}
const groups=[
  ['Daily limits',[
    ['newLimit','New cards per day',0,99999],['reviewLimit','Maximum reviews per day',0,99999],
    ['ignoreLimit','New cards ignore review limit']]],
  ['Learning',[
    ['learn','Learning steps','text','Use spaces between steps, e.g. 1m 10m. Good advances one step.'],
    ['good','Graduating interval · days',1,36500],['easy','Easy interval · days',1,36500],
    ['relearn','Relearning steps','text','After Again on a review card. Leave blank to skip steps.'],
    ['minimum','Minimum lapse interval · days',1,36500],
    ['leech','Leech threshold',0,999],['leechAction','Leech action',{suspend:'Tag and suspend',tag:'Tag only'}]]],
  ['Scheduling',[
    ['fsrs','Use FSRS-6'],['retention','Desired retention · %',70,99],
    ['weights','FSRS parameters','text','Leave blank for default weights, or enter 21 comma-separated numbers.'],
    ['ease','Starting ease · %',130,999],['bonus','Easy bonus · %',100,999],
    ['modifier','Interval modifier · %',1,999],['hard','Hard interval · %',1,999],
    ['lapse','New interval after a lapse · %',0,100],['maximum','Maximum interval · days',1,36500]]],
  ['Display order',[
    ['gather','New card gather order',{deck:'Deck',deckRandom:'Deck, then random notes',added:'Order added',reverse:'Newest first',notes:'Random notes',random:'Random cards'}],
    ['sort','New card sort order',{template:'Card type',none:'Order gathered',templateRandom:'Card type, then random',notes:'Random note, then card type',random:'Random cards'}],
    ['mix','New cards',mixOptions],['interdayMix','Interday learning',mixOptions],
    ['order','Review order',{due:'Due date',dueDeck:'Due date, then deck',deck:'Deck, then due date',short:'Shortest interval first',long:'Longest interval first',low:'Lowest ease first',high:'Highest ease first',overdue:'Relative overdueness',random:'Random',added:'Order added',reverse:'Newest first'}]]],
  ['Burying',[
    ['buryNew','Bury new siblings'],['buryReview','Bury review siblings'],['buryLearning','Bury interday learning siblings']]],
  ['Audio & timers',[
    ['autoplay','Play audio automatically'],['replayQuestion','Include question audio when replaying the answer'],
    ['cap','Maximum answer time · seconds',1,3600],['timer','Show answer timer'],['stopTimer','Stop timer on reveal'],
    ['questionSecs','Seconds on question',0,3600],['questionAction','Question action',{flip:'Show answer',remind:'Show reminder'}],
    ['answerSecs','Seconds on answer',0,3600],['answerAction','Answer action',{bury:'Bury card',again:'Again',hard:'Hard',good:'Good',remind:'Show reminder'}],
    ['waitAudio','Wait for audio before advancing']]],
  ['Easy days',['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map((day,i)=>
    ['weekday'+i,day,{'100':'Normal','50':'Reduced','0':'Minimum'}])],
  ['Review preferences',[
    ['rollover','Next day starts at · hour',0,23],['ahead','Learn ahead · minutes',0,1440],
    ['timebox','Session reminder · minutes',0,1440],['counts','Show remaining count'],['intervals','Show next review times'],
    ['playButtons','Show audio controls'],['space','Space or Return rates Good'],
    ['keys','Answer keys','text','Four distinct keys in Again, Hard, Good, Easy order.'],['accentSearch','Ignore accents in search'],
    ['searchText','Default card search','text','Applied when opening a deck.']],true],
  ['Appearance',[
    ['theme','Theme',{system:'Follow macOS',light:'Light',dark:'Dark'}],['zoom','Interface scale · %',75,150],
    ['fontSize','Question size · px',12,60],['answerSize','Answer size · px',12,60],
    ['minimal','Minimal review screen'],['motion','Interface animations'],
    ['language','Date format',{'en-GB':'English (UK)','en-US':'English (US)','de-DE':'German','es-ES':'Spanish'}]],true],
  ['Backups',[
    ['backupMinutes','Minimum spacing · minutes',1,1440],['backups','Daily copies',0,365],['weekly','Weekly copies',0,104],['monthly','Monthly copies',0,120]],true]
]
function validatePrefs(p,g){
  parseSteps(p.learn);parseSteps(p.relearn)
  for(const [,fields,shared] of groups){
    for(const [key,label,min,max] of fields){
      if(typeof min!=='number')continue
      const value=(shared?g:p)[key]
      if(!Number.isInteger(value)||value<min||value>max)throw Error(label+' must be between '+min+' and '+max+'.')
    }
  }
  if(!/^[a-z0-9]{4}$/i.test(g.keys)||new Set(g.keys.toLowerCase()).size!==4)throw Error('Use four different letters or numbers.')
  if(p.weights.trim()){
    const values=p.weights.trim().split(/[\s,]+/).map(Number)
    if(values.length!==21||values.some(v=>!Number.isFinite(v)))throw Error('FSRS requires 21 valid weights.')
    FSRS.fsrs({w:values})
  }
  if(!p.fsrs&&p.easy<p.good)throw Error('Easy must be at least as long as Good.')
  return choices({},p)
}
function options(deck){
  if(modal.open||busy||!page||page==='recovery')return
  clearTimeout(autoTimer)
  let draft=JSON.parse(JSON.stringify(prefs)),id=deck?.id||'',category=0
  modal.innerHTML=`<form id="settingsForm">
    <div class="prefHead"><h2>Settings</h2><select aria-label="Settings scope" id="prefScope"><option value="">All decks</option>${decks.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name)+'</option>').join('')}</select></div>
    <div class="prefColumns"><div id="prefNav"></div><div id="prefBody"></div></div>
    <div class="prefFoot"><div id="prefError" role="alert"></div><button type="button" class="plain" id="restorePrefs">Reset</button>
    <button type="button" data-action="cancel">Cancel</button><button class="primary">Save settings</button></div></form>`
  const form=$('#settingsForm'),scope=$('#prefScope'),body=$('#prefBody')
  scope.value=id
  const selectedProfile=()=>profileFor(id?{id}:null,draft)
  function preview(){
    try{
      const p=selectedProfile()
      const results=validatePrefs(p,draft.global)
      const second=choices({...results[2],lastRated:Date.now()},p,results[2].due)
      $('#prefError').textContent=''
      $('#intervalPreview').innerHTML='<small>New card</small><div>'+results.map((r,i)=>'<span>'+['Again','Hard','Good','Easy'][i]+' <b>'+r.label+'</b></span>').join('')+'</div><p>Good twice · '+results[2].label+' → '+second[2].label+'</p>'
    }catch(error){
      $('#prefError').textContent=error.message
      $('#intervalPreview').textContent='Check your settings to preview intervals.'
    }
  }
  function draw(){
    const [title,fields,global]=groups[category]
    const profile=selectedProfile()
    $('#prefNav').innerHTML=groups.map(([label,,shared],i)=>`<button type="button" data-tab="${i}" class="${i===category?'active':''}">${label}</button>`).join('')
    const description=global?'Applies across Grove.':id?'Changes override the shared preset for this deck.':'Shared by all decks unless overridden.'
    const help=['Regular study uses these limits per deck. Explicit exam and study plan queues use their own targets.',
      'Classic scheduling uses the graduation intervals. FSRS calculates its own.',
      'FSRS uses retention and weights. Classic uses ease and interval multipliers.',
      'Order is applied when you start a regular study session.',
      'Sibling cards from the same note stay hidden until the next study day.',
      'Shift+A toggles auto advance. Set either delay to zero to disable that side.',
      'Reviews of a week or longer can move up to three days to favor normal days.',
      'A zero session reminder disables it. Learn ahead applies at the end of regular study.',
      'Changes appear after saving.',
      'Automatic snapshots include your library, settings, plans and exams. Back up the media folder separately.']
    body.innerHTML='<h3>'+title+'</h3><p>'+description+' '+help[category]+'</p>'+fields.map(([key,label,type,extra])=>{
      const value=key.startsWith('weekday')?profile.easyDays[+key.at(-1)]:(global?draft.global:profile)[key]
      const attrs=' data-pref="'+key+'"'
      let input
      if(type===undefined)input='<input type="checkbox"'+attrs+(value?' checked':'')+'>'
      else if(type==='text')input='<input type="text"'+attrs+' value="'+esc(value)+'">'
      else if(typeof type==='number')input='<input required type="number" min="'+type+'" max="'+extra+'"'+attrs+' value="'+value+'">'
      else input='<select'+attrs+'>'+Object.entries(type).map(([v,name])=>'<option value="'+v+'" '+(String(value)===v?'selected':'')+'>'+name+'</option>').join('')+'</select>'
      return '<label class="prefRow"><span>'+label+(type==='text'?'<em>'+extra+'</em>':'')+'</span>'+input+'</label>'
    }).join('')+'<div id="intervalPreview"></div>'
    body.scrollTop=0
    $('#restorePrefs').textContent=id&&!global?'Inherit':'Reset tab'
    preview()
  }
  function update(e){
    const el=e.target,key=el.dataset.pref
    if(!key)return
    const global=groups[category][2]
    const target=global?draft.global:id?(draft.overrides[id]??={}):draft.base
    if(key.startsWith('weekday')){
      const days=[...selectedProfile().easyDays]
      days[+key.at(-1)]=Number(el.value)
      target.easyDays=days
    }else target[key]=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value
    preview()
  }
  body.oninput=update
  body.onchange=update
  $('#prefNav').onclick=e=>{
    if(e.target.dataset.tab===undefined||!form.reportValidity())return
    category=Number(e.target.dataset.tab)
    draw()
  }
  scope.onchange=()=>{
    if(!form.reportValidity()){scope.value=id;return}
    id=scope.value
    draw()
  }
  $('#restorePrefs').onclick=()=>{
    const [,fields,global]=groups[category]
    for(const [field] of fields){
      const key=field.startsWith('weekday')?'easyDays':field
      if(global)draft.global[key]=draft.imported?.global?.[key]??globalDefaults[key]
      else if(id){if(draft.overrides[id])delete draft.overrides[id][key]}
      else draft.base[key]=draft.imported?.base?.[key]??deckDefaults[key]
    }
    draw()
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(busy)return
    busy=true
    try{
      validatePrefs(draft.base,draft.global)
      for(const entry of Object.values(draft.overrides))validatePrefs({...draft.base,...entry},draft.global)
      await call('saveSettings',{prefs:draft})
      prefs=draft
      applyAppearance()
      modal.close()
      if(page==='review')review(session.show)
      else if(page==='browse')browse()
      else if(page==='home')home()
      notify('Settings saved')
    }catch(err){$('#prefError').textContent=err.message}
    finally{busy=false}
  }
  draw()
  modal.showModal()
}
$('#settings').onclick=()=>options()
