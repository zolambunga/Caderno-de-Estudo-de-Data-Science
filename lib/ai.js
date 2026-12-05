'use strict';
// Camada única de IA — pensada para funcionar SEM pagar, juntando vários fornecedores grátis numa CADEIA.
// Cada (fornecedor, modelo) tem a sua própria quota grátis: quando um esgota (429), passa-se logo ao seguinte.
// Fornecedores grátis: gemini (Google AI Studio), groq, openrouter (modelos ":free"). Opcionais: openai-compatível, anthropic (pago).
const { AsyncLocalStorage } = require('async_hooks');
const E = () => process.env;
// Registo de progresso por pedido: o servidor liga aqui uma função que envia cada linha ao navegador (streaming).
const als = new AsyncLocalStorage();
const aiLog = m => { const f = als.getStore(); if (f) { try { f(String(m)); } catch (e) { /* ignora */ } } };
const withLog = (fn, cb) => als.run(fn, cb);
const list = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

// q = qualidade relativa (3 = melhor). Pedidos "high" (validar código, balanço final, resumos, mentor) começam pelos melhores;
// pedidos simples (notícias, partilha) começam pelos mais leves, para pouparem a quota dos melhores.
const DEFAULTS = {
  // Ponto de partida se a descoberta automática falhar. Os modelos reais vêm da API do Google (ver discoverGemini).
  gemini: [['gemini-3.8-flash', 3], ['gemini-3.6-flash', 3], ['gemini-3.5-flash', 3], ['gemini-3.5-flash-lite', 2], ['gemini-3.1-flash-lite', 2]],
  groq: [['openai/gpt-oss-120b', 3], ['llama-3.3-70b-versatile', 2], ['openai/gpt-oss-20b', 2], ['llama-3.1-8b-instant', 1]],
  openrouter: [['meta-llama/llama-3.3-70b-instruct:free', 2]],
  openai: [],
  anthropic: [['claude-haiku-5-5', 3]]
};
const ENV_MODELS = { gemini: 'GEMINI_MODELS', groq: 'GROQ_MODELS', openrouter: 'OPENROUTER_MODELS', openai: 'AI_MODEL', anthropic: 'ANTHROPIC_MODELS' };

function keys() {
  const e = E();
  return { gemini: e.GEMINI_API_KEY || e.GOOGLE_API_KEY, groq: e.GROQ_API_KEY, openrouter: e.OPENROUTER_API_KEY, openai: e.AI_API_KEY && e.AI_BASE_URL ? e.AI_API_KEY : '', anthropic: e.ANTHROPIC_API_KEY };
}
// A cadeia: por defeito todos os fornecedores com chave, por esta ordem. AI_PROVIDER="groq,gemini" muda a ordem/escolha.
function chain() {
  const e = E(), k = keys();
  const order = list((e.AI_PROVIDER || 'gemini,groq,openrouter,openai,anthropic').toLowerCase()).filter(p => DEFAULTS[p] && k[p]);
  const out = [];
  for (const p of order) {
    let models = list(e[ENV_MODELS[p]]).map((m, i, a) => [m, 3 - Math.min(2, i)]);
    if (!models.length && p === order[0] && list(e.AI_MODEL).length && p !== 'openai') models = list(e.AI_MODEL).map(m => [m, 3]);   // compatibilidade v4.0
    if (!models.length) models = (p === 'gemini' && discovered.list) || DEFAULTS[p];
    models.forEach(([model, q], i) => out.push({ provider: p, key: k[p], model, q, pos: out.length }));
  }
  return out;
}
function config() { const c = chain(); return { ok: c.length > 0, chain: c, free: c.some(x => x.provider !== 'anthropic') }; }
const info = () => {
  const c = chain(), provs = [...new Set(c.map(x => x.provider))];
  return { ok: c.length > 0, provider: provs.join(' + '), model: c[0] ? c[0].model : '', models: c.length, free: provs.some(p => p !== 'anthropic') };
};

// O Google retira modelos antigos com frequência. Em vez de nomes fixos, pergunta-se à API que modelos existem hoje
// e escolhem-se os Flash e Flash-Lite estáveis mais recentes (sem preview/experimental). Cache de 6 h por instância.
const discovered = { list: null, at: 0, extra: [] };
const vOf = m => { const r = String(m).match(/gemini-(\d+(?:\.\d+)?)/); return r ? parseFloat(r[1]) : 0; };
async function discoverGemini(key) {
  if (!key || list(E().GEMINI_MODELS).length || Date.now() - discovered.at < 6 * 3600e3) return;
  discovered.at = Date.now();
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { headers: { 'x-goog-api-key': key }, signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json();
    const ok = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => String(m.name || '').replace(/^models\//, ''))
      .filter(n => /^gemini-\d+(\.\d+)?-flash(-lite)?$/.test(n));                 // só estáveis: sem -preview, -exp, -image, -tts, -live
    const flash = ok.filter(n => !/lite$/.test(n)).sort((a, b) => vOf(b) - vOf(a)).slice(0, 3);
    const lite = ok.filter(n => /lite$/.test(n)).sort((a, b) => vOf(b) - vOf(a)).slice(0, 2);
    if (flash.length || lite.length) discovered.list = [...flash.map(n => [n, 3]), ...lite.map(n => [n, 2])];
  } catch (e) { /* fica a lista de partida */ }
}

// Memória curta (por instância do servidor) de modelos esgotados: não perde tempo a bater à mesma porta.
const cooldown = new Map();
const cool = (x, ms) => cooldown.set(x.provider + '|' + x.model, Date.now() + ms);
const isCool = x => (cooldown.get(x.provider + '|' + x.model) || 0) > Date.now();

const fail = (status, msg) => Object.assign(new Error(msg), { status });
async function post(url, headers, body, ms = 40000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(r.status, (j.error && (j.error.message || j.error)) || ('HTTP ' + r.status));
    return j;
  } catch (e) { if (e.name === 'AbortError') throw fail(504, 'A IA demorou demasiado a responder.'); throw e; }
  finally { clearTimeout(t); }
}
const BASE = { groq: 'https://api.groq.com/openai/v1', openrouter: 'https://openrouter.ai/api/v1' };
const CALL = {
  async gemini(x, { system, user, maxTokens, temperature, ms }) {
    const v = vOf(x.model), url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(x.model)}:generateContent`;
    // Gemini 3.x: sem temperature/top_p (parâmetros retirados), "thinkingLevel" em vez de "thinkingBudget", e folga de tokens para o raciocínio.
    const gen = { maxOutputTokens: v >= 3 ? maxTokens + 8192 : maxTokens, responseMimeType: 'application/json' };
    if (v < 3) gen.temperature = temperature;
    if (/^gemini-2\.5-flash/.test(x.model)) gen.thinkingConfig = { thinkingBudget: 0 };
    if (v >= 3) gen.thinkingConfig = { thinkingLevel: 'low' };
    const body = () => ({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: gen });
    let j;
    try { j = await post(url, { 'x-goog-api-key': x.key }, body(), ms); }
    catch (e) {
      if (e.status === 400 && gen.thinkingConfig && /think/i.test(e.message)) { delete gen.thinkingConfig; j = await post(url, { 'x-goog-api-key': x.key }, body(), ms); }
      else throw e;
    }
    const c = j.candidates && j.candidates[0], p = c && c.content && c.content.parts;
    if (!p) throw fail(502, 'A IA não devolveu texto (' + ((j.promptFeedback && j.promptFeedback.blockReason) || (c && c.finishReason) || 'sem candidatos') + ').');
    return p.filter(y => !y.thought).map(y => y.text || '').join('');
  },
  async openai(x, { system, user, maxTokens, temperature, ms }) {
    const base = BASE[x.provider] || String(E().AI_BASE_URL).replace(/\/$/, '');
    const body = { model: x.model, temperature, max_tokens: maxTokens, messages: [{ role: 'system', content: system + '\nResponde só com um objeto JSON.' }, { role: 'user', content: user }] };
    if (x.provider !== 'openrouter') body.response_format = { type: 'json_object' };          // nem todos os modelos gratuitos do OpenRouter o aceitam
    const h = { authorization: 'Bearer ' + x.key };
    if (x.provider === 'openrouter') { h['HTTP-Referer'] = 'https://caderno-ds.vercel.app'; h['X-Title'] = 'Caderno de Dados & IA'; }
    const j = await post(base + '/chat/completions', h, body, ms);
    return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  },
  async anthropic(x, { system, user, maxTokens, temperature, ms }) {
    const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': x.key, 'anthropic-version': '2023-06-01' },
      { model: x.model, max_tokens: maxTokens, temperature, system, messages: [{ role: 'user', content: user }] }, ms);
    return (j.content || []).map(y => y.text || '').join('');
  }
};
CALL.groq = CALL.openai; CALL.openrouter = CALL.openai;

const parseJSON = text => { const m = String(text).match(/\{[\s\S]*\}/); if (!m) return null; try { return JSON.parse(m[0]); } catch (e) { return null; } };

// Pede JSON à IA. Percorre a cadeia até um modelo responder com JSON válido.
// quality: 'high' começa pelos modelos mais fortes; 'normal' (defeito) pelos mais leves.
// deadline: hora-limite (ms) do pedido HTTP; nunca se começa uma chamada que não caiba no tempo que resta.
async function generateJSON({ system, user, maxTokens = 1500, temperature = 0.4, quality = 'normal', deadline = 0 }) {
  await discoverGemini(keys().gemini);
  const c = chain();
  for (const m of discovered.extra) if (!c.some(x => x.provider === 'gemini' && x.model === m) && keys().gemini) c.unshift({ provider: 'gemini', key: keys().gemini, model: m, q: 3, pos: -1 });
  if (!c.length) throw fail(503, 'IA não configurada: define GEMINI_API_KEY (e, de preferência, GROQ_API_KEY) na Vercel. Vê SETUP.md, passo 5.');
  const rank = x => quality === 'high' ? -x.q : (x.q === 1 ? 9 : x.q);      // normal: médios → fortes → leves (último recurso)
  const ordered = c.slice().sort((a, b) => rank(a) - rank(b) || a.pos - b.pos);
  const live = ordered.filter(x => !isCool(x)), tryList = live.length ? live : ordered;     // tudo "esgotado"? tenta à mesma
  const deadProviders = new Set();
  let last, saw429 = false, sawAuth = false;
  for (const x of tryList) {
    if (deadProviders.has(x.provider)) continue;
    const left = deadline ? deadline - Date.now() - 1500 : 40000;
    if (left < 6000) { last = fail(504, 'Sem tempo para mais uma tentativa neste pedido.'); break; }
    const t1 = Date.now();
    aiLog(`IA: a pedir a ${x.model}…`);
    try {
      const data = parseJSON(await CALL[x.provider](x, { system, user, maxTokens, temperature, ms: Math.min(40000, left) }));
      if (data) { aiLog(`IA: resposta de ${x.model} em ${((Date.now() - t1) / 1000).toFixed(1)} s`); return { data, model: x.provider + ':' + x.model }; }
      last = fail(502, 'resposta sem JSON válido'); cool(x, 60e3); aiLog(`IA: ${x.model} devolveu texto ilegível, a tentar outro modelo`);
    } catch (e) {
      last = e;
      const why = e.status === 429 ? 'sem quota' : e.status === 504 ? 'demasiado lento' : (e.status === 404 || /no longer available|not found|deprecated/i.test(e.message)) ? 'modelo retirado' : e.status === 401 || e.status === 403 ? 'chave recusada' : 'erro ' + (e.status || '');
      aiLog(`IA: ${x.model} — ${why}, a passar ao seguinte`);
      if (e.status === 401 || e.status === 403) { sawAuth = true; deadProviders.add(x.provider); continue; }   // chave errada: salta o fornecedor inteiro
      if (e.status === 504) { cool(x, 3 * 60e3); continue; }                     // demasiado lento agora: tenta outro modelo
      if (e.status === 429) { saw429 = true; cool(x, /day|daily|per.?day|RPD/i.test(e.message) ? 3 * 3600e3 : 70e3); continue; }
      if (e.status === 404 || e.status === 400 || /no longer available|not found|deprecated/i.test(e.message)) {   // modelo retirado ou que não aceita o pedido
        cool(x, 6 * 3600e3);
        const hint = String(e.message).match(/models\/(gemini-[\w.-]+)/g);                        // o Google costuma sugerir o substituto
        if (hint) for (const h of hint) { const m = h.replace('models/', '').replace(/[.,;]+$/, ''); if (m !== x.model && !discovered.extra.includes(m) && !tryList.some(y => y.model === m)) { discovered.extra.push(m); tryList.push({ ...x, model: m, q: 3 }); } }
        continue;
      }
      cool(x, 60e3);
    }
  }
  if (last && last.status === 504 && !saw429) throw fail(504, 'A IA está lenta neste momento; o trabalho continua no próximo passo.');
  if (saw429) throw fail(429, 'Todas as IAs grátis estão sem quota neste momento. Tenta daqui a uns minutos.');
  if (sawAuth && last && (last.status === 401 || last.status === 403)) throw fail(502, 'As chaves de IA foram recusadas. Confirma-as nas variáveis da Vercel.');
  throw fail(502, 'IA: ' + ((last && last.message) || 'falhou'));
}

// Utilitários de saneamento das respostas (nunca confiar cegamente no formato devolvido)
const str = (v, n = 400) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const arr = (v, n = 5, len = 260) => (Array.isArray(v) ? v : []).slice(0, n).map(x => (x && typeof x === 'object') ? x : str(x, len)).filter(x => x !== '');

// Estado partilhado entre execuções serverless (guardado no Redis pelo servidor): pausas dos modelos e modelos descobertos.
function exportState() {
  const now = Date.now(), cool = {};
  for (const [k, v] of cooldown) if (v > now) cool[k] = v;
  return { cool, disc: discovered.list ? { list: discovered.list, at: discovered.at } : null, extra: discovered.extra.slice(-10) };
}
function importState(st) {
  if (!st || typeof st !== 'object') return;
  const now = Date.now();
  for (const [k, v] of Object.entries(st.cool || {})) if (v > now && (cooldown.get(k) || 0) < v) cooldown.set(k, v);
  if (st.disc && st.disc.list && st.disc.at > discovered.at) { discovered.list = st.disc.list; discovered.at = st.disc.at; }
  for (const m of st.extra || []) if (!discovered.extra.includes(m)) discovered.extra.push(m);
}
function resetState() { cooldown.clear(); discovered.list = null; discovered.at = 0; discovered.extra = []; }

module.exports = { config, info, generateJSON, chain, discoverGemini, str, arr, aiLog, withLog, exportState, importState, resetState, _cooldown: cooldown, _discovered: discovered };
