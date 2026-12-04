// Teste local sem rede: simula o Upstash Redis e o GitHub em memória.
// Uso: node test/smoke.js
process.env.APP_KEY = 'chave-de-teste-123456';
process.env.UPSTASH_REDIS_REST_URL = 'http://redis.mock';
process.env.UPSTASH_REDIS_REST_TOKEN = 'x';
process.env.GEMINI_API_KEY = 'fake';
const db = new Map(), ttl = new Map();
const run = c => {
  const [op, k, ...a] = c; const O = op.toUpperCase();
  const h = () => db.get(k) || (db.set(k, {}), db.get(k));
  if (O === 'GET') return db.has(k) ? db.get(k) : null;
  if (O === 'SET') { if (a.includes('NX') && db.has(k)) return null; db.set(k, a[0]); const i = a.indexOf('EX'); if (i > -1) ttl.set(k, +a[i + 1]); return 'OK'; }
  if (O === 'EXISTS') return db.has(k) ? 1 : 0;
  if (O === 'INCR') { db.set(k, String((+db.get(k) || 0) + 1)); return +db.get(k); }
  if (O === 'EXPIRE') { ttl.set(k, +a[0]); return 1; }
  if (O === 'HSET') { const o = h(); for (let i = 0; i < a.length; i += 2) o[a[i]] = a[i + 1]; return a.length / 2; }
  if (O === 'HGETALL') return Object.entries(db.get(k) || {}).flat();
  if (O === 'HVALS') return Object.values(db.get(k) || {});
  if (O === 'HLEN') return Object.keys(db.get(k) || {}).length;
  if (O === 'HDEL') { const o = db.get(k) || {}; a.forEach(f => delete o[f]); return 1; }
  throw new Error('cmd não suportado ' + O);
};
let ghCalls = 0;
global.fetch = async (url, opt = {}) => {
  const u = String(url), res = (b, s = 200) => ({ ok: s < 400, status: s, json: async () => b });
  if (u.startsWith('http://redis.mock')) {
    const b = JSON.parse(opt.body);
    return u.endsWith('/pipeline') ? res(b.map(c => ({ result: run(c) }))) : res({ result: run(b) });
  }
  if (u.includes('api.github.com') && u.includes('/commits?')) { ghCalls++; return res(global.__commits || []); }
  if (u.includes('api.github.com')) return res({ files: [{ filename: 'a.py', status: 'added', additions: 3, deletions: 0, patch: '+print(1)' }] });
  if (u.includes('generativelanguage')) return res({ candidates: [{ content: { parts: [{ text: '{"pass":true,"score":88,"verdict":"ok","met":["a"],"missing":[],"tips":[]}' }] } }] });
  throw new Error('fetch inesperado ' + u);
};
const handler = require('../api/[action].js');
const call = (action, body, key = process.env.APP_KEY) => new Promise(r => {
  const res = { _h: {}, setHeader() {}, status(c) { this.c = c; return this; }, json(o) { r({ code: this.c, ...o }); } };
  handler({ query: { action }, body, headers: { 'x-app-key': key } }, res);
});
const core = require('../lib/core');
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  ok((await call('status', {}, 'errada')).code === 401, 'rejeita chave errada');
  const today = core.localParts(new Date(), 'Africa/Luanda');
  const m = core.hm2min(today.hm), hm = x => { x = (x + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
  await call('sync', { settings: { start: today.date, tz: 'Africa/Luanda', time: hm(m - 5), check: hm(m + 300), last: hm(m + 400), gh: { user: 'eu', repo: 'daily' } },
    progress: { next: { n: 1, d: 1, topic: 'Python' }, activity: {} } });
  const s = await call('status', {});
  ok(s.redis && s.ai.ok && s.ai.provider === 'gemini', 'status: redis + IA grátis (' + s.ai.provider + '/' + s.ai.model + ')');
  let c = await call('cron', {});
  ok(c.planned.includes('start'), 'cron planeia o lembrete de estudo: ' + JSON.stringify(c.planned));
  ok(Object.keys(db.get(core.K.log(today.date)) || {}).includes('start'), 'flag "start" gravada no HASH do dia');
  const before = ghCalls; c = await call('cron', {});
  ok(c.planned.length === 0 && ghCalls === before, 'segundo ciclo não repete nem chama o GitHub');
  ok(ttl.get(core.K.log(today.date)) === 259200, 'log do dia expira sozinho (TTL 3 dias)');
  await call('subscribe', { subscription: { endpoint: 'https://push.example/abc', keys: {} } });
  ok((await call('status', {})).subs === 1, 'subscrição guardada no HASH');
  global.__commits = [{ sha: 'abcdef1234567', html_url: 'u', commit: { message: 'feat: ex1', committer: { date: new Date().toISOString() } } }];
  const r1 = await call('review', { date: today.date, topic: 't', challenge: 'c', week: 'S1' });
  ok(r1.pass && r1.score === 88 && !r1.cached, 'validação por IA devolve nota');
  const r2 = await call('review', { date: today.date, topic: 't', challenge: 'c', week: 'S1' });
  ok(r2.cached === true, 'repetição vem da cache (0 gasto de quota)');
  ok(db.get(core.K.quota(today.date)) === '1', 'contador diário de IA = 1');
  ok(db.get(core.K.gh(today.date)) === '1', 'commit visto: cron deixa de consultar o GitHub');
})();
