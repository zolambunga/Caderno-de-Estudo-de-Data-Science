'use strict';
// Camada única de IA — pensada para funcionar SEM pagar.
// Fornecedores: gemini (recomendado, grátis), groq (grátis), openai (qualquer API compatível), anthropic (pago, opcional).
const E = () => process.env;
const list = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

function config() {
  const e = E();
  const keys = {
    gemini: e.GEMINI_API_KEY || e.GOOGLE_API_KEY,
    groq: e.GROQ_API_KEY,
    openai: e.AI_API_KEY && e.AI_BASE_URL,
    anthropic: e.ANTHROPIC_API_KEY
  };
  const provider = (e.AI_PROVIDER || '').toLowerCase() || ['gemini', 'groq', 'openai', 'anthropic'].find(k => keys[k]) || '';
  if (!provider || !keys[provider]) return { ok: false, provider: provider || '', models: [], free: provider !== 'anthropic' };
  const dflt = {
    gemini: ['gemini-2.5-flash-lite', 'gemini-2.5-flash'],
    groq: ['llama-3.3-70b-versatile'],
    openai: [],
    anthropic: ['claude-haiku-5-5']
  }[provider] || [];
  const models = list(e.AI_MODEL).length ? list(e.AI_MODEL) : dflt;
  return { ok: models.length > 0, provider, key: keys[provider], models, free: provider !== 'anthropic' };
}
const info = () => { const c = config(); return { ok: c.ok, provider: c.provider, model: c.models[0] || '', free: c.free }; };

const fail = (status, msg) => Object.assign(new Error(msg), { status });
async function post(url, headers, body, ms = 45000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(r.status, (j.error && (j.error.message || j.error)) || ('HTTP ' + r.status));
    return j;
  } catch (e) { if (e.name === 'AbortError') throw fail(504, 'A IA demorou demasiado a responder.'); throw e; }
  finally { clearTimeout(t); }
}
const CALL = {
  async gemini(c, model, { system, user, maxTokens, temperature }) {
    const gen = { temperature, maxOutputTokens: maxTokens, responseMimeType: 'application/json' };
    if (/^gemini-2\.5-flash/.test(model)) gen.thinkingConfig = { thinkingBudget: 0 };   // sem "pensamento": poupa quota e tempo
    const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { 'x-goog-api-key': c.key },
      { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: gen });
    const p = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts;
    if (!p) throw fail(502, 'A IA não devolveu texto (' + ((j.promptFeedback && j.promptFeedback.blockReason) || 'sem candidatos') + ').');
    return p.map(x => x.text || '').join('');
  },
  async openai(c, model, { system, user, maxTokens, temperature }) {
    const base = c.provider === 'groq' ? 'https://api.groq.com/openai/v1' : String(E().AI_BASE_URL).replace(/\/$/, '');
    const j = await post(base + '/chat/completions', { authorization: 'Bearer ' + c.key },
      { model, temperature, max_tokens: maxTokens, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }] });
    return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  },
  async anthropic(c, model, { system, user, maxTokens, temperature }) {
    const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': c.key, 'anthropic-version': '2023-06-01' },
      { model, max_tokens: maxTokens, temperature, system, messages: [{ role: 'user', content: user }] });
    return (j.content || []).map(x => x.text || '').join('');
  }
};
CALL.groq = CALL.openai;

// Pede JSON à IA e devolve-o já interpretado. Tenta os modelos por ordem (se um esgotar, passa ao seguinte).
async function generateJSON({ system, user, maxTokens = 1500, temperature = 0.4 }) {
  const c = config();
  if (!c.ok) throw fail(503, 'IA não configurada: define GEMINI_API_KEY na Vercel (grátis). Vê SETUP.md, passo 5.');
  let text = '', used = '', last;
  for (const model of c.models) {
    try { text = await CALL[c.provider](c, model, { system, user, maxTokens, temperature }); used = model; break; }
    catch (e) { last = e; if (e.status === 401 || e.status === 403) break; }
  }
  if (!used) {
    const s = last && last.status;
    if (s === 429) throw fail(429, 'A quota grátis da IA esgotou por agora. Tenta daqui a uns minutos.');
    if (s === 401 || s === 403) throw fail(502, 'A chave da IA foi recusada. Confirma a chave nas variáveis da Vercel.');
    throw fail(502, 'IA: ' + ((last && last.message) || 'falhou'));
  }
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw fail(502, 'A IA devolveu uma resposta ilegível. Tenta outra vez.');
  try { return { data: JSON.parse(m[0]), model: used }; }
  catch (e) { throw fail(502, 'A IA devolveu JSON inválido. Tenta outra vez.'); }
}

// Utilitários de saneamento das respostas (nunca confiar cegamente no formato devolvido)
const str = (v, n = 400) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const arr = (v, n = 5, len = 260) => (Array.isArray(v) ? v : []).slice(0, n).map(x => (x && typeof x === 'object') ? x : str(x, len)).filter(x => x !== '');

module.exports = { config, info, generateJSON, str, arr };
