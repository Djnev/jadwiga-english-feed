/* Jadwiga English Feed school pilot. Scope-relative offline cache; no network to external services. */
const PREFIX='jadwiga-english-feed:'+new URL(self.registration.scope).pathname+':';
const CACHE=PREFIX+'v1.0.1-school-pilot';
const ROOT=new URL('./',self.registration.scope).href;
const ASSETS=["./","./index.html","./manifest.webmanifest","./icon-192.png","./icon-512.png","./icon-maskable-512.png","./styles.css","./data.js","./core.js","./app.js","./register.js","./assets/brand/jadwiga-school-logo.png","./assets/vocab/accessories.webp","./assets/vocab/appliances.webp","./assets/vocab/arts.webp","./assets/vocab/chores.webp","./assets/vocab/clothes.webp","./assets/vocab/context-achievement-research.webp","./assets/vocab/context-arts.webp","./assets/vocab/context-character.webp","./assets/vocab/context-conversations.webp","./assets/vocab/context-emotions.webp","./assets/vocab/context-law.webp","./assets/vocab/context-life.webp","./assets/vocab/context-patterns-goals.webp","./assets/vocab/context-precision.webp","./assets/vocab/context-relationships-homes.webp","./assets/vocab/context-reporting-life.webp","./assets/vocab/context-social-issues.webp","./assets/vocab/context-travel-advertising.webp","./assets/vocab/context-values-phrasal.webp","./assets/vocab/daily.webp","./assets/vocab/events.webp","./assets/vocab/everyday.webp","./assets/vocab/furniture.webp","./assets/vocab/hobbies.webp","./assets/vocab/homeactions.webp","./assets/vocab/homes.webp","./assets/vocab/personal.webp","./assets/vocab/rooms.webp","./assets/vocab/sciencearts.webp","./assets/vocab/space.webp","./assets/vocab/sports1.webp","./assets/vocab/sports2.webp"].map(f=>new URL(f,ROOT).href);
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url);
 if(req.method!=='GET'||u.origin!==new URL(ROOT).origin||!u.href.startsWith(ROOT))return;
 if(req.mode==='navigate'){
  event.respondWith(caches.open(CACHE).then(c=>c.match(new URL('index.html',ROOT).href)).then(r=>r||fetch(req)));
 }else if(ASSETS.includes(req.url)){
  event.respondWith(caches.open(CACHE).then(c=>c.match(req)).then(r=>r||fetch(req)));
 }
});
