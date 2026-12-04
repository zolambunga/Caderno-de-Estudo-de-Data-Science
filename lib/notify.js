'use strict';
let wp;
function lib() {
  if (!wp) {
    wp = require('web-push');
    wp.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  }
  return wp;
}
const hasVapid = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
// Envia a todos os dispositivos. Devolve quantos receberam e quais endpoints morreram (404/410).
async function sendAll(subs, payload) {
  if (!hasVapid()) throw new Error('Push não configurado (faltam as chaves VAPID).');
  const w = lib(), dead = [];
  let sent = 0;
  for (const s of subs) {
    try { await w.sendNotification(s, JSON.stringify(payload), { TTL: 3600, urgency: 'high' }); sent++; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) dead.push(s.endpoint); }
  }
  return { sent, dead };
}
module.exports = { sendAll, hasVapid };
