/* Rules shared by browser and Node tests. No network or third-party dependencies. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.JadwigaCore=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const QUIZ_TYPES=['same_meaning','translation_en_pl','translation_pl_en','gap_fill'];
const DAY=86400000, INTERVALS=[1,3,7,14,30], RELATIONS=['synonym','paraphrase','contextual','description','abbreviation'];
const text=x=>typeof x==='string'&&x.trim().length>0;
// Temporary local profile rule, NOT identity verification.
const SCHOOL_DOMAINS=Object.freeze(['live.edja.pl','jadwiga.lublin.pl']);
function schoolEmail(value){
 if(typeof value!=='string')return null;
 const email=value.trim().toLowerCase(),parts=email.split('@');
 if(parts.length!==2||!SCHOOL_DOMAINS.includes(parts[1]))return null;
 const local=parts[0];
 if(local.length<1||local.length>64||! /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)||local.startsWith('.')||local.endsWith('.')||local.includes('..'))return null;
 return email;
}
const PROFILE_KEY='jadwiga-english-feed-local-profile-v1';
function profileProgressKey(email){
 const valid=schoolEmail(email);if(!valid)throw Error('A school email is required.');
 return 'jadwiga-english-feed-progress-v1:profile:'+encodeURIComponent(valid);
}
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').replace(/Ł/g,'L').toLowerCase().trim();
function validatePilot(p){
 if(!p||p.distribution!=='public-school-pilot'||p.publicationCleared!==true||!Array.isArray(p.cards)||!Array.isArray(p.quizzes))throw Error('Student release data is missing or not cleared for publication.');
 const cardIds=new Set(), quizIds=new Set(), postIds=new Set();
 for(const c of p.cards){
  if(!text(c.id)||cardIds.has(c.id)||!text(c.english)||!Array.isArray(c.polish)||!c.polish.length||!c.polish.every(text)||!Array.isArray(c.topics)||!c.topics.every(text)||!Array.isArray(c.examples)||!c.examples.every(e=>text(e.en)&&text(e.pl))||!Array.isArray(c.synonyms)||!Array.isArray(c.antonyms))throw Error('Invalid vocabulary card: '+c.id);
  if('sourceIds' in c||'reviewStatus' in c||'publicationCleared' in c)throw Error('Private authoring metadata in student payload.');
  for(const s of c.synonyms)if(!text(s.en)||!text(s.pl)||!RELATIONS.includes(s.relation)||(['contextual','description','abbreviation'].includes(s.relation)&&!text(s.note)))throw Error('Invalid alternative: '+c.id);
  for(const a of c.antonyms)if(!text(a.en)||!text(a.pl))throw Error('Invalid opposite: '+c.id);
  cardIds.add(c.id);
 }
 for(const [id,v] of Object.entries(p.visuals||{})){if(!cardIds.has(id)||!v||!/^[-a-z0-9]+$/.test(v.sheet)||!Number.isInteger(v.cell)||v.cell<0||v.cell>15||!text(v.alt)||(v.caption!==undefined&&!text(v.caption)))throw Error('Invalid vocabulary image: '+id);}
 for(const q of p.quizzes){
  if(!text(q.id)||quizIds.has(q.id)||!QUIZ_TYPES.includes(q.kind)||!text(q.stem)||!text(q.explanation)||!Array.isArray(q.entryIds)||!q.entryIds.length||!q.entryIds.every(id=>cardIds.has(id))||!Array.isArray(q.options)||q.options.length!==3||!q.options.every(o=>text(o.id)&&text(o.text))||new Set(q.options.map(o=>o.id)).size!==3||new Set(q.options.map(o=>norm(o.text))).size!==3||q.options.filter(o=>o.id===q.correctOptionId).length!==1)throw Error('Invalid quiz: '+q.id);
  quizIds.add(q.id);
 }
 for(const e of p.posts||[]){
  if(!text(e.id)||postIds.has(e.id)||cardIds.has(e.id)||quizIds.has(e.id)||!['grammar','trivia','idiom','everyday','dialect'].includes(e.category)||!text(e.title)||!text(e.bodyEn)||!text(e.bodyPl)||!text(e.example?.en)||!text(e.example?.pl)||typeof e.incorrect!=='string'||'reviewStatus' in e||'publicationCleared' in e)throw Error('Invalid lesson post: '+e.id);
  postIds.add(e.id);
 }
 return true;
}
function shuffle(items,random=Math.random){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function defaultState(){return {version:1,settings:{showPolish:true,showImages:true},cards:{},quizzes:{}};}
function safeState(raw,cardIds,quizIds){
 const s=defaultState();if(!raw||raw.version!==1)return s;
 s.settings.showPolish=raw.settings?.showPolish!==false;
 s.settings.showImages=raw.settings?.showImages!==false;
 const int=x=>Number.isSafeInteger(x)&&x>=0?x:0, ts=x=>Number.isFinite(x)&&x>=0?x:null;
 for(const id of cardIds){const c=raw.cards?.[id];if(!c||typeof c!=='object')continue;s.cards[id]={knowledge:['new','learning','known'].includes(c.knowledge)?c.knowledge:'new',saved:c.saved===true,lastSeenAt:ts(c.lastSeenAt),nextReviewAt:ts(c.nextReviewAt),successCount:int(c.successCount),failureCount:int(c.failureCount),streak:int(c.streak),reviewIntervalDays:int(c.reviewIntervalDays)};}
 for(const id of quizIds){const q=raw.quizzes?.[id];if(!q||typeof q!=='object')continue;s.quizzes[id]={attempts:int(q.attempts),correct:int(q.correct),lastCorrect:typeof q.lastCorrect==='boolean'?q.lastCorrect:null,lastAttemptAt:ts(q.lastAttemptAt)};}
 return s;
}
function importProgress(raw,cardIds,quizIds){
 const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 if(!obj(raw)||raw.version!==1||!obj(raw.settings)||!obj(raw.cards)||!obj(raw.quizzes))throw Error('Not a valid Jadwiga progress backup.');
 return safeState(raw,cardIds,quizIds);
}
function emptyCard(){return {knowledge:'new',saved:false,lastSeenAt:null,nextReviewAt:null,successCount:0,failureCount:0,streak:0,reviewIntervalDays:0};}
function cardState(s,id){return s.cards[id]||emptyCard();}
function setKnowledge(s,id,knowledge,now=Date.now()){
 if(!['learning','known','new'].includes(knowledge))throw Error('Invalid knowledge state');
 const c={...cardState(s,id),knowledge,lastSeenAt:now};
 c.nextReviewAt=knowledge==='learning'?now:knowledge==='known'?now+DAY:null;c.reviewIntervalDays=knowledge==='known'?1:0;c.streak=knowledge==='learning'?0:c.streak;s.cards[id]=c;return c;
}
function recordQuiz(s,q,selectedId,now=Date.now()){
 if(!q.options.some(o=>o.id===selectedId))throw Error('Invalid quiz option');
 const correct=selectedId===q.correctOptionId, prev=s.quizzes[q.id]||{attempts:0,correct:0};
 s.quizzes[q.id]={attempts:prev.attempts+1,correct:prev.correct+(correct?1:0),lastCorrect:correct,lastAttemptAt:now};
 for(const id of q.entryIds){const c={...cardState(s,id),lastSeenAt:now};if(correct){c.successCount++;c.streak++;c.reviewIntervalDays=INTERVALS[Math.min(c.streak-1,INTERVALS.length-1)];c.nextReviewAt=now+c.reviewIntervalDays*DAY;if(c.knowledge==='new')c.knowledge='learning';}else{c.failureCount++;c.streak=0;c.reviewIntervalDays=0;c.nextReviewAt=now;c.knowledge='learning';}s.cards[id]=c;}
 return correct;
}
function due(c,now=Date.now()){return c.nextReviewAt!==null&&c.nextReviewAt<=now;}
function stats(s,cardIds,quizIds,now=Date.now()){
 let known=0,learning=0,saved=0,seen=0,today=0,reviewDue=0,attempts=0,correct=0,answered=0;
 const todayKey=new Date(now).toDateString();
 for(const id of cardIds){const c=cardState(s,id);if(c.knowledge==='known')known++;if(c.knowledge==='learning')learning++;if(c.saved)saved++;if(c.lastSeenAt!==null){seen++;if(new Date(c.lastSeenAt).toDateString()===todayKey)today++;}if(due(c,now))reviewDue++;}
 for(const id of quizIds){const q=s.quizzes[id];if(q?.attempts){answered++;attempts+=q.attempts;correct+=q.correct;}}
 return {known,learning,saved,seen,today,reviewDue,attempts,correct,answered,accuracy:attempts?Math.round(correct/attempts*100):null};
}
function searchable(c){return norm([c.english,...c.polish,c.definitionEn,...c.topics,...c.synonyms.flatMap(s=>[s.en,s.pl]),...c.antonyms.flatMap(s=>[s.en,s.pl])].join(' '));}
function cardMatches(c,filters={}){return (!filters.query||searchable(c).includes(norm(filters.query)))&&(!filters.topic||c.topics.includes(filters.topic))&&(!filters.level||c.cefr===filters.level)&&(!filters.e8||c.e8Relevant===true);}
function gesture(dx,dy,threshold=55){const x=Math.abs(dx),y=Math.abs(dy);if(x<threshold&&y<threshold)return null;if(x>y*1.25&&x>=threshold)return dx>0?'known':'learning';if(y>x*1.25&&y>=threshold)return dy<0?'next':'previous';return null;}
function mix(cards,quizzes,posts=[]){
 const result=[], queue=quizzes.slice(8).concat(quizzes.slice(0,8));let j=0,k=0;
 const quizStep=cards.length/Math.max(1,queue.length),postStep=cards.length/Math.max(1,posts.length);
 for(let i=0;i<cards.length;i++){
  result.push({kind:'card',id:cards[i].id});
  while(j<queue.length&&(i+1>=2+j*quizStep||i===cards.length-1))result.push({kind:'quiz',id:queue[j++].id});
  while(k<posts.length&&(i+1>=3+k*postStep||i===cards.length-1))result.push({kind:'post',id:posts[k++].id});
 }
 while(j<queue.length)result.push({kind:'quiz',id:queue[j++].id});
 while(k<posts.length)result.push({kind:'post',id:posts[k++].id});
 return result;
}
return {DAY,RELATIONS,QUIZ_TYPES,SCHOOL_DOMAINS,PROFILE_KEY,schoolEmail,profileProgressKey,norm,validatePilot,shuffle,defaultState,safeState,importProgress,emptyCard,cardState,setKnowledge,recordQuiz,due,stats,searchable,cardMatches,gesture,mix};
});
