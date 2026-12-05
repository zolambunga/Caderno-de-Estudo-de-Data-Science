'use strict';
const crypto = require('crypto');

/* ---------- Redis (Upstash REST, plano grátis) ---------- */
const rUrl = () => (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').replace(/\/$/, '');
const rTok = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const hasRedis = () => !!(rUrl() && rTok());
const need = () => { if (!hasRedis()) throw new Error('Base de dados não configurada (Upstash Redis). Vê SETUP.md, passo 3.'); };
const headers = () => ({ Authorization: 'Bearer ' + rTok(), 'Content-Type': 'application/json' });

// 1 comando
async function redis(cmd) {
  need();
  const r = await fetch(rUrl(), { method: 'POST', headers: headers(), body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error('Redis: ' + j.error);
  return j.result;
}
// vários comandos num único pedido HTTP (mais rápido; cada comando conta na quota grátis)
async function pipe(cmds) {
  if (!cmds.length) return [];
  need();
  const r = await fetch(rUrl() + '/pipeline', { method: 'POST', headers: headers(), body: JSON.stringify(cmds) });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error('Redis: ' + (j && j.error ? j.error : 'resposta inválida'));
  return j.map(x => { if (x.error) throw new Error('Redis: ' + x.error); return x.result; });
}

/* ---------- esquema de chaves (ver DATABASE.md) ---------- */
const P = 'cds:';
const K = {
  settings: P + 'settings',        // STRING json  — horários/GitHub (para o cron)
  progress: P + 'progress',        // STRING json  — próximo dia, atividade por data (para o cron)
  state: P + 'state',              // STRING json  — ESTADO COMPLETO + TELEMETRIA (fonte de verdade)
  rev: P + 'state:rev',            // STRING int   — revisão do estado (controlo de conflitos entre aparelhos)
  sessions: P + 'sessions',        // HASH  sid -> json {exp, ua, at, last}
  pwd: P + 'pwd',                  // STRING       — hash scrypt da palavra-passe definida na app
  fail: h => P + 'fail:' + h,      // STRING contador (TTL 15 min) — tentativas falhadas por IP
  failAll: P + 'fail:all',         // STRING contador (TTL 1 h)    — tentativas falhadas no total
  sum: id => P + 'sum:' + id,      // STRING json  — resumos de IA (w1..w26, final)
  news: d => P + 'news:' + d,      // STRING json                  — Ball Knowledge de cada dia (arquivo permanente)
  newsSeen: P + 'news:seen',       // STRING json                  — links/títulos já mostrados (sobrevive ao reset: não repete notícias)
  newsIndex: P + 'news:index',
  newsLock: P + 'news:lock',
  jobs: d => P + 'jobs:' + d,       // STRING json (TTL 15 d)       — oportunidades recolhidas nesse dia
  jobsLock: P + 'jobs:lock',       // STRING NX (TTL 55 s)
  jobsSeen: P + 'jobs:seen',       // STRING json                  — oportunidades já vistas (marca as novas)       // STRING NX (TTL 55 s)         — só um passo de escrita de cada vez     // STRING json                  — lista de datas com briefing (mais recente primeiro)
  curio: P + 'curio:used',         // STRING json  — curiosidades já mostradas
  subs: P + 'subs',                // HASH  id -> json {sub, at}   — dispositivos com push
  lastCron: P + 'lastcron',        // STRING ts (TTL 1h)
  lock: P + 'lock',                // STRING NX (TTL 60s)
  log: d => P + 'log:' + d,        // HASH  flag -> 1 (TTL 3d)
  gh: d => P + 'gh:' + d,          // STRING 1/0
  ai: h => P + 'ai:' + h,          // STRING json (TTL 7d) — cache de validações por IA
  quota: d => P + 'aiq:' + d,      // STRING contador (TTL 2d) — validações de código hoje
  quota2: d => P + 'aiq2:' + d,    // STRING contador (TTL 2d) — outras chamadas de IA hoje
  aiState: P + 'aistate'           // STRING json (TTL 1d)  — modelos em pausa e modelos descobertos (partilhado entre execuções)
};
const parse = (raw, dflt) => { if (raw == null) return dflt; try { return JSON.parse(raw); } catch (e) { return dflt; } };
const getJSON = async (key, dflt) => parse(await redis(['GET', key]), dflt);
const setJSON = (key, v, ttl) => redis(ttl ? ['SET', key, JSON.stringify(v), 'EX', String(ttl)] : ['SET', key, JSON.stringify(v)]);
const toObj = r => { if (!r) return {}; if (!Array.isArray(r)) return r; const o = {}; for (let i = 0; i < r.length; i += 2) o[r[i]] = r[i + 1]; return o; };
const sha = s => crypto.createHash('sha1').update(String(s)).digest('hex');
const subId = endpoint => sha(endpoint).slice(0, 16);

// Se vinhas da v2 (chaves "caderno:*"), copia uma única vez para o novo esquema.
async function migrateLegacy() {
  const [has, old, oldSubs] = await pipe([['EXISTS', K.settings], ['GET', 'caderno:cfg'], ['GET', 'caderno:subs']]);
  if (has || !old) return false;
  const o = parse(old, {}), cmds = [];
  if (o.settings) cmds.push(['SET', K.settings, JSON.stringify(o.settings)]);
  if (o.progress) cmds.push(['SET', K.progress, JSON.stringify(o.progress)]);
  for (const s of parse(oldSubs, [])) if (s && s.endpoint) cmds.push(['HSET', K.subs, subId(s.endpoint), JSON.stringify({ sub: s, at: Date.now() })]);
  await pipe(cmds);
  return true;
}

/* ---------- chave de máquina (cron, check.js) ---------- */
function machineKey(req) {
  const want = process.env.APP_KEY;
  if (!want || want.length < 12) return false;
  const q = (req.query && req.query.key) || '';
  const got = String(req.headers['x-app-key'] || q || (req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  const a = Buffer.from(got), b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ---------- datas (com fuso horário) ---------- */
function localParts(date, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  const p = Object.fromEntries(f.formatToParts(date).map(x => [x.type, x.value]));
  const hh = p.hour === '24' ? '00' : p.hour;
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${hh}:${p.minute}` };
}
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const addDays = (s, n) => { const d = pd(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diffDays = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
const hm2min = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
function dayRangeUTC(dateStr, tz) {
  const guess = pd(dateStr);
  const lp = localParts(guess, tz);
  const off = (pd(lp.date).getTime() + hm2min(lp.hm) * 60000) - guess.getTime();
  const start = new Date(guess.getTime() - off);
  return { since: start.toISOString(), until: new Date(start.getTime() + 864e5).toISOString() };
}

const json = (res, code, obj) => res.status(code).json(obj);
module.exports = { redis, pipe, hasRedis, K, parse, getJSON, setJSON, toObj, sha, subId, migrateLegacy, machineKey, localParts, addDays, diffDays, hm2min, dayRangeUTC, json };
