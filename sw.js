const V='prumo-6',IMG='prumo-img',DB='https://prumo-estudos-d3703-default-rtdb.firebaseio.com';
const F=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','icon-180.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>Promise.allSettled(F.map(u=>c.add(new Request(u,{cache:'reload'}))))));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('prumo-')&&x!==V&&x!==IMG).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin||u.pathname.endsWith('version.json'))return;
  if(u.pathname.includes('/img/')){e.respondWith(caches.open(IMG).then(c=>c.match(r).then(x=>x||fetch(r).then(y=>{if(y.ok)c.put(r,y.clone());return y}))));return}
  const nav=r.mode==='navigate',save=x=>{if(x.ok){const y=x.clone();e.waitUntil(caches.open(V).then(c=>c.put(nav?'index.html':r,y)))}return x};
  const net=fetch(nav?new Request(r.url,{cache:'no-store'}):r).then(save),old=()=>caches.match(nav?'index.html':r);
  // internet lenta ou ausente: abre a cópia salva
  e.respondWith(nav?Promise.race([net,new Promise(k=>setTimeout(k,3500))]).then(async x=>x||await old()||net).catch(async()=>await old()||Response.error()):net.catch(async()=>await old()||Response.error()));
});
self.addEventListener('push',e=>{
  let d={};try{d=e.data.json()}catch{}
  if(d.badge!==undefined&&navigator.setAppBadge)(+d.badge?navigator.setAppBadge(+d.badge):navigator.clearAppBadge()).catch(()=>{});
  const o={body:d.body||'',icon:'icon-192.png',badge:'icon-192.png',tag:d.tag||'prumo',renotify:true,data:d};
  if(d.id)o.actions=[{action:'done',title:'Feito'},{action:'snooze',title:'Adiar 1 dia'}];
  e.waitUntil(self.registration.showNotification(d.title||'Prumo',o));
});
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
self.addEventListener('notificationclick',e=>{
  const d=e.notification.data||{};e.notification.close();
  if(e.action&&d.id&&d.user&&DB){
    const n=new Date(),t=new Date((d.date||iso(n))+'T12:00:00');t.setDate(t.getDate()+1);
    const b=e.action==='done'?{done:1,pts:+d.pts||0,dd:iso(n),da:Date.now(),u:Date.now()}:{date:iso(t),u:Date.now()};
    e.waitUntil(fetch(`${DB}/u/${encodeURIComponent(d.user)}/tasks/${encodeURIComponent(d.id)}.json`,{method:'PATCH',body:JSON.stringify(b)}));return;
  }
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{const c=l.find(w=>w.url.startsWith(self.registration.scope));return c?c.focus():self.clients.openWindow('./')}));
});
