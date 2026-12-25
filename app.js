(function(){
'use strict';
const C=window.JadwigaCore,P=window.JadwigaData;C.validatePilot(P);
const visuals=P.visuals||{},cards=P.cards,quizzes=P.quizzes,posts=P.posts||[],byPost=Object.fromEntries(posts.map(p=>[p.id,p])),byCard=Object.fromEntries(cards.map(c=>[c.id,c])),byQuiz=Object.fromEntries(quizzes.map(q=>[q.id,q])),cardIds=cards.map(c=>c.id),quizIds=quizzes.map(q=>q.id),topics=[...new Set(cards.flatMap(c=>c.topics))].sort(),levels=[...new Set(cards.map(c=>c.cefr).filter(Boolean))].sort();
const LEGACY_KEY='jadwiga-english-feed-progress-v1';
let storageOk=true,profile=null,state=C.defaultState(),profileGeneration=0;
try{profile=C.schoolEmail(localStorage.getItem(C.PROFILE_KEY));}catch{storageOk=false;}
function restoreProfileProgress(email,offerLegacy=false){
 state=C.defaultState();if(!email)return;
 try{
  const key=C.profileProgressKey(email),saved=localStorage.getItem(key);
  state=C.safeState(JSON.parse(saved||'null'),cardIds,quizIds);
  const old=offerLegacy&&!saved&&localStorage.getItem(LEGACY_KEY);
  if(old&&confirm('Przenieść wcześniejsze postępy z tego urządzenia do tego profilu?')){
   const previous=C.safeState(JSON.parse(old),cardIds,quizIds);
   localStorage.setItem(key,JSON.stringify(previous));
   localStorage.removeItem(LEGACY_KEY);
   state=previous;
  }
  storageOk=true;
 }catch{storageOk=false;}
}
function persist(){if(!profile)return;try{localStorage.setItem(C.profileProgressKey(profile),JSON.stringify(state));storageOk=true}catch{storageOk=false;}}
if(profile)restoreProfileProgress(profile);
const viewEl=document.getElementById('view'), main=document.getElementById('main'), right=document.getElementById('right-panel'),toastEl=document.getElementById('toast'),announceEl=document.getElementById('announce');
const nav=[['feed','⌂','Feed'],['swipe','⇅','Swipe'],['explore','⌕','Explore'],['review','↻','Review'],['saved','☆','Saved']];
const relations={synonym:'Synonyms',paraphrase:'Paraphrases',contextual:'Contextual equivalents',description:'Descriptive clues',abbreviation:'Abbreviations'};
let view='feed',feedMode='all',feedTopic='',feedLimit=12,exploreLimit=60,visualOnly=false,exploreMode='cards',lessonCategory='',search='',topic='',level='',e8=false,reviewMode='due',swipeIndex=0,swipeDirection='en-pl',swipeReveal=false,observer=null,moreObserver=null,undo=null,toastTimer=null,gestureState=null,suppressClick=false;
// Shuffle once per page session, never on a render or filter change.
const revealed=new Map(),attempts=new Map();
let browseDeck=C.shuffle(cards,Math.random),feedPosts=C.mix(browseDeck,quizzes,posts);
function reshuffleVocabulary(){
 browseDeck=C.shuffle(cards,Math.random);feedPosts=C.mix(browseDeck,quizzes,posts);
 feedLimit=12;swipeIndex=0;swipeReveal=false;undo=null;
 render(false);window.scrollTo(0,0);showToast('Vocabulary shuffled');
}
const esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[s]);
const cap=x=>x?x[0].toUpperCase()+x.slice(1):'';
const attrs=(name,value)=>value?' '+name:'';
const labelFor=k=>k==='known'?'Known':k==='learning'?'Practice':'New';
function action(action,text,extra='',cls='btn'){return '<button type="button" class="'+cls+'" data-action="'+action+'" '+extra+'>'+text+'</button>';}
function pstate(id){return C.cardState(state,id);}
function progress(){return C.stats(state,cardIds,quizIds);}
function announce(msg){announceEl.textContent='';requestAnimationFrame(()=>announceEl.textContent=msg);}
function showToast(msg,canUndo=false){clearTimeout(toastTimer);toastEl.innerHTML='<span>'+esc(msg)+'</span>'+(canUndo?'<button data-action="undo">Undo</button>':'')+'<button class="dismiss" data-action="dismiss-toast" aria-label="Dismiss notification">×</button>';toastEl.hidden=false;announce(msg);toastTimer=setTimeout(()=>{toastEl.hidden=true;undo=null},5600);}
function navHTML(){return nav.map(([v,g,t])=>'<button class="nav-item" data-action="nav" data-view="'+v+'" '+(view===v?'aria-current="page"':'')+'><span class="nav-icon" aria-hidden="true">'+g+'</span><span>'+t+'</span></button>').join('');}
function updateNav(){document.getElementById('desktop-nav').innerHTML=navHTML();document.getElementById('mobile-nav').innerHTML=navHTML();document.querySelectorAll('.side-bottom [data-view="settings"]').forEach(b=>view==='settings'?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));}
function updateProgress(){const s=progress();right.innerHTML='<section class="progress-card"><h2>Today’s learning</h2><p class="total">'+s.today+' <span>/ 5 cards</span></p><div class="meter" role="progressbar" aria-label="Today’s five-card goal" aria-valuenow="'+Math.min(s.today,5)+'" aria-valuemin="0" aria-valuemax="5"><span style="width:'+Math.min(100,s.today/5*100)+'%"></span></div><div class="metric">Known vocabulary <b>'+s.known+'/'+cards.length+'</b></div><div class="metric">Needs practice <b>'+s.learning+'</b></div><div class="metric">Quiz accuracy <b>'+(s.accuracy===null?'—':s.accuracy+'%')+'</b></div></section><section class="side-card"><h2>Review queue</h2><p>'+s.reviewDue+' '+(s.reviewDue===1?'card is':'cards are')+' due for practice.</p>'+action('nav','Review vocabulary','data-view="review"','btn primary')+'</section><p class="side-private">Progress stays on this device. CEFR estimates and E8 labels are provisional.</p>';}
function pageHead(title,sub='',kicker=''){return '<div class="page-head"><div>'+(kicker?'<p class="head-kicker">'+esc(kicker)+'</p>':'')+'<h1>'+esc(title)+'</h1>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div></div>';}
function selectOptions(items,selected,all){return '<option value="">'+esc(all)+'</option>'+items.map(x=>'<option value="'+esc(x)+'"'+(selected===x?' selected':'')+'>'+esc(cap(x))+'</option>').join('');}
function segment(options,selected,act){return '<div class="seg" role="group">'+options.map(([key,label])=>action(act,esc(label),'data-value="'+esc(key)+'" aria-pressed="'+(key===selected)+'"','')).join('')+'</div>';}
function polishToggle(){return '<button class="switch" data-action="toggle-polish" aria-pressed="'+state.settings.showPolish+'"><span class="switch-track" aria-hidden="true"></span> Show Polish</button>';}
function visible(id){return revealed.has(id)?revealed.get(id):state.settings.showPolish;}
function cardTags(c){const k=pstate(c.id).knowledge;return '<div class="card-tags"><span class="tag">'+esc(cap(c.topics[0]||'Vocabulary'))+'</span>'+(c.cefr?'<span class="tag level" title="Estimated CEFR level">'+esc(c.cefr)+'</span>':'')+(k!=='new'?'<span class="tag status-'+k+'">'+labelFor(k)+'</span>':'')+'</div>';}
function bookmark(c){const saved=pstate(c.id).saved;return '<button class="icon-btn '+(saved?'saved':'')+'" data-action="bookmark" data-id="'+esc(c.id)+'" aria-label="'+(saved?'Remove bookmark for ':'Bookmark ')+esc(c.english)+'" aria-pressed="'+saved+'" title="'+(saved?'Remove bookmark':'Save vocabulary')+'"><span aria-hidden="true">'+(saved?'★':'☆')+'</span></button>';}
function pairs(c,show){
 let html='';
 if(c.examples.length){html+=c.examples.map(e=>'<div class="example"><div class="label">In context</div><p>'+esc(e.en)+'</p>'+(show?'<p class="pl" lang="pl">'+esc(e.pl)+'</p>':'')+'</div>').join('');}
 if(show){html+='<div class="related-groups">';
 for(const rel of C.RELATIONS){const list=c.synonyms.filter(s=>s.relation===rel);if(list.length)html+='<section class="relations-block"><h3>'+relations[rel]+'</h3>'+list.map(s=>'<div class="relation-row"><strong>'+esc(s.en)+'</strong><span lang="pl">'+esc(s.pl)+'</span>'+(s.note?'<p class="note">'+esc(s.note)+'</p>':'')+'</div>').join('')+'</section>';}
 if(c.antonyms.length)html+='<section class="relations-block"><h3>Opposites</h3>'+c.antonyms.map(s=>'<div class="relation-row"><strong>'+esc(s.en)+'</strong><span lang="pl">'+esc(s.pl)+'</span></div>').join('')+'</section>';
 html+='</div>';if(c.usageNote)html+='<div class="usage-note"><strong>Usage · </strong>'+esc(c.usageNote)+'</div>';}
 return html;
}
function vocabImage(c,show){
 const v=visuals[c.id];if(!v||!show||state.settings.showImages===false)return '';
 const x=(v.cell%4)*100/3,y=Math.floor(v.cell/4)*100/3;
 return '<figure class="vocab-visual" data-visual="'+esc(c.id)+'"><div class="vocab-photo sheet-'+esc(v.sheet)+'" role="img" aria-label="'+esc(v.alt)+'" style="background-position:'+x+'% '+y+'%"></div>'+(v.caption?'<figcaption class="vocab-caption"><strong>Example scene</strong><span>'+esc(v.caption)+'</span></figcaption>':'')+'</figure>';
}
function vocabCard(c){const show=visible(c.id),k=pstate(c.id).knowledge;return '<article class="card vocab-card" data-card="'+esc(c.id)+'"><div class="card-head">'+cardTags(c)+bookmark(c)+'</div><div class="vocab-top"><h2 class="english">'+esc(c.english)+'</h2>'+(show?'<div class="translation-row"><p class="translation" lang="pl">'+esc(c.polish.join(' · '))+'</p>'+action('reveal','Hide','data-id="'+c.id+'" aria-expanded="true"','text-action')+'</div>':action('reveal','Reveal Polish translation','data-id="'+c.id+'" aria-expanded="false"','reveal-box'))+(show&&c.definitionEn?'<p class="definition">'+esc(c.definitionEn)+'</p>':'')+'</div><div class="card-body">'+vocabImage(c,show)+pairs(c,show)+'</div><footer class="card-footer">'+action('knowledge','↺  Practice','data-id="'+c.id+'" data-value="learning" aria-pressed="'+(k==='learning')+'"','btn practice'+(k==='learning'?' active':''))+action('knowledge','✓  I know it','data-id="'+c.id+'" data-value="known" aria-pressed="'+(k==='known')+'"','btn known'+(k==='known'?' active':''))+'<span class="flex-gap"></span><span class="small muted">'+(k==='new'?'':labelFor(k))+'</span></footer></article>';}
function attempt(q){if(!attempts.has(q.id))attempts.set(q.id,{order:C.shuffle(q.options.map(o=>o.id)),selected:null});return attempts.get(q.id);}
const quizLabels={same_meaning:"Same meaning",translation_en_pl:"EN → PL",translation_pl_en:"PL → EN",gap_fill:"Gap fill"};
function quizCard(q){const a=attempt(q),answered=a.selected!==null,correct=a.selected===q.correctOptionId;return '<article class="card quiz-card" data-quiz="'+q.id+'"><div class="card-head"><div class="card-tags"><span class="tag challenge">'+(q.entryIds.some(id=>byCard[id].e8Relevant===true)?"E8 practice":"Vocabulary practice")+'</span><span class="tag type">'+esc(quizLabels[q.kind])+'</span></div><span class="small muted">Text quiz</span></div><div class="quiz-content"><h2 class="quiz-question">'+esc(q.stem)+'</h2><div class="quiz-options" role="group" aria-label="Choose one answer">'+a.order.map((id,i)=>{const o=q.options.find(x=>x.id===id);const outcome=answered?(id===q.correctOptionId?'correct':id===a.selected?'incorrect':''):'';return '<button class="option '+outcome+'" data-action="answer" data-id="'+q.id+'" data-option="'+id+'" '+(answered?'disabled':'')+'><span class="option-letter" aria-hidden="true">'+String.fromCharCode(65+i)+'</span><span>'+esc(o.text)+'</span>'+(outcome?'<span class="outcome">'+(outcome==='correct'?'✓ Correct':'✗ Chosen')+'</span>':'')+'</button>';}).join('')+'</div>'+(answered?'<div class="feedback '+(correct?'':'wrong')+'" tabindex="-1" data-feedback="'+q.id+'"><strong>'+(correct?'Correct!':'Not quite — here is the answer.')+'</strong><p>'+esc(q.explanation)+'</p><div class="feedback-actions">'+action('retry','Try again','data-id="'+q.id+'"')+action('next-quiz','Next challenge','data-id="'+q.id+'"','btn primary')+'</div></div>':'')+'</div></article>';}
const lessonLabels={grammar:'Grammar',trivia:'Language trivia',idiom:'Idioms',everyday:'Everyday English',dialect:'British / American'};
const lessonTypes=Object.keys(lessonLabels);
function lessonCard(p){
 const show=visible(p.id);
 return '<article class="card lesson-card lesson-'+esc(p.category)+'" data-lesson="'+esc(p.id)+'"><div class="card-head"><div class="card-tags"><span class="tag lesson-label">'+esc(lessonLabels[p.category])+'</span></div></div><div class="lesson-content"><h2>'+esc(p.title)+'</h2><p>'+esc(p.bodyEn)+'</p>'+(show?'<p class="lesson-pl" lang="pl">'+esc(p.bodyPl)+'</p>':'')+(p.incorrect?'<div class="lesson-error"><strong>✗ Avoid</strong><p>'+esc(p.incorrect)+'</p></div>':'')+'<div class="example"><div class="label">'+(p.incorrect?'✓ Use this':'In context')+'</div><p>'+esc(p.example.en)+'</p>'+(show?'<p class="pl" lang="pl">'+esc(p.example.pl)+'</p>':'')+'</div>'+action('lesson-reveal',show?'Hide Polish':'Reveal Polish','data-id="'+p.id+'" aria-expanded="'+show+'"','text-action')+'</div></article>';
}
function postHTML(p){return p.kind==='card'?vocabCard(byCard[p.id]):p.kind==='quiz'?quizCard(byQuiz[p.id]):lessonCard(byPost[p.id]);}
function lessonMatches(p,query){return C.norm([p.title,p.bodyEn,p.bodyPl,p.example.en,p.example.pl,lessonLabels[p.category]].join(' ')).includes(C.norm(query));}
function feedFiltered(){return feedPosts.filter(p=>(feedMode==='all'||(feedMode==='cards'?p.kind==='card':feedMode==='quizzes'?p.kind==='quiz':p.kind==='post'))&&(!feedTopic||(p.kind==='card'?byCard[p.id].topics.includes(feedTopic):p.kind==='quiz'?byQuiz[p.id].entryIds.some(id=>byCard[id].topics.includes(feedTopic)):false))&&(!lessonCategory||feedMode!=='lessons'||byPost[p.id]?.category===lessonCategory));}
function lessonSelect(){return '<label class="field"><span class="sr-only">Lesson category</span><select id="lesson-category"><option value="">All lessons</option>'+lessonTypes.map(c=>'<option value="'+c+'" '+(lessonCategory===c?'selected':'')+'>'+lessonLabels[c]+'</option>').join('')+'</select></label>';}
function feedHTML(){return pageHead('Your English feed','Discover useful words and expressions, then try a quick E8 challenge.')+'<div class="controlbar">'+segment([['all','For you'],['cards','Vocabulary'],['quizzes','Quizzes'],['lessons','Lessons']],feedMode,'feed-mode')+(feedMode==='lessons'?lessonSelect():'<label class="field"><span class="sr-only">Filter feed by topic</span><select id="feed-topic">'+selectOptions(topics,feedTopic,'All topics')+'</select></label>')+polishToggle()+((feedMode==='all'||feedMode==='cards')?action('reshuffle','↻ Shuffle','aria-label="Shuffle vocabulary"','btn shuffle-btn'):'')+'</div><div id="feed-results"></div>';}
function renderFeedResults(){const x=feedFiltered(),mount=document.getElementById('feed-results');if(!mount)return;mount.innerHTML=x.length?'<div class="feed-list">'+x.slice(0,feedLimit).map(postHTML).join('')+'</div>'+(x.length>feedLimit?action('load-more','Load more posts ('+(x.length-feedLimit)+' remaining)','','btn more'):'<p class="end-message">You have reached the end of this feed.</p>'):'<div class="empty"><h2>No posts match</h2><p>Choose another topic or post type.</p></div>';observeCards();}
function exploreHTML(){return pageHead('Explore','Find English and Polish meanings, or practise E8-style vocabulary challenges.')+'<div class="searchbox"><span class="search-icon" aria-hidden="true">⌕</span><input id="search" type="search" placeholder="Search in English or Polish" aria-label="Search in English or Polish" value="'+esc(search)+'" autocomplete="off"><button data-action="clear-search" aria-label="Clear search">×</button></div><div class="controlbar">'+segment([['cards','Vocabulary'],['quizzes','Quizzes'],['lessons','Lessons']],exploreMode,'explore-mode')+polishToggle()+'</div><div class="filters">'+(exploreMode==='lessons'?lessonSelect():'<label class="field"><span class="sr-only">Topic</span><select id="explore-topic">'+selectOptions(topics,topic,'All topics')+'</select></label><label class="field"><span class="sr-only">Estimated CEFR level</span><select id="explore-level">'+selectOptions(levels,level,'All levels')+'</select></label><label class="check"><input type="checkbox" id="explore-e8" '+(e8?'checked':'')+'> E8 focus</label>'+(exploreMode==='cards'?'<label class="check"><input type="checkbox" id="explore-visual" '+(visualOnly?'checked':'')+'> With images</label>':''))+'</div><div id="explore-results"></div>';}
function renderExploreResults(){const mount=document.getElementById('explore-results');if(!mount)return;let list,html,label;
 if(exploreMode==='cards'){list=cards.filter(c=>C.cardMatches(c,{query:search,topic,level,e8})&&(!visualOnly||!!visuals[c.id]));html=list.slice(0,exploreLimit).map(vocabCard).join('');label='vocabulary cards';}
 else if(exploreMode==='lessons'){list=posts.filter(p=>(!lessonCategory||p.category===lessonCategory)&&lessonMatches(p,search));html=list.slice(0,exploreLimit).map(lessonCard).join('');label='lessons';}
 else{list=quizzes.filter(q=>q.entryIds.some(id=>C.cardMatches(byCard[id],{query:search,topic,level,e8}))||((!topic&&!level&&!e8)&&C.norm(q.stem+' '+q.options.map(o=>o.text).join(' ')).includes(C.norm(search))));html=list.slice(0,exploreLimit).map(quizCard).join('');label='challenges';}
 mount.innerHTML='<div class="result-heading" role="status">'+list.length+' '+label+(list.length>exploreLimit?' · showing '+exploreLimit:'')+'</div>'+(list.length?'<div class="feed-list">'+html+'</div>'+(list.length>exploreLimit?action('explore-more','Show more results','','btn more'):''):'<div class="empty"><h2>No results</h2><p>Try a different word or reset the filters.</p>'+action('reset-search','Reset filters')+'</div>');observeCards();}
function savedHTML(){const list=cards.filter(c=>pstate(c.id).saved);return pageHead('Saved vocabulary',list.length+' saved '+(list.length===1?'card':'cards')+' · your personal collection')+(list.length?'<div class="feed-list">'+list.map(vocabCard).join('')+'</div>':'<div class="empty"><h2>No saved words yet</h2><p>Tap the star on any vocabulary card to save it here.</p>'+action('nav','Explore vocabulary','data-view="explore"','btn primary')+'</div>');}
function reviewHTML(){const s=progress();let list,body;if(reviewMode==='missed'){list=quizzes.filter(q=>state.quizzes[q.id]?.lastCorrect===false);body=list.map(quizCard).join('');}else{list=cards.filter(c=>reviewMode==='due'?C.due(pstate(c.id)):reviewMode==='learning'?pstate(c.id).knowledge==='learning':pstate(c.id).knowledge==='known');body=list.map(vocabCard).join('');}
 return pageHead('Your review','Revisit tricky vocabulary at your own pace.')+'<div class="stats-grid"><div class="statbox"><strong>'+s.known+'</strong><span>Known words</span></div><div class="statbox"><strong>'+s.reviewDue+'</strong><span>Due today</span></div><div class="statbox"><strong>'+(s.accuracy===null?'—':s.accuracy+'%')+'</strong><span>Quiz accuracy</span></div></div><div class="controlbar">'+segment([['due','Due'],['learning','Practice'],['known','Known'],['missed','Missed quizzes']],reviewMode,'review-mode')+'</div><div class="result-heading">'+list.length+' '+(reviewMode==='missed'?'challenges':'cards')+'</div>'+(list.length?'<div class="feed-list">'+body+'</div>':'<div class="empty"><h2>'+(reviewMode==='due'?'All caught up!':'Nothing here yet')+'</h2><p>'+(reviewMode==='missed'?'Incorrect quiz attempts will appear here.':'Mark words for practice or answer quizzes to build your review queue.')+'</p>'+action('nav','Browse feed','data-view="feed"','btn primary')+'</div>');}
function swipeHTML(){const c=browseDeck[swipeIndex],k=pstate(c.id).knowledge,reverse=swipeDirection==='pl-en';return pageHead('Swipe & learn','Swipe up or down for another card. Left = practise, right = known.')+'<div class="swipe-header">'+segment([['en-pl','EN → PL'],['pl-en','PL → EN']],swipeDirection,'swipe-direction')+'<span class="swipe-count">'+(swipeIndex+1)+' / '+cards.length+'</span>'+action('reshuffle','↻ Shuffle','aria-label="Shuffle vocabulary"','btn shuffle-btn')+'</div><article class="card deck" data-card="'+c.id+'"><div class="card-head">'+cardTags(c)+bookmark(c)+'</div><div class="gesture-zone" id="gesture-zone" tabindex="0" aria-label="Swipe card; arrow keys navigate and classify; Enter reveals translation"><div class="label">'+(reverse?'Polish prompt':'English prompt')+'</div><h2 class="english" '+(reverse?'lang="pl"':'')+'>'+esc(reverse?c.polish.join(' · '):c.english)+'</h2>'+(swipeReveal?'<div class="translation-row"><p class="translation" '+(!reverse?'lang="pl"':'')+'>'+esc(reverse?c.english:c.polish.join(' · '))+'</p>'+action('swipe-reveal','Hide','aria-expanded="true"','text-action')+'</div>':action('swipe-reveal','Reveal '+(reverse?'English':'Polish'),'aria-expanded="false"','reveal-box'))+'<p class="swipe-hint">↑ Next · ↓ Previous · ← Practice · → Known</p></div>'+(swipeReveal?'<div class="deck-body">'+(c.definitionEn?'<p class="definition">'+esc(c.definitionEn)+'</p><br>':'')+vocabImage(c,true)+pairs(c,true)+'</div>':'')+'</article><div class="deck-actions">'+action('swipe-mark','↺  Needs practice','data-value="learning"','btn practice'+(k==='learning'?' active':''))+action('swipe-mark','✓  I know this','data-value="known"','btn known'+(k==='known'?' active':''))+'</div><div class="deck-nav">'+action('swipe-move','Previous','data-value="previous"'+attrs('disabled',swipeIndex===0))+'<span class="swipe-count">'+(swipeIndex+1)+' of '+cards.length+'</span>'+action('swipe-move','Next card','data-value="next"'+attrs('disabled',swipeIndex===cards.length-1))+'</div><p class="small muted">Click Reveal or tap the card to check your translation. Keyboard: arrow keys and Enter.</p>';}
function settingsHTML(){const s=progress();return pageHead('Settings','Your learning preferences.')+'<section class="card settings-card"><h2>School profile</h2><p class="profile-address">'+esc(profile)+'</p><p>This is an unverified local school-email profile. Your address and progress stay in this browser.</p><div class="settings-row"><span>Switch or leave this profile</span>'+action('sign-out','Sign out','','btn')+'</div></section><section class="card settings-card"><h2>Translation display</h2><p>Choose whether Polish meanings are visible in Feed and Explore by default. Swipe mode always starts as a recall card.</p><div class="settings-row"><span>Show Polish meanings</span>'+polishToggle()+'</div><div class="settings-row"><span>Show vocabulary images</span>'+action('toggle-images',state.settings.showImages===false?'Show images':'Hide images','aria-pressed="'+(state.settings.showImages!==false)+'"','btn')+'</div></section><section class="card settings-card"><h2>Local progress</h2><p>'+s.seen+' cards seen · '+s.saved+' saved · '+s.attempts+' quiz attempts.</p><p>Progress is stored in this browser on this device, not sent anywhere. Clearing browser data or moving to a different file/path may reset it.</p><div class="settings-row"><span>Download a progress copy</span>'+action('export-progress','Export JSON')+'</div><div class="settings-row"><span>Restore a backup (replaces this profile’s history)</span>'+action('import-progress','Import JSON')+'<input type="file" id="progress-file" accept=".json,application/json" hidden></div><div class="settings-row"><span>Remove saved words and practice history</span>'+action('reset-progress','Reset progress','','btn danger-btn')+'</div></section><section class="card settings-card"><h2>School pilot</h2><p>This build contains '+cards.length+' vocabulary cards and '+quizzes.length+' text-only vocabulary questions and '+posts.length+' lesson posts. CEFR estimates and E8 tags are provisional; feedback is welcome. No online accounts, ads, analytics or audio challenges.</p></section><section class="card settings-card"><h2>Install on your phone</h2><p>Android: use the browser Install app menu if available. iPhone: use Safari Share → Add to Home Screen. Open the app online first to prepare offline access.</p></section>';}
function normalizeView(v){return ['feed','swipe','explore','review','saved','settings'].includes(v)?v:'feed';}
function navigate(v,{history=true,focus=true}={}){if(!profile)return;view=normalizeView(v);if(history&&location.hash!=='#'+view)location.hash=view;render(false);if(focus){window.scrollTo(0,0);main.focus({preventScroll:true});} }
function render(preserve=true){if(!profile)return;const y=window.scrollY,active=document.activeElement,focusKey=active?.dataset?.action?{action:active.dataset.action,id:active.dataset.id,value:active.dataset.value,view:active.dataset.view}:null;
 if(observer)observer.disconnect();if(moreObserver)moreObserver.disconnect();
 updateNav();viewEl.innerHTML=(!storageOk?'<div class="storage-warning" role="status">Browser storage is unavailable. Progress may not survive a reload.</div>':'')+({feed:feedHTML,explore:exploreHTML,saved:savedHTML,review:reviewHTML,swipe:swipeHTML,settings:settingsHTML}[view]());
 if(view==='feed')renderFeedResults();else if(view==='explore')renderExploreResults();else{observeCards();if(view==='swipe'){bindGestures();markSeen(browseDeck[swipeIndex].id);}}
 updateProgress();if(preserve){window.scrollTo(0,y);if(focusKey){const b=[...viewEl.querySelectorAll('[data-action]')].find(x=>x.dataset.action===focusKey.action&&x.dataset.id===focusKey.id&&x.dataset.value===focusKey.value&&x.dataset.view===focusKey.view&&!x.disabled);if(b)b.focus({preventScroll:true});}}
}
function markSeen(id){if(!profile)return;const c=pstate(id),today=new Date().toDateString();if(c.lastSeenAt!==null&&new Date(c.lastSeenAt).toDateString()===today)return;state.cards[id]={...c,lastSeenAt:Date.now()};persist();}
function observeCards(){if(observer)observer.disconnect();if(moreObserver)moreObserver.disconnect();if('IntersectionObserver' in window){observer=new IntersectionObserver(entries=>{let changed=false;for(const e of entries)if(e.isIntersecting&&e.intersectionRatio>=.24){markSeen(e.target.dataset.card);observer.unobserve(e.target);changed=true;}if(changed)updateProgress();},{threshold:.24});viewEl.querySelectorAll('[data-card]').forEach(x=>observer.observe(x));if(view==='feed'){const b=viewEl.querySelector('[data-action="load-more"]');if(b){moreObserver=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){moreObserver.disconnect();loadMore();}},{rootMargin:'180px'});moreObserver.observe(b);}}}}
function loadMore(){if(!profile||view!=='feed')return;const x=feedFiltered();if(feedLimit>=x.length)return;const start=feedLimit;feedLimit+=12;const mount=document.getElementById('feed-results'),list=mount.querySelector('.feed-list');list.insertAdjacentHTML('beforeend',x.slice(start,feedLimit).map(postHTML).join(''));const old=mount.querySelector('.more');if(old)old.remove();mount.insertAdjacentHTML('beforeend',x.length>feedLimit?action('load-more','Load more posts ('+(x.length-feedLimit)+' remaining)','','btn more'):'<p class="end-message">You have reached the end of this feed.</p>');observeCards();}
function replaceCard(id){if(view==='saved'&&!pstate(id).saved||view==='review'){render();return;}if(view==='swipe'){render();return;}const old=viewEl.querySelector('[data-card="'+id+'"]');if(old){old.outerHTML=vocabCard(byCard[id]);observeCards();}updateProgress();}
function replaceQuiz(id,feedbackFocus=false){const old=viewEl.querySelector('[data-quiz="'+id+'"]');if(old){old.outerHTML=quizCard(byQuiz[id]);if(feedbackFocus)viewEl.querySelector('[data-feedback="'+id+'"]')?.focus({preventScroll:true});}updateProgress();}
function setKnowledge(id,k,advance=false){undo={kind:'card',id,previous:state.cards[id]?{...state.cards[id]}:null,swipeIndex:view==='swipe'?swipeIndex:null};C.setKnowledge(state,id,k);persist();if(advance){moveSwipe('next');}else replaceCard(id);showToast(k==='known'?'Marked as known':'Added to practice',true);}
function moveSwipe(dir){const next=Math.max(0,Math.min(cards.length-1,swipeIndex+(dir==='next'?1:-1)));if(next!==swipeIndex){swipeIndex=next;swipeReveal=false;}render(false);window.scrollTo(0,0);document.getElementById('gesture-zone')?.focus({preventScroll:true});}
function bindGestures(){const z=document.getElementById('gesture-zone');if(!z)return;gestureState=null;
 z.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('button,input,select,a')||gestureState)return;gestureState={id:e.pointerId,x:e.clientX,y:e.clientY};suppressClick=false;z.classList.add('grabbing');z.setPointerCapture?.(e.pointerId);});
 z.addEventListener('pointercancel',()=>{gestureState=null;z.classList.remove('grabbing');});
 z.addEventListener('pointerup',e=>{if(!gestureState||e.pointerId!==gestureState.id)return;const dx=e.clientX-gestureState.x,dy=e.clientY-gestureState.y,kind=C.gesture(dx,dy);gestureState=null;z.classList.remove('grabbing');if(kind){suppressClick=true;setTimeout(()=>suppressClick=false,350);e.preventDefault();if(kind==='known'||kind==='learning')setKnowledge(browseDeck[swipeIndex].id,kind,true);else moveSwipe(kind);}else if(Math.hypot(dx,dy)>12){suppressClick=true;setTimeout(()=>suppressClick=false,350);}});
 z.addEventListener('click',e=>{if(suppressClick||e.target.closest('button'))return;swipeReveal=!swipeReveal;render();});
 z.addEventListener('keydown',e=>{if(e.target!==z)return;const map={ArrowUp:'next',ArrowDown:'previous',ArrowLeft:'learning',ArrowRight:'known',Enter:'reveal',' ':'reveal'};const k=map[e.key];if(!k)return;e.preventDefault();if(k==='reveal'){swipeReveal=!swipeReveal;render();document.getElementById('gesture-zone')?.focus({preventScroll:true});}else if(k==='known'||k==='learning')setKnowledge(browseDeck[swipeIndex].id,k,true);else moveSwipe(k);});
}
function focusAction(act,id,value){[...viewEl.querySelectorAll('[data-action="'+act+'"]')].find(b=>b.dataset.id===id&&(value===undefined||b.dataset.value===value))?.focus({preventScroll:true});}
const appShell=document.getElementById('app-shell'),profileGate=document.getElementById('profile-gate'),schoolInput=document.getElementById('school-email'),profileError=document.getElementById('profile-error');
function displayProfileError(message=''){
 profileError.textContent=message;profileError.hidden=!message;
 if(message)schoolInput.setAttribute('aria-invalid','true');else schoolInput.removeAttribute('aria-invalid');
}
function resetProfileSession(){
 if(observer)observer.disconnect();if(moreObserver)moreObserver.disconnect();
 clearTimeout(toastTimer);toastEl.hidden=true;undo=null;
 revealed.clear();attempts.clear();gestureState=null;suppressClick=false;
 view='feed';feedMode='all';feedTopic='';feedLimit=12;exploreLimit=60;visualOnly=false;exploreMode='cards';lessonCategory='';search='';topic='';level='';e8=false;reviewMode='due';swipeIndex=0;swipeDirection='en-pl';swipeReveal=false;
 browseDeck=C.shuffle(cards,Math.random);feedPosts=C.mix(browseDeck,quizzes,posts);
}
function showProfileGate(focus=false){
 appShell.hidden=true;profileGate.hidden=false;viewEl.innerHTML='';right.innerHTML='';
 profile=null;state=C.defaultState();profileGeneration++;resetProfileSession();
 schoolInput.value='';displayProfileError();if(focus){window.scrollTo(0,0);profileGate.focus({preventScroll:true});}
}
function openProfile(email,initial=false){
 profile=C.schoolEmail(email);if(!profile)return;
 profileGeneration++;
 if(!initial){resetProfileSession();restoreProfileProgress(profile,true);try{localStorage.setItem(C.PROFILE_KEY,profile);}catch{storageOk=false;}}
 schoolInput.value='';displayProfileError();profileGate.hidden=true;appShell.hidden=false;
 navigate(initial?normalizeView(location.hash.slice(1)):'feed',{history:!initial,focus:!initial});
}
function signOut(){
 try{localStorage.removeItem(C.PROFILE_KEY);}catch{storageOk=false;}
 showProfileGate(true);
}
document.addEventListener('submit',e=>{
 if(e.target.id!=='school-profile-form')return;
 e.preventDefault();
 if(profile)return;
 const email=C.schoolEmail(schoolInput.value);
 if(!email){displayProfileError('Wpisz poprawny szkolny adres e-mail z domeną @live.edja.pl lub @jadwiga.lublin.pl.');schoolInput.focus();return;}
 openProfile(email);
});
document.addEventListener('click',e=>{if(!profile)return;const b=e.target.closest('button[data-action]');if(!b||b.disabled)return;const a=b.dataset.action,id=b.dataset.id,val=b.dataset.value;
 switch(a){
 case 'nav':navigate(b.dataset.view);break;
 case 'sign-out':signOut();break;
 case 'reshuffle':reshuffleVocabulary();break;
 case 'feed-mode':feedMode=val;feedTopic='';lessonCategory='';feedLimit=12;render();break;
 case 'explore-mode':exploreMode=val;lessonCategory='';exploreLimit=60;render();break;
 case 'review-mode':reviewMode=val;render();break;
 case 'toggle-images':state.settings.showImages=state.settings.showImages===false;persist();render();break;
 case 'toggle-polish':state.settings.showPolish=!state.settings.showPolish;revealed.clear();persist();render();break;
 case 'reveal':revealed.set(id,!visible(id));replaceCard(id);focusAction('reveal',id);break;
 case 'bookmark':{const c=pstate(id);undo={kind:'card',id,previous:state.cards[id]?{...c}:null,swipeIndex:null};state.cards[id]={...c,saved:!c.saved};persist();replaceCard(id);showToast(c.saved?'Bookmark removed':'Saved to your vocabulary',true);focusAction('bookmark',id);break;}
 case 'knowledge':setKnowledge(id,val);focusAction('knowledge',id,val);break;
 case 'answer':{const q=byQuiz[id],at=attempt(q);if(at.selected!==null)return;undo=null;toastEl.hidden=true;at.selected=b.dataset.option;const correct=C.recordQuiz(state,q,at.selected);persist();replaceQuiz(id,true);announce(correct?'Correct answer':'Incorrect. Correct answer shown.');break;}
 case 'retry':attempts.delete(id);replaceQuiz(id);viewEl.querySelector('[data-quiz="'+id+'"] .option')?.focus({preventScroll:true});break;
 case 'next-quiz':{const i=quizIds.indexOf(id),next=quizIds[(i+1)%quizIds.length];exploreMode='quizzes';search='';topic='';level='';e8=false;exploreLimit=Math.max(60,i+2);navigate('explore',{focus:false});const el=viewEl.querySelector('[data-quiz="'+next+'"]');const first=el?.querySelector('.option:not(:disabled),button:not(:disabled)');el?.scrollIntoView({block:'start'});first?.focus({preventScroll:true});break;}
 case 'load-more':loadMore();break;
 case 'explore-more':exploreLimit+=60;renderExploreResults();break;
 case 'lesson-reveal':{revealed.set(id,!visible(id));const old=viewEl.querySelector('[data-lesson="'+id+'"]');if(old)old.outerHTML=lessonCard(byPost[id]);focusAction('lesson-reveal',id);break;}
 case 'clear-search':exploreLimit=60;search='';document.getElementById('search').value='';renderExploreResults();document.getElementById('search').focus();break;
 case 'reset-search':search='';topic='';level='';e8=false;visualOnly=false;lessonCategory='';exploreLimit=60;render();document.getElementById('search')?.focus();break;
 case 'swipe-direction':swipeDirection=val;swipeReveal=false;render();break;
 case 'swipe-reveal':swipeReveal=!swipeReveal;render();break;
 case 'swipe-move':moveSwipe(val);break;
 case 'swipe-mark':setKnowledge(browseDeck[swipeIndex].id,val,true);break;
 case 'undo':if(undo){const u=undo;if(u.previous===null)delete state.cards[u.id];else state.cards[u.id]=u.previous;if(u.swipeIndex!==null&&view==='swipe'){swipeIndex=u.swipeIndex;swipeReveal=false;}undo=null;persist();render();showToast('Change undone');}break;
 case 'dismiss-toast':toastEl.hidden=true;undo=null;break;
 case 'reset-progress':if(confirm('Reset all vocabulary bookmarks, learning progress and quiz history for this local profile?')){state=C.defaultState();attempts.clear();revealed.clear();undo=null;persist();render();showToast('Local progress reset');}break;
 case 'import-progress':document.getElementById('progress-file')?.click();break;
 case 'export-progress':{const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='jadwiga-progress.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);break;}
 }
});
document.addEventListener('input',e=>{if(e.target.id==='school-email'){displayProfileError();return;}if(!profile)return;if(e.target.id==='search'){search=e.target.value;exploreLimit=60;renderExploreResults();}});
document.addEventListener('change',async e=>{if(!profile)return;const generation=profileGeneration;switch(e.target.id){case 'progress-file':{const f=e.target.files?.[0];if(!f)break;try{if(f.size>2e6)throw Error('Backup too large');const restored=C.importProgress(JSON.parse(await f.text()),cardIds,quizIds);if(generation!==profileGeneration)return;if(confirm('Replace this local profile’s progress with this backup?')){state=restored;attempts.clear();revealed.clear();undo=null;persist();render();showToast('Progress restored');}}catch{showToast('Invalid progress backup');}e.target.value='';break;}case 'lesson-category':lessonCategory=e.target.value;feedLimit=12;exploreLimit=60;if(view==='feed')renderFeedResults();else renderExploreResults();break;case 'feed-topic':feedTopic=e.target.value;feedLimit=12;renderFeedResults();break;case 'explore-topic':topic=e.target.value;exploreLimit=60;renderExploreResults();break;case 'explore-level':level=e.target.value;exploreLimit=60;renderExploreResults();break;case 'explore-visual':visualOnly=e.target.checked;exploreLimit=60;renderExploreResults();break;case 'explore-e8':e8=e.target.checked;exploreLimit=60;renderExploreResults();break;}});
window.addEventListener('hashchange',()=>{if(!profile)return;const dest=normalizeView(location.hash.slice(1));if(dest!==view)navigate(dest,{history:false});});
window.addEventListener('storage',e=>{if((e.key===C.PROFILE_KEY||e.key===null)&&profile&&C.schoolEmail(e.newValue)!==profile)showProfileGate(true);});
if(profile)openProfile(profile,true);else showProfileGate();
})();
