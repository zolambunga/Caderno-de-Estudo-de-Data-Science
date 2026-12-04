'use strict';
const core = require('../lib/core');
const gh = require('../lib/github');
const ai = require('../lib/review');
const push = require('../lib/notify');
const { planTick } = require('../lib/plan');
const { K, redis, pipe, getJSON, setJSON, toObj, sha, subId, json } = core;

const AI_LIMIT = () => Math.max(1, parseInt(process.env.AI_DAILY_LIMIT, 10) || 15);
const tryParse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const loadSubs = async () => ((await redis(['HVALS', K.subs])) || []).map(v => { const o = tryParse(v); return o && o.sub; }).filter(Boolean);
const dropDead = dead => dead.length ? redis(['HDEL', K.subs, ...dead.map(subId)]) : null;
const DAY3 = '259200';

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const action = req.query.action;
  try {
    if (!process.env.APP_KEY || process.env.APP_KEY.length < 12) return json(res, 503, { error: 'APP_KEY não definida no servidor (mínimo 12 caracteres). Vê SETUP.md, passo 4.' });
    if (!core.authed(req)) return json(res, 401, { error: 'Chave de acesso inválida.' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    /* ---- estado do servidor (usado pelo painel Definições) ---- */
    if (action === 'status') {
      let subs = 0, lastCron = 0;
      if (core.hasRedis()) {
        await core.migrateLegacy().catch(() => {});
        const [n, last] = await pipe([['HLEN', K.subs], ['GET', K.lastCron]]);
        subs = Number(n) || 0; lastCron = Number(last) || 0;
      }
      return json(res, 200, { redis: core.hasRedis(), vapid: push.hasVapid(), vapidPublic: process.env.VAPID_PUBLIC_KEY || '',
        ai: ai.info(), githubToken: !!process.env.GITHUB_TOKEN, subs, lastCron, now: Date.now() });
    }

    /* ---- definições + progresso vindos do telemóvel ---- */
    if (action === 'sync') {
      const cmds = [];
      if (body.settings) cmds.push(['SET', K.settings, JSON.stringify(body.settings)]);
      if (body.progress) cmds.push(['SET', K.progress, JSON.stringify(body.progress)]);
      if (cmds.some(c => c[2].length > 200000)) return json(res, 413, { error: 'Dados demasiado grandes.' });
      await pipe(cmds);
      return json(res, 200, { ok: true });
    }

    /* ---- dispositivos com push (HASH: sem corridas de leitura-e-escrita) ---- */
    if (action === 'subscribe') {
      if (body.remove) await redis(['HDEL', K.subs, subId(body.remove)]);
      else if (body.subscription && body.subscription.endpoint) {
        await redis(['HSET', K.subs, subId(body.subscription.endpoint), JSON.stringify({ sub: body.subscription, at: Date.now() })]);
        const all = toObj(await redis(['HGETALL', K.subs]));       // máx. 5 aparelhos: apaga os mais antigos
        const ids = Object.keys(all).sort((a, b) => ((tryParse(all[a]) || {}).at || 0) - ((tryParse(all[b]) || {}).at || 0));
        if (ids.length > 5) await redis(['HDEL', K.subs, ...ids.slice(0, ids.length - 5)]);
      } else return json(res, 400, { error: 'Subscrição inválida.' });
      return json(res, 200, { ok: true, subs: Number(await redis(['HLEN', K.subs])) || 0 });
    }
    if (action === 'testpush') {
      const subs = await loadSubs();
      if (!subs.length) return json(res, 400, { error: 'Ainda não há nenhum telemóvel subscrito.' });
      const r = await push.sendAll(subs, { title: '✅ Lembretes ativos', body: 'Se estás a ler isto no telemóvel, o servidor consegue chegar-te sem abrires o site.', tag: 'test' });
      await dropDead(r.dead);
      return json(res, 200, { ok: true, sent: r.sent });
    }

    /* ---- verificar commits / validar com IA ---- */
    if (action === 'verify' || action === 'review') {
      const st = await getJSON(K.settings, {});
      const user = body.user || (st.gh && st.gh.user), repo = body.repo || (st.gh && st.gh.repo);
      const tz = body.tz || st.tz || 'Africa/Luanda';
      const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date || '') ? body.date : core.localParts(new Date(), tz).date;
      const r = await gh.commitsOfDay({ user, repo, date, tz });
      if (r.commits.length) await redis(['SET', K.gh(date), '1', 'EX', DAY3]);   // o cron deixa de consultar o GitHub hoje
      const base = { ok: true, date, repo: `${r.owner}/${r.name}`, count: r.commits.length, commits: r.commits.slice(0, 5) };
      if (action === 'verify') return json(res, 200, base);
      if (!r.commits.length) return json(res, 200, { ...base, pass: false, score: 0, verdict: 'Não há commits hoje neste repositório. Faz o exercício e o commit antes de validar.', met: [], missing: ['Nenhum commit encontrado hoje'], tips: [] });

      const input = { topic: String(body.topic || '').slice(0, 300), challenge: String(body.challenge || '').slice(0, 800), week: String(body.week || '').slice(0, 200) };
      const patches = await gh.patchesFor(r.owner, r.name, r.commits);
      const hash = sha(JSON.stringify([input.topic, input.challenge, patches]));
      const cached = await getJSON(K.ai(hash), null);                            // mesmo código + mesmo exercício = mesma nota, sem gastar quota
      if (cached) return json(res, 200, { ...base, ...cached, cached: true });
      const [used] = await pipe([['INCR', K.quota(date)], ['EXPIRE', K.quota(date), '172800']]);
      if (Number(used) > AI_LIMIT()) return json(res, 429, { error: `Já fizeste ${AI_LIMIT()} validações hoje (limite que protege a quota grátis). Amanhã volta, ou conclui o dia como "verificado".` });
      const rv = await ai.review({ ...input, patches, commits: r.commits });
      await setJSON(K.ai(hash), rv, 604800);
      return json(res, 200, { ...base, ...rv });
    }

    /* ---- cron: corre a cada 5 min (cron-job.org) ---- */
    if (action === 'cron') {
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
      const newFlags = Object.keys(plan.log[today] || {}).filter(f => !before.has(f));
      const saveFlags = () => newFlags.length ? pipe([['HSET', K.log(today), ...newFlags.flatMap(f => [f, '1'])], ['EXPIRE', K.log(today), DAY3]]) : null;
      let sent = 0, skipped = plan.skipped || null;

      if (!plan.sends.length) await saveFlags();
      else if (!(await redis(['SET', K.lock, '1', 'NX', 'EX', '60']))) skipped = 'ocupado: outro ciclo já está a enviar';
      else {
        await saveFlags();                       // marca primeiro, envia depois: nunca duplica
        const subs = await loadSubs(), dead = [];
        for (const m of plan.sends) {
          if (!subs.length) break;
          const r = await push.sendAll(subs, { title: m.title, body: m.body, tag: m.id, url: './' });
          sent += r.sent; dead.push(...r.dead);
        }
        await dropDead([...new Set(dead)]);
      }
      return json(res, 200, { ok: true, planned: plan.sends.map(s => s.id), sent, skipped, githubError: ghError });
    }
    return json(res, 404, { error: 'Ação desconhecida.' });
  } catch (e) {
    return json(res, 500, { error: e.message || String(e) });
  }
};
