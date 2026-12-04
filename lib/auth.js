'use strict';
// Autenticação de utilizador único: palavra-passe (scrypt) -> sessão assinada (HMAC) registada no Redis.
// Uma sessão pode ser revogada a qualquer momento (HDEL), por isso um token roubado deixa de servir.
const crypto = require('crypto');
const { redis, pipe, K, parse, sha } = require('./core');

const SCRYPT = { N: 16384, r: 8, p: 1 };
const DAY = 864e5;
const sessionDays = () => Math.min(90, Math.max(1, parseInt(process.env.SESSION_DAYS, 10) || 30));
const MAX_IP_FAILS = 5, MAX_ALL_FAILS = 20;
const b64u = b => Buffer.from(b).toString('base64url');

function hashPassword(pw, salt = crypto.randomBytes(16)) {
  const h = crypto.scryptSync(String(pw), salt, 32, SCRYPT);
  return `scrypt$${b64u(salt)}$${b64u(h)}`;
}
function verifyHash(pw, stored) {
  const [alg, s, h] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !s || !h) return false;
  const want = Buffer.from(h, 'base64url');
  const got = crypto.scryptSync(String(pw), Buffer.from(s, 'base64url'), want.length, SCRYPT);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
const eqConst = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };

// Ordem: palavra-passe alterada na app (Redis) > APP_PASSWORD_HASH > APP_PASSWORD > APP_KEY (compatibilidade v3)
async function checkPassword(pw) {
  if (!pw) return false;
  const stored = await redis(['GET', K.pwd]);
  if (stored) return verifyHash(pw, stored);
  const e = process.env;
  if (e.APP_PASSWORD_HASH) return verifyHash(pw, e.APP_PASSWORD_HASH);
  if (e.APP_PASSWORD) return eqConst(pw, e.APP_PASSWORD);
  if (e.APP_KEY) return eqConst(pw, e.APP_KEY);
  return false;
}
async function passwordSource() {
  if (await redis(['GET', K.pwd])) return 'app';
  const e = process.env;
  return e.APP_PASSWORD_HASH ? 'hash' : e.APP_PASSWORD ? 'env' : 'app_key';
}

// Força mínima: 12+ caracteres e 3 tipos (minúsculas, maiúsculas, números, símbolos), ou frase de 20+ caracteres.
const COMMON = /^(password|palavra-?passe|senha|qwerty|123456789?|admin|caderno|angola|luanda)[\d\W_]*$/i;
function strength(pw) {
  const s = String(pw || '');
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(s)).length;
  const problems = [];
  if (s.length < 12) problems.push('mínimo de 12 caracteres');
  if (s.length < 20 && kinds < 3) problems.push('mistura pelo menos 3 tipos: minúsculas, maiúsculas, números, símbolos (ou usa uma frase com 20+ caracteres)');
  if (COMMON.test(s) || /(.)\1{3,}/.test(s)) problems.push('evita palavras óbvias e repetições');
  return { ok: !problems.length, problems };
}

/* ---------- tokens ---------- */
function secret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) return process.env.SESSION_SECRET;
  return crypto.createHmac('sha256', String(process.env.APP_KEY || '')).update('cds-session-v1').digest('hex');
}
const sign = (sid, exp) => crypto.createHmac('sha256', secret()).update(sid + '.' + exp).digest('base64url');
function readToken(tok) {
  const [sid, exp, sig] = String(tok || '').split('.');
  if (!sid || !exp || !sig) return null;
  const want = sign(sid, exp), a = Buffer.from(sig), b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Number(exp) < Date.now()) return null;
  return { sid, exp: Number(exp) };
}

async function createSession(req) {
  const sid = b64u(crypto.randomBytes(16)), now = Date.now(), exp = now + sessionDays() * DAY;
  const ua = String(req.headers['user-agent'] || '').slice(0, 140);
  await redis(['HSET', K.sessions, sid, JSON.stringify({ exp, ua, at: now, last: now })]);
  // limpa sessões expiradas e mantém no máximo 12
  const all = {}, raw = await redis(['HGETALL', K.sessions]);
  for (let i = 0; i < (raw || []).length; i += 2) all[raw[i]] = parse(raw[i + 1], {});
  const ids = Object.keys(all).sort((x, y) => (all[x].last || 0) - (all[y].last || 0));
  const drop = ids.filter(id => (all[id].exp || 0) < now);
  const alive = ids.filter(id => !drop.includes(id));
  if (alive.length > 12) drop.push(...alive.slice(0, alive.length - 12));
  if (drop.length) await redis(['HDEL', K.sessions, ...drop]);
  return { token: `${sid}.${exp}.${sign(sid, exp)}`, exp, sid };
}

// Devolve {kind:'session'|'key', sid?} ou null.
async function identify(req, machineKey) {
  const tok = req.headers['x-session'];
  if (tok) {
    const t = readToken(tok);
    if (!t) return null;
    const raw = await redis(['HGET', K.sessions, t.sid]);
    if (!raw) return null;                                   // revogada
    const s = parse(raw, {});
    if ((s.exp || 0) < Date.now()) return null;
    if (Date.now() - (s.last || 0) > 3600e3) {               // "último acesso" com resolução de 1 h (poupa comandos)
      s.last = Date.now();
      redis(['HSET', K.sessions, t.sid, JSON.stringify(s)]).catch(() => {});
    }
    return { kind: 'session', sid: t.sid, exp: t.exp };
  }
  if (machineKey(req)) return { kind: 'key' };
  return null;
}

/* ---------- limitação de tentativas ---------- */
const ipOf = req => String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '').split(',')[0].trim() || 'local';
async function loginGuard(req) {
  const ih = sha(ipOf(req)).slice(0, 12);
  const [a, b, ttlA, ttlB] = await pipe([['GET', K.fail(ih)], ['GET', K.failAll], ['TTL', K.fail(ih)], ['TTL', K.failAll]]);
  if (Number(a) >= MAX_IP_FAILS) return { blocked: true, wait: Math.max(1, Math.ceil(Number(ttlA) / 60)) };
  if (Number(b) >= MAX_ALL_FAILS) return { blocked: true, wait: Math.max(1, Math.ceil(Number(ttlB) / 60)) };
  return { blocked: false, ih, left: MAX_IP_FAILS - (Number(a) || 0) };
}
async function loginFailed(ih) {
  const [a, b] = await pipe([['INCR', K.fail(ih)], ['INCR', K.failAll]]);
  const ex = [];
  if (Number(a) === 1) ex.push(['EXPIRE', K.fail(ih), '900']);   // a janela começa na 1ª falha
  if (Number(b) === 1) ex.push(['EXPIRE', K.failAll, '3600']);
  await pipe(ex);
  await new Promise(r => setTimeout(r, 400));               // atrasa ataques por força bruta
}
const loginOk = ih => redis(['DEL', K.fail(ih)]);

async function listSessions(currentSid) {
  const raw = await redis(['HGETALL', K.sessions]) || [], out = [], now = Date.now();
  for (let i = 0; i < raw.length; i += 2) {
    const s = parse(raw[i + 1], {});
    if ((s.exp || 0) < now) continue;
    out.push({ id: raw[i].slice(0, 6), full: raw[i], ua: s.ua, at: s.at, last: s.last, exp: s.exp, current: raw[i] === currentSid });
  }
  return out.sort((a, b) => b.last - a.last).map(({ full, ...x }) => x);
}

module.exports = { hashPassword, verifyHash, checkPassword, passwordSource, strength, createSession, identify, readToken, loginGuard, loginFailed, loginOk, listSessions, sessionDays };
