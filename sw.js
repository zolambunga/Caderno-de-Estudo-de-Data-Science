// Service worker: guarda só a "casca" da app (sem dados pessoais). /api/ nunca passa pela cache.
const C='caderno-v6-3-2';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./','./index.html','./manifest.webmanifest','./icon-192.png'])).catch(()=>{}))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url); if(u.origin!==location.origin||u.pathname.startsWith('/api/'))return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(e.request,c))}return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match('./index.html'))));
});
// Push enviado pelo servidor (funciona com o site fechado)
self.addEventListener('push',e=>{
  let d={};try{d=e.data.json()}catch(_){d={title:'Caderno de Dados & IA',body:e.data?e.data.text():''}}
  e.waitUntil(self.registration.showNotification(d.title||'Caderno de Dados & IA',{body:d.body||'',icon:'icon-192.png',badge:'icon-192.png',tag:d.tag||'caderno',renotify:true,data:{url:d.url||'./'}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{for(const c of l){if('focus' in c)return c.focus()}return self.clients.openWindow((e.notification.data&&e.notification.data.url)||'./')}));
});
