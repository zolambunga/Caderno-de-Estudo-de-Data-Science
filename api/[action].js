'use strict';
const core = require('../lib/core');
const auth = require('../lib/auth');
const gh = require('../lib/github');
const ai = require('../lib/ai');
const { review } = require('../lib/review');
const push = require('../lib/notify');
const insights = require('../lib/insights');
const news = require('../lib/news');
const content = require('../lib/content');
const { planTick } = require('../lib/plan');
const { K, redis, pipe, getJSON, setJSON, toObj, sha, subId, json, parse } = core;

const AI_LIMIT = () => Math.max(1, parseInt(process.env.AI_DAILY_LIMIT, 10) || 50);        // validações de código
const AI_EXTRA = () => Math.max(1, parseInt(process.env.AI_EXTRA_LIMIT, 10) || 150);        // resumos, mentor, partilha, notícias
const MAX_STATE = 900000;
const VERSION = require('../package.json').version;
const tryParse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const loadSubs = async () => ((await redis(['HVALS', K.subs])) || []).map(v => { const o = tryParse(v); return o && o.sub; }).filter(Boolean);
const dropDead = dead => dead.length ? redis(['HDEL', K.subs, ...dead.map(subId)]) : null;
const DAY3 = '259200';
const err = (code, msg, extra) => Object.assign(new Error(msg), { code, extra });

async function loadState() {
  const [raw, rev, rs] = await pipe([['GET', K.state], ['GET', K.rev], ['GET', K.settings]]);
  return { data: parse(raw, null), rev: Number(rev) || 0, settings: parse(rs, {}) };
}
const todayIn = tz => core.localParts(new Date(), tz || 'Africa/Luanda').date;
async function aiBudget(n = 1) {
  if (!ai.info().ok) throw err(503, 'IA não configurada: define GEMINI_API_KEY e GROQ_API_KEY na Vercel (grátis). Vê SETUP.md, passo 5.');
  const d = todayIn();
  const [used] = await pipe([['INCRBY', K.quota2(d), String(n)], ['EXPIRE', K.quota2(d), '172800']]);
  if (Number(used) > AI_EXTRA()) throw err(429, `Limite diário de ${AI_EXTRA()} pedidos de IA atingido (protege a quota grátis). Amanhã há mais.`);
}
async function statusInfo(who) {
  let subs = 0, lastCron = 0, pwd = '';
  if (core.hasRedis()) {
    await core.migrateLegacy().catch(() => {});
    const [n, last] = await pipe([['HLEN', K.subs], ['GET', K.lastCron]]);
    subs = Number(n) || 0; lastCron = Number(last) || 0;
    pwd = await auth.passwordSource().catch(() => '');
  }
  return { version: VERSION, contentVersion: content.version, redis: core.hasRedis(), vapid: push.hasVapid(), vapidPublic: process.env.VAPID_PUBLIC_KEY || '', ai: ai.info(), githubToken: !!process.env.GITHUB_TOKEN,
    subs, lastCron, now: Date.now(), pwdSource: pwd, sessionExp: who && who.exp || null, aiLimits: { review: AI_LIMIT(), extra: AI_EXTRA() } };
}

/* ============================ ações ============================ */
const A = {};

/* ---- entrar (única ação sem sessão) ---- */
A.login = async (req, body) => {
  const g = await auth.loginGuard(req);
  if (g.blocked) throw err(429, `Demasiadas tentativas falhadas. Tenta de novo daqui a ${g.wait} min.`);
  if (!(await auth.checkPassword(String(body.password || '')))) {
    await auth.loginFailed(g.ih);
    throw err(401, `Palavra-passe errada.${g.left - 1 <= 2 ? ` Restam ${Math.max(0, g.left - 1)} tentativa(s) antes de um bloqueio de 15 min.` : ''}`);
  }
  await auth.loginOk(g.ih);
  const s = await auth.createSession(req);
  return { ok: true, token: s.token, exp: s.exp };
};
A.logout = async (req, body, who) => { if (who.sid) await redis(['HDEL', K.sessions, who.sid]); return { ok: true }; };
A['logout-all'] = async () => { await redis(['DEL', K.sessions]); return { ok: true }; };
A.sessions = async (req, body, who) => ({ ok: true, sessions: await auth.listSessions(who.sid) });
A.password = async (req, body, who) => {
  if (!(await auth.checkPassword(String(body.current || '')))) throw err(401, 'A palavra-passe atual está errada.');
  const s = auth.strength(body.next);
  if (!s.ok) throw err(400, 'Palavra-passe fraca: ' + s.problems.join('; ') + '.');
  await pipe([['SET', K.pwd, auth.hashPassword(body.next)], ['DEL', K.sessions]]);      // termina TODAS as sessões
  const ns = await auth.createSession(req);
  return { ok: true, token: ns.token, exp: ns.exp };
};

/* ---- estado ---- */
A.status = async (req, body, who) => statusInfo(who);
A.bootstrap = async (req, body, who) => {
  const st = await loadState();
  return { ok: true, version: content.version, content: body.v === content.version ? null : content.payload,
    state: { rev: st.rev, data: st.data }, status: await statusInfo(who) };
};
A.state = async () => { const st = await loadState(); return { ok: true, rev: st.rev, data: st.data }; };
A.save = async (req, body) => {
  if (!body.data || typeof body.data !== 'object') throw err(400, 'Estado inválido.');
  const raw = JSON.stringify(body.data);
  if (raw.length > MAX_STATE) throw err(413, 'O estado ultrapassa 900 KB. Exporta uma cópia e contacta o suporte do projeto.');
  const cur = Number(await redis(['GET', K.rev])) || 0;
  if (Number(body.base) !== cur) {                                    // outro aparelho gravou entretanto: o cliente funde e repete
    const st = await loadState();
    throw err(409, 'Conflito de versões.', { rev: st.rev, data: st.data });
  }
  const rev = cur + 1, cmds = [['SET', K.state, raw], ['SET', K.rev, String(rev)]];
  if (body.settings) cmds.push(['SET', K.settings, JSON.stringify(body.settings)]);
  if (body.progress) cmds.push(['SET', K.progress, JSON.stringify(body.progress)]);
  await pipe(cmds);
  return { ok: true, rev };
};
A.export = async () => {
  const st = await loadState(), ids = [...content.plan.weeks.map(w => 'w' + w.n), 'final'];
  const sums = await pipe(ids.map(id => ['GET', K.sum(id)]));
  const summaries = {}; ids.forEach((id, i) => { const v = parse(sums[i], null); if (v) summaries[id] = v; });
  return { ok: true, format: 'caderno-ds-export-v4', exportedAt: new Date().toISOString(), rev: st.rev, state: st.data, settings: st.settings, summaries };
};
A.reset = async (req, body) => {
  if (String(body.confirm || '') !== 'APAGAR') throw err(400, 'Escreve APAGAR para confirmar.');
  if (!(await auth.checkPassword(String(body.password || '')))) throw err(401, 'Palavra-passe errada. Nada foi apagado.');
  // 1) o que a IA já mostrou passa para a "memória de vistos", para o recomeço trazer notícias e curiosidades novas
  const idx = await getJSON(K.newsIndex, []);
  const days = idx.length ? (await pipe(idx.map(d => ['GET', K.news(d)]))).map(x => parse(x, null)).filter(Boolean) : [];
  const seen = new Set(await getJSON(K.newsSeen, []));
  days.forEach(dy => (dy.items || []).forEach(it => { seen.add(it.link); seen.add(news.norm(it.original || it.title)); }));
  // 2) apaga tudo: progresso, resumos, briefings, caches e contadores da IA
  const aiKeys = [];
  let cur = '0';
  do { const r = await redis(['SCAN', cur, 'MATCH', 'cds:ai*', 'COUNT', '500']); cur = String(r[0]); aiKeys.push(...(r[1] || [])); } while (cur !== '0' && aiKeys.length < 20000);
  const keys = [K.state, K.rev, K.settings, K.progress, K.newsIndex, K.sum('final'), ...content.plan.weeks.map(w => K.sum('w' + w.n)), ...idx.map(d => K.news(d)), ...aiKeys];
  for (let i = 0; i < keys.length; i += 200) await redis(['DEL', ...keys.slice(i, i + 200)]);
  await redis(['SET', K.newsSeen, JSON.stringify([...seen].slice(-4000))]);
  ai._cooldown.clear();
  return { ok: true, deleted: keys.length };
};

/* ---- push ---- */
A.subscribe = async (req, body) => {
  if (body.remove) await redis(['HDEL', K.subs, subId(body.remove)]);
  else if (body.subscription && body.subscription.endpoint) {
    await redis(['HSET', K.subs, subId(body.subscription.endpoint), JSON.stringify({ sub: body.subscription, at: Date.now() })]);
    const all = toObj(await redis(['HGETALL', K.subs]));
    const ids = Object.keys(all).sort((a, b) => ((tryParse(all[a]) || {}).at || 0) - ((tryParse(all[b]) || {}).at || 0));
    if (ids.length > 5) await redis(['HDEL', K.subs, ...ids.slice(0, ids.length - 5)]);
  } else throw err(400, 'Subscrição inválida.');
  return { ok: true, subs: Number(await redis(['HLEN', K.subs])) || 0 };
};
A.testpush = async () => {
  const subs = await loadSubs();
  if (!subs.length) throw err(400, 'Ainda não há nenhum telemóvel subscrito.');
  const r = await push.sendAll(subs, { title: '✅ Lembretes ativos', body: 'Se estás a ler isto no telemóvel, o servidor consegue chegar-te sem abrires o site.', tag: 'test' });
  await dropDead(r.dead);
  return { ok: true, sent: r.sent };
};

/* ---- commits + validação por IA ---- */
async function commitsFor(body) {
  const st = await getJSON(K.settings, {});
  const user = body.user || (st.gh && st.gh.user), repo = body.repo || (st.gh && st.gh.repo);
  const tz = body.tz || st.tz || 'Africa/Luanda';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date || '') ? body.date : todayIn(tz);
  const r = await gh.commitsOfDay({ user, repo, date, tz });
  if (r.commits.length) await redis(['SET', K.gh(date), '1', 'EX', DAY3]);
  return { r, date, base: { ok: true, date, repo: `${r.owner}/${r.name}`, count: r.commits.length, commits: r.commits.slice(0, 5) } };
}
A.verify = async (req, body) => (await commitsFor(body)).base;
A.review = async (req, body) => {
  const { r, date, base } = await commitsFor(body);
  if (!r.commits.length) return { ...base, pass: false, score: 0, verdict: 'Não há commits hoje neste repositório. Faz o exercício e o commit antes de validar.', met: [], missing: ['Nenhum commit encontrado hoje'], tips: [] };
  if (!ai.info().ok) throw err(503, 'IA não configurada no servidor: podes concluir o dia como "verificado".', { aiDown: true });
  const input = { topic: String(body.topic || '').slice(0, 300), challenge: String(body.challenge || '').slice(0, 800), week: String(body.week || '').slice(0, 200) };
  const patches = await gh.patchesFor(r.owner, r.name, r.commits);
  const hash = sha(JSON.stringify([input.topic, input.challenge, patches]));
  const cached = await getJSON(K.ai(hash), null);
  if (cached) return { ...base, ...cached, cached: true };
  const [used] = await pipe([['INCR', K.quota(date)], ['EXPIRE', K.quota(date), '172800']]);
  if (Number(used) > AI_LIMIT()) throw err(429, `Já fizeste ${AI_LIMIT()} validações hoje (limite que protege a quota grátis). Podes concluir o dia como "verificado".`, { aiDown: true });
  let rv;
  try { rv = await review({ ...input, patches, commits: r.commits }); }
  catch (e) { throw err(e.status === 429 ? 429 : 503, e.message, { aiDown: true }); }
  await setJSON(K.ai(hash), rv, 604800);
  return { ...base, ...rv };
};

/* ---- IA sobre a telemetria ---- */
A.weekly = async (req, body) => {
  const n = Math.round(Number(body.n));
  if (!(n >= 1 && n <= 26)) throw err(400, 'Semana inválida.');
  const st = await loadState();
  if (!st.data) throw err(400, 'Ainda não há dados guardados no servidor.');
  const today = todayIn(st.data.tz);
  const { weekDigest } = require('../lib/telemetry');
  const hash = sha(JSON.stringify(weekDigest(st.data, n, today).dias));
  const prev = await getJSON(K.sum('w' + n), null);
  if (prev && !body.force && prev.hash === hash) return { ok: true, summary: prev.data, at: prev.at, cached: true };
  await aiBudget();
  const s = await insights.weekly(st.data, n, today);
  delete s.digest;
  await setJSON(K.sum('w' + n), { hash, at: Date.now(), data: s });
  return { ok: true, summary: s, at: Date.now() };
};
A.summaries = async () => {
  const ids = content.plan.weeks.map(w => 'w' + w.n).concat('final');
  const vals = await pipe(ids.map(id => ['GET', K.sum(id)]));
  const out = {}; ids.forEach((id, i) => { const v = parse(vals[i], null); if (v) out[id] = { at: v.at, titulo: v.data && (v.data.titulo || (v.data.conquista && v.data.conquista.nome)) }; });
  return { ok: true, summaries: out };
};
A.final = async (req, body) => {
  const st = await loadState();
  if (!st.data) throw err(400, 'Ainda não há dados guardados no servidor.');
  const done = content.ALL.filter(x => st.data.days && st.data.days[x.key] && st.data.days[x.key].done).length;
  if (done < content.ALL.length) throw err(400, `O balanço final abre quando concluíres todos os ${content.ALL.length} dias (tens ${done}).`);
  const prev = await getJSON(K.sum('final'), null);
  if (prev && !body.force) return { ok: true, report: prev.data, at: prev.at, cached: true };
  await aiBudget();
  const rep = await insights.finalReport(st.data, todayIn(st.data.tz));
  await setJSON(K.sum('final'), { at: Date.now(), data: rep });
  return { ok: true, report: rep, at: Date.now() };
};
A.sharetext = async (req, body) => {
  const st = await loadState();
  if (!st.data) throw err(400, 'Ainda não há dados guardados no servidor.');
  let useAI = true;
  try { await aiBudget(); } catch (e) { useAI = false; }          // sem quota: texto determinístico, a partilha nunca falha
  return { ok: true, ...(await insights.shareText(st.data, todayIn(st.data.tz), String(body.kind || 'progress'), body.ctx, useAI)) };
};
A.mentor = async (req, body) => {
  const n = Math.round(Number(body.n)), d = Math.round(Number(body.d));
  if (!(n >= 1 && n <= 26 && d >= 1 && d <= 6)) throw err(400, 'Dia inválido.');
  const st = await loadState();
  await aiBudget();
  if (body.mode === 'grade') {
    if (String(body.a || '').trim().length < 40) throw err(400, 'Responde com pelo menos 2 ou 3 frases: um entrevistador quer ouvir o teu raciocínio.');
    return { ok: true, grade: await insights.mentorGrade(st.data || {}, n, d, body.q, body.a) };
  }
  return { ok: true, ask: await insights.mentorAsk(st.data || {}, n, d) };
};
// Ball Knowledge em passos curtos: "news" devolve logo o briefing (com excertos) e "newsstep" escreve 1 parte de cada vez.
// Assim nenhum pedido se aproxima do limite de 60 s da Vercel (o antigo "Erro 504").
const LIMIT_MS = 50000;
A.news = async (req, body) => {
  const t0 = Date.now(), st = await getJSON(K.settings, {}), today = todayIn(st.tz);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date || '') ? body.date : today;
  const cached = await getJSON(K.news(date), null);
  const archive = async () => getJSON(K.newsIndex, []);
  if (date !== today) {
    if (!cached) throw err(404, 'Não há briefing guardado para esse dia.');
    return { ok: true, date, ...cached, cached: true, archive: await archive() };
  }
  const stale = cached && (cached.fmt !== 3 || (!cached.pending && !cached.ai && Date.now() - cached.at > 30 * 60e3));   // versão antiga ou feito sem IA
  if (cached && !stale && !(body.force && Date.now() - cached.at > 2 * 3600e3)) return { ok: true, date, ...cached, cached: true, archive: await archive() };
  const n = await startNews(today, cached, t0);
  return { ok: true, date: today, ...n, archive: await archive() };
};
A.newsstep = async (req, body) => {
  const t0 = Date.now(), st = await getJSON(K.settings, {}), today = todayIn(st.tz);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date || '') ? body.date : today;
  const doc = await getJSON(K.news(date), null);
  if (!doc) throw err(404, 'Não há briefing para esse dia.');
  if (!doc.pending) return { ok: true, date, ...doc };
  if (!(await redis(['SET', K.newsLock, '1', 'NX', 'EX', '55']))) return { ok: true, date, ...doc, busy: true };   // outro aparelho/cron já está a escrever
  try { const out = await stepNews(date, doc, t0); return { ok: true, date, ...out }; }
  finally { await redis(['DEL', K.newsLock]); }
};
A.newsdays = async () => ({ ok: true, days: await getJSON(K.newsIndex, []) });
async function newsContext(today) {
  const [usedRaw, idxRaw, seenRaw] = await pipe([['GET', K.curio], ['GET', K.newsIndex], ['GET', K.newsSeen]]);
  const used = parse(usedRaw, []), idx = parse(idxRaw, []);
  const prevDates = idx.filter(d => d < today).slice(0, 7);
  const prev = prevDates.length ? (await pipe(prevDates.map(d => ['GET', K.news(d)]))).map(x => parse(x, null)).filter(Boolean) : [];
  const exclude = new Set(parse(seenRaw, [])), history = [];
  prev.forEach(p => (p.items || []).forEach(it => { exclude.add(it.link); exclude.add(news.norm(it.original || it.title)); history.push(it.title); }));
  return { used, idx, exclude, history };
}
async function saveNews(date, doc, ctx) {
  const cmds = [['SET', K.news(date), JSON.stringify(doc)], ['SET', K.newsIndex, JSON.stringify([date, ...ctx.idx.filter(d => d !== date)].sort().reverse().slice(0, 2000))]];
  if (doc.curiosity && doc.curiosity.id && !ctx.used.includes(doc.curiosity.id)) cmds.push(['SET', K.curio, JSON.stringify([...ctx.used, doc.curiosity.id].slice(-2000))]);
  await pipe(cmds);
}
async function startNews(today, existing, t0 = Date.now()) {
  const ctx = await newsContext(today);
  let aiOk = true; try { await aiBudget(8); } catch (e) { aiOk = false; }      // seleção + 5 resumos + análise + curiosidade
  const n = await news.start({ usedCurio: ctx.used, aiOk, exclude: ctx.exclude, deadline: t0 + LIMIT_MS });
  if (existing && existing.fmt === 3 && existing.items && existing.items.length && !n.items.length) return existing;   // nunca piora o que já havia
  if (existing && existing.curiosity && existing.fmt === 3) { n.curiosity = existing.curiosity; n.curioPending = false; news.finish(n); }
  await saveNews(today, n, ctx);
  return n;
}
async function stepNews(date, doc, t0 = Date.now()) {
  const ctx = await newsContext(date);
  const out = await news.step(doc, { aiOk: ai.info().ok, history: ctx.history, usedCurio: ctx.used, deadline: t0 + LIMIT_MS });
  await saveNews(date, out, ctx);
  return out;
}
// compatibilidade (cron e testes antigos): faz tudo dentro do tempo disponível
async function buildNews(today, existing) {
  const t0 = Date.now();
  let n = await startNews(today, existing, t0);
  while (n.pending && Date.now() - t0 < 30000) n = await stepNews(today, n, Date.now());
  return n;
}

/* ---- cron: corre a cada 5 min (cron-job.org) ---- */
A.cron = async () => {
  const now = new Date();
  const [rs, rp] = await pipe([['GET', K.settings], ['GET', K.progress], ['SET', K.lastCron, String(Date.now()), 'EX', '3600']]);
  const st = tryParse(rs) || {}, cfg = { settings: st, progress: tryParse(rp) || {} };
  const tz = st.tz || 'Africa/Luanda', today = core.localParts(now, tz).date;
  const flags = toObj(await redis(['HGETALL', K.log(today)]));
  const before = new Set(Object.keys(flags));
  const log = { [today]: { ...flags } };

  let ghError = null;
  const cache = {};
  const hasCommit = async d => {
    if (d in cache) return cache[d];
    const c = await redis(['GET', K.gh(d)]);
    if (c === '1' || c === '0') return (cache[d] = c === '1');
    try {
      const r = await gh.commitsOfDay({ user: st.gh && st.gh.user, repo: st.gh && st.gh.repo, date: d, tz });
      const ok = r.commits.length > 0;
      await redis(['SET', K.gh(d), ok ? '1' : '0', 'EX', ok ? DAY3 : (d === today ? '240' : '86400')]);
      return (cache[d] = ok);
    } catch (e) { ghError = e.message; return (cache[d] = false); }
  };

  const plan = await planTick({ cfg, log, now, hasCommit });
  // Ball Knowledge: prepara as notícias do dia a partir das 07:00 (uma vez por dia)
  const hm = core.localParts(now, tz).hm;
  if (hm >= '07:00' && !log[today].news && st.start) log[today].news = 1;
  const newFlags = Object.keys(plan.log[today] || {}).filter(f => !before.has(f));
  const saveFlags = () => newFlags.length ? pipe([['HSET', K.log(today), ...newFlags.flatMap(f => [f, '1'])], ['EXPIRE', K.log(today), DAY3]]) : null;
  let sent = 0, skipped = plan.skipped || null, extra = [];

  if (!plan.sends.length) await saveFlags();
  else if (!(await redis(['SET', K.lock, '1', 'NX', 'EX', '60']))) skipped = 'ocupado: outro ciclo já está a enviar';
  else {
    await saveFlags();
    // no dia livre, o resumo semanal vem escrito pela IA a partir da telemetria
    const dg = plan.sends.find(s => s.id === 'digest');
    if (dg && ai.info().ok && st.start) {
      try {
        const n = Math.min(26, Math.floor(core.diffDays(st.start, today) / 7) + 1);
        const r = await A.weekly(null, { n });
        if (r.summary && r.summary.titulo) { dg.body = `${r.summary.titulo}. Abre o Caderno para leres o diagnóstico da semana ${n}.`; extra.push('weekly:' + n); }
      } catch (e) { extra.push('weekly-erro'); }
    }
    const subs = await loadSubs(), dead = [];
    for (const m of plan.sends) {
      if (!subs.length) break;
      const r = await push.sendAll(subs, { title: m.title, body: m.body, tag: m.id, url: './' });
      sent += r.sent; dead.push(...r.dead);
    }
    await dropDead([...new Set(dead)]);
  }
  if (st.start && core.localParts(now, tz).hm >= '07:00') {             // briefing do dia: começa às 07:00 e avança um pouco em cada ciclo
    try {
      const doc = await getJSON(K.news(today), null), t0 = Date.now();
      if (!doc) { await startNews(today, null, t0); extra.push('news:start'); }
      else if (doc.pending && (await redis(['SET', K.newsLock, '1', 'NX', 'EX', '55']))) {
        try { let d = doc; while (d.pending && Date.now() - t0 < 25000) d = await stepNews(today, d, Date.now()); extra.push('news:step'); }
        finally { await redis(['DEL', K.newsLock]); }
      }
    } catch (e) { extra.push('news-erro'); }
  }
  return { ok: true, planned: plan.sends.map(s => s.id), sent, skipped, githubError: ghError, extra };
};

const PUBLIC = new Set(['login']);
const MACHINE = new Set(['status', 'cron', 'testpush']);       // a APP_KEY (cron-job.org, check.js) só chega a estas

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const action = req.query.action;
  try {
    if (!process.env.APP_KEY || process.env.APP_KEY.length < 12) return json(res, 503, { error: 'APP_KEY não definida no servidor (mínimo 12 caracteres). Vê SETUP.md, passo 4.' });
    const fn = Object.prototype.hasOwnProperty.call(A, action) ? A[action] : null;
    if (!fn) return json(res, 404, { error: 'Ação desconhecida.' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    let who = null;
    if (!PUBLIC.has(action)) {
      if (!core.hasRedis()) return json(res, 503, { error: 'Base de dados não configurada (Upstash Redis). Vê SETUP.md, passo 3.' });
      who = await auth.identify(req, core.machineKey);
      if (!who) return json(res, 401, { error: 'Sessão expirada ou inválida. Entra de novo.', auth: true });
      if (who.kind === 'key' && !MACHINE.has(action)) return json(res, 403, { error: 'A chave de máquina só serve para o cron e para o diagnóstico. Entra com a palavra-passe.' });
    } else if (!core.hasRedis()) return json(res, 503, { error: 'Base de dados não configurada (Upstash Redis). Vê SETUP.md, passo 3.' });
    return json(res, 200, await fn(req, body, who));
  } catch (e) {
    const code = e.code && Number.isInteger(e.code) ? e.code : 500;
    return json(res, code, { error: e.message || String(e), ...(e.extra || {}) });
  }
};
