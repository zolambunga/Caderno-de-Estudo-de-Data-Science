// Teste local sem rede: simula o Upstash Redis, o GitHub, a IA (Gemini) e os feeds de notícias em memória.
// Uso: node test/smoke.js
process.env.APP_KEY = 'chave-de-teste-123456';
process.env.UPSTASH_REDIS_REST_URL = 'http://redis.mock';
process.env.UPSTASH_REDIS_REST_TOKEN = 'x';
process.env.GEMINI_API_KEY = 'fake';
process.env.NEWS_FEEDS = 'Feed A|https://feeds.mock/a.xml;Feed B|https://feeds.mock/b.xml';

/* ---------- Redis em memória ---------- */
const db = new Map(), ttl = new Map();
const run = c => {
  const [op, k, ...a] = c; const O = op.toUpperCase();
  const h = () => db.get(k) || (db.set(k, {}), db.get(k));
  if (O === 'GET') return db.has(k) ? db.get(k) : null;
  if (O === 'SET') { if (a.includes('NX') && db.has(k)) return null; db.set(k, a[0]); const i = a.indexOf('EX'); if (i > -1) ttl.set(k, +a[i + 1]); return 'OK'; }
  if (O === 'EXISTS') return db.has(k) ? 1 : 0;
  if (O === 'DEL') { let n = 0; [k, ...a].forEach(x => { if (db.delete(x)) n++; }); return n; }
  if (O === 'SCAN') { const pat = new RegExp('^' + a[1].replace(/\*/g, '.*') + '$'); return ['0', [...db.keys()].filter(x => pat.test(x))]; }
  if (O === 'INCRBY') { db.set(k, String((+db.get(k) || 0) + +a[0])); return +db.get(k); }
  if (O === 'INCR') { db.set(k, String((+db.get(k) || 0) + 1)); return +db.get(k); }
  if (O === 'EXPIRE') { ttl.set(k, +a[0]); return 1; }
  if (O === 'TTL') return ttl.has(k) ? ttl.get(k) : -1;
  if (O === 'HSET') { const o = h(); for (let i = 0; i < a.length; i += 2) o[a[i]] = a[i + 1]; return a.length / 2; }
  if (O === 'HGET') return (db.get(k) || {})[a[0]] ?? null;
  if (O === 'HGETALL') return Object.entries(db.get(k) || {}).flat();
  if (O === 'HVALS') return Object.values(db.get(k) || {});
  if (O === 'HLEN') return Object.keys(db.get(k) || {}).length;
  if (O === 'HDEL') { const o = db.get(k) || {}; a.forEach(f => delete o[f]); return 1; }
  throw new Error('cmd não suportado ' + O);
};

/* ---------- fetch simulado ---------- */
let ghCalls = 0, aiCalls = 0;
const now = Date.now();
const rss = (items) => `<?xml version="1.0"?><rss><channel>${items.map(x => `<item><title><![CDATA[${x[0]}]]></title><link>${x[1]}</link><pubDate>${new Date(x[2]).toUTCString()}</pubDate><description>&lt;p&gt;${x[3]}&lt;/p&gt;</description></item>`).join('')}</channel></rss>`;
const AI_JSON = prompt => {
  if (prompt.includes('resumo semanal')) return { titulo: 'Semana sólida com um gargalo em listas', diagnostico: 'Concluíste 2 dias.', vitorias: ['S1·D1 validado com 88'], gargalos: [{ tema: 'Slicing', evidencia: '"travei no slicing"', porque_importa: 'É base do pandas.' }], acoes: [{ acao: 'Refazer 5 exercícios de slicing', quando: 'segunda', criterio: '5/5 sem consulta' }], vocabulario: [{ termo: 'slicing', definicao: 'extrair partes de uma sequência' }], foco_proxima_semana: 'Listas', frase_final: 'Bom trabalho.' };
  if (prompt.includes('jornada')) return { resumo_executivo: 'A\n\nB', conquista_final: { nome: 'Arquiteto de Dados', descricao: 'x', icone: '🏛️' }, eficiencia: { ritmo: 'r', precisao: 'p', superacao: 's', antecipacao: 'a', veredicto: 'v' }, pontos_fortes: ['a'], a_melhorar: ['b'], pitch_entrevista: 'Olá', proximos_90_dias: ['c'] };
  if (prompt.includes('partilhar nas redes')) { const m = prompt.match(/APENAS entre estes ids: ([^\s(]+)/); return { texto: 'Dia 2 de 156: o slicing já não me assusta.', versiculo_id: m ? m[1] : 'x' }; }
  if (prompt.includes('UMA pergunta de entrevista')) return { pergunta: 'Qual a diferença entre lista e tupla?', tipo: 'conceito', o_que_avalio: ['mutabilidade', 'uso', 'clareza'] };
  if (prompt.includes('avalia a resposta')) return { nota: 82, veredicto: 'Boa', fortes: ['clareza'], faltou: ['hashable'], resposta_modelo: 'Listas são mutáveis...', vocabulario: ['hashable'], postura: 'Dá um exemplo.' };
  if (prompt.includes('cria flashcards')) return { cartoes: [{ q: 'O que faz o slicing s[1:3]?', a: 'Devolve os caracteres das posições 1 e 2.', origem: '1-1' }, { q: 'Diferença entre lista e tupla?', a: 'Lista é mutável; tupla é imutável.', origem: 'termo', termo: 'tupla' }] };
  if (prompt.includes('quiz de 10 perguntas')) return { perguntas: Array.from({ length: 10 }, (_, i) => ({ q: 'Pergunta ' + i, op: ['a', 'b', 'c', 'd'], certa: i % 4, tema: i < 5 ? 'listas' : 'slicing', explica: 'porque sim' })) };
  if (prompt.includes('dia de reforço')) return { titulo: 'Reforço: slicing', explicacoes: [{ tema: 'slicing', texto: 'É como cortar uma fatia.' }], exercicios: ['e1', 'e2', 'e3'], mini_projeto: 'mp', criterio: 'c' };
  if (prompt.includes('prepara uma entrevista')) return { perguntas: ['teoria', 'teoria', 'caso prático', 'comportamental', 'defesa de projeto'].map((t, i) => ({ tipo: t, q: 'Q' + i + ' sobre listas', avalio: ['a', 'b', 'c'] })) };
  if (prompt.includes('avalia esta resposta de entrevista')) return { nota: prompt.includes('<voz>') ? 64 : 80, conteudo: 82, comunicacao: prompt.includes('<voz>') ? 55 : 78, veredicto: 'ok', fortes: ['a'], faltou: ['b'], resposta_modelo: 'm', vocabulario: ['v'], dica_comunicacao: prompt.includes('<voz>') ? 'Corta o "tipo".' : 'Estrutura.' };
  if (prompt.includes('fecho de uma entrevista')) return { parecer: 'Bom.', decisao: 'talvez', prioridade: 'comunicação', pontos_fortes: ['clareza'] };
  if (prompt.includes('gera um CV')) return { titulo_profissional: 'Junior Data Scientist', resumo: 'r', competencias: ['Python', 'SQL'], projetos: [{ nome: 'FinTrack', linha: 'l', bullets: ['b'] }], formacao: ['f'], palavras_chave_em_falta: ['Docker'] };
  if (prompt.includes('revisão profunda de portfólio')) return { score: 72, criterios: { readme: 60, estrutura: 80, qualidade: 75, testes: 70, reprodutibilidade: 50, resultados: 80, historico: 70 }, veredicto: 'Quase pronto.', melhorias: [{ prioridade: 'alta', acao: 'Adicionar requirements.txt', porque: 'reprodutibilidade' }], destaques: ['testes existem'] };
  if (prompt.includes('post de LinkedIn')) return { post: 'Construí o FinTrack...\n\n#datascience', gancho_alternativo: 'g' };
  if (prompt.includes('página de carreiras')) return { organizacao: 'Banco Exemplo', vagas: [{ titulo: 'Analista de Dados Sénior', link: 0, local: 'Luanda', prazo: '31/12', resumo: 'BI e SQL' }, { titulo: 'Inventada', link: 99 }] };
  if (prompt.includes('filtro de qualidade')) return { avaliacao: [{ i: 0, relevancia: 5, impacto: 4, novidade: 4, credibilidade: 4, motivo: 'Lançamento concreto de um LLM aberto.' }], escolhidas: [0, 99, 0] };
  if (prompt.includes('resumo executivo desta notícia') && global.__failItem > 0) { global.__failItem--; return { titulo: 'x', resumo: 'curto' }; }
  if (prompt.includes('resumo executivo desta notícia')) return { titulo: 'Novo modelo aberto', resumo: 'O laboratório X lançou ontem um LLM aberto, disponível no Hugging Face.\n\nA empresa diz que o objetivo é baixar custos; o próximo passo é a versão maior, sem data divulgada.', para_a_carreira: 'Importa.', termo: 'open weights', cobertura: [true, true, true, true, true, true, true, false] };
  if (prompt.includes('Análise do especialista')) return { titulo: 'Os modelos abertos estão a apertar os fechados', analise: 'Parágrafo um com bastante texto para passar o mínimo de caracteres exigido pela validação da análise do especialista.\n\nParágrafo dois com mais contexto de mercado e implicações para quem trabalha com dados.\n\nParágrafo três com conselho.', sinais: ['a', 'b', 'c'], o_que_observar: ['x'], para_ti: 'Aprende a servir modelos abertos.' };
  return { pass: true, score: 88, verdict: 'ok', met: ['a'], missing: [], tips: [] };
};
global.fetch = async (url, opt = {}) => {
  const u = String(url), res = (b, s = 200) => ({ ok: s < 400, status: s, json: async () => b, text: async () => (typeof b === 'string' ? b : JSON.stringify(b)) });
  if (u.startsWith('http://redis.mock')) { const b = JSON.parse(opt.body); return u.endsWith('/pipeline') ? res(b.map(c => ({ result: run(c) }))) : res({ result: run(b) }); }
  if (u.includes('api.github.com/repos/eu/fintrack/git/trees')) return res({ tree: [{ path: 'README.md', type: 'blob', size: 900 }, { path: 'src/fintrack.py', type: 'blob', size: 2000 }, { path: 'tests/test_fintrack.py', type: 'blob', size: 600 }] });
  if (u.includes('api.github.com/repos/eu/fintrack/contents/')) return res({ content: Buffer.from('# FinTrack\nDeteção de despesas atípicas com IQR').toString('base64') });
  if (u.includes('api.github.com/repos/eu/fintrack/commits')) return res([{ commit: { message: 'feat: IQR por categoria', committer: { date: new Date().toISOString() } } }]);
  if (u.includes('api.github.com/repos/eu/fintrack')) return res({ default_branch: 'main', html_url: 'https://github.com/eu/fintrack', description: 'FinTrack' });
  if (u.includes('api.github.com') && u.includes('/commits?')) { ghCalls++; return res(global.__commits || []); }
  if (u.includes('api.github.com')) return res({ files: [{ filename: 'a.py', status: 'added', additions: 3, deletions: 0, patch: '+print(1)' }] });
  if (u.startsWith('https://boards-api.greenhouse.io/v1/boards/acmeai/jobs')) return res({ jobs: [{ id: 11, title: 'Machine Learning Engineer', company_name: 'AcmeAI', location: { name: 'Remote - EMEA' }, absolute_url: 'https://job-boards.greenhouse.io/acmeai/jobs/11', first_published: new Date(now).toISOString(), content: '&lt;p&gt;Python, PyTorch, SQL&lt;/p&gt;' }, { id: 12, title: 'Office Manager', location: { name: 'SF' }, absolute_url: 'https://job-boards.greenhouse.io/acmeai/jobs/12' }] });
  if (u.startsWith('https://api.ashbyhq.com/posting-api/job-board/lab')) return res({ jobs: [{ id: 'a1', title: 'Data Scientist', location: 'London', isRemote: false, jobUrl: 'https://jobs.ashbyhq.com/lab/a1', publishedAt: new Date(now).toISOString(), descriptionPlain: 'pandas, SQL', compensation: { compensationTierSummary: '£70K – £90K' } }] });
  if (u.startsWith('https://api.smartrecruiters.com/v1/companies/BancoX/postings')) return res({ content: [{ id: '77', name: 'Data Analyst', releasedDate: new Date(now).toISOString(), location: { city: 'Luanda', country: 'ao' }, company: { name: 'Banco X' } }] });
  if (u.startsWith('https://api.lever.co/v0/postings/naoexiste')) return res({ ok: false }, 404);
  if (u.includes('himalayas.app')) return res({ jobs: [{ guid: 'h1', title: 'Junior Data Scientist', companyName: 'Acme AI', locationRestrictions: ['Worldwide'], minSalary: 60000, maxSalary: 80000, currency: 'USD', pubDate: Math.floor(now / 1000) - 86400, applicationLink: 'https://himalayas.app/jobs/h1', excerpt: 'Python, pandas, SQL, scikit-learn and Docker. English required.', categories: ['Data Science'] }] });
  if (u.includes('remotive.com')) return res({ jobs: [{ id: 7, title: 'Marketing Manager', company_name: 'X', url: 'https://remotive.com/x', publication_date: new Date(now).toISOString(), description: 'marketing' }, { id: 8, title: 'Senior ML Engineer', company_name: 'Y', url: 'https://remotive.com/y', publication_date: new Date(now).toISOString(), tags: ['pytorch', 'mlops'], description: '7+ years building PyTorch models, Kubernetes, AWS.' }] });
  if (u.includes('jobicy.com') || u.includes('arbeitnow.com') || u.includes('remoteok.com')) return res({ error: 'down' }, 503);
  if (u.includes('open-hackathons-api')) return res({ hackathons: [{ id: 1, title: 'GenAI for Africa Hackathon', url: 'https://devpost.com/genai-africa', prize: '$10,000', source: 'devpost', end_date: '2027-01-20' }, { id: 2, title: 'Blockchain Jam', url: 'https://devpost.com/bc', prize: '$500' }] });
  if (u === 'https://careers.example.ao/vagas') return res('<html><body><h1>Vagas</h1><a href="/vagas/analista-dados">Analista de Dados Sénior</a><a href="/vagas/motorista">Motorista</a></body></html>');
  if (u.includes('api.groq.com')) { aiCalls++; global.__groq = (global.__groq || 0) + 1; const b = JSON.parse(opt.body); return res({ choices: [{ message: { content: JSON.stringify(AI_JSON(b.messages[1].content)) } }] }); }
  if (u.includes('generativelanguage') && global.__gem429) return res({ error: { message: 'Quota exceeded for requests per day' } }, 429);
  if (u.includes('generativelanguage')) { aiCalls++; const p = JSON.parse(opt.body).contents[0].parts[0].text; return res({ candidates: [{ content: { parts: [{ text: JSON.stringify(AI_JSON(p)) }] } }] }); }
  if (u.startsWith('https://feeds.mock/')) global.__feedCalls = (global.__feedCalls || 0) + 1;
  if (u === 'https://feeds.mock/a.xml') return res(rss([['Open model with new LLM weights released', 'https://news.example/a1', now - 3600e3, 'A lab released an open LLM.'], ['Recipe for cake', 'https://news.example/x', now - 3600e3, 'Flour and eggs'], ['Old AI model story from last week', 'https://news.example/old', now - 9 * 864e5, 'An AI model, old news']]));
  if (u === 'https://news.example/a1') return res('<html><head><meta property="og:image" content="https://news.example/img/hero.jpg"></head><body><nav>menu</nav><article><p>' + 'O laboratório X lançou ontem um modelo de linguagem aberto com pesos públicos no Hugging Face. '.repeat(5) + '</p><p>' + 'A empresa afirma que quer reduzir custos de inferência para programadores em todo o mundo. '.repeat(4) + '</p></article></body></html>');
  if (u === 'https://feeds.mock/b.xml') return res('nada', 500);
  throw new Error('fetch inesperado ' + u);
};

const handler = require('../api/[action].js');
const call = (action, body, h = {}) => new Promise(r => {
  const res = { setHeader() {}, status(c) { this.c = c; return this; }, json(o) { r({ code: this.c, ...o }); } };
  handler({ query: { action }, body, headers: { 'user-agent': 'teste', 'x-forwarded-for': h.ip || '1.1.1.1', ...h } }, res);
});
// pedidos em streaming (NDJSON): devolve as linhas de log, os documentos intermédios e o resultado final
const callStream = (action, body, h = {}) => new Promise(r => {
  let buf = '';
  const res = { statusCode: 200, setHeader() {}, status(c) { this.statusCode = c; return this; }, write(x) { buf += x; },
    end() { const lines = buf.split('\n').filter(Boolean).map(JSON.parse); const fin = lines.find(l => l.type === 'result');
      r({ logs: lines.filter(l => l.type === 'log').map(l => l.m), docs: lines.filter(l => l.type === 'doc').map(l => l.data), result: fin && fin.data, error: lines.find(l => l.type === 'error') }); },
    json(o) { r({ code: this.statusCode, json: o }); } };
  handler({ query: { action }, body: { ...body, stream: true }, headers: { 'user-agent': 'teste', 'x-forwarded-for': '1.1.1.1', ...h } }, res);
});
const KEY = { 'x-app-key': process.env.APP_KEY };
const core = require('../lib/core');
const T = require('../lib/telemetry');
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) process.exitCode = 1; };

const main = (async () => {
  /* --- autenticação --- */
  ok((await call('status', {})).code === 401, 'sem sessão: 401');
  ok((await call('login', { password: 'errada' })).code === 401, 'palavra-passe errada recusada');
  const lg = await call('login', { password: process.env.APP_KEY });
  ok(lg.code === 200 && lg.token && lg.exp > Date.now(), 'login com a APP_KEY (compatibilidade) devolve sessão');
  let S = { 'x-session': lg.token };
  ok((await call('status', {}, KEY)).code === 200, 'APP_KEY serve para o status (check.js)');
  ok((await call('state', {}, KEY)).code === 403, 'APP_KEY NÃO dá acesso aos dados');
  ok((await call('state', {}, { 'x-session': lg.token.replace(/.$/, 'x') })).code === 401, 'token adulterado recusado');

  /* --- estado / conflitos --- */
  const b = await call('bootstrap', {}, S);
  ok(b.code === 200 && b.content && b.content.plan.weeks.length === 26 && b.state.data === null, 'bootstrap entrega o conteúdo só depois do login');
  ok(Object.keys(b.content.cases).length === 11, 'casos A/B para os 11 projetos');
  const b2 = await call('bootstrap', { v: b.version }, S);
  ok(b2.content === null, 'conteúdo não é reenviado se a versão em cache é a mesma');
  const today = core.localParts(new Date(), 'Africa/Luanda');
  const m = core.hm2min(today.hm), hm = x => { x = (x + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
  const settings = { start: today.date, tz: 'Africa/Luanda', time: hm(m - 5), check: hm(m + 300), last: hm(m + 400), gh: { user: 'eu', repo: 'daily' } };
  const state = { v: 4, ...settings, signed: true, su: 1, activity: { [today.date]: 'validated' }, badges: {}, ms: {}, meta: {},
    days: { '1-1': { b: [1, 1, 1], done: 1, grade: 'validated', doneOn: today.date, doneAt: Date.now(), learned: 'Aprendi variáveis e tipos em Python com exemplos.', stuck: 'travei no slicing de strings', energy: 2, rv: { pass: true, score: 88, tries: 2 }, rh: [{ s: 55, p: false }, { s: 88, p: true }], u: 5 },
      '1-2': { b: [1, 0, 0], learned: 'operadores', stuck: '', energy: 4, u: 5 } },
    tele: { dA: { u: 1, sessions: [{ s: 1, e: 2, a: 900 }], hr: Array(24).fill(0).map((_, i) => i === 20 ? 900 : 0), wd: [0, 900, 0, 0, 0, 0, 0], dt: { '1-1': 900 }, clicks: { blk: 3 }, ev: [{ t: 1, k: '1-1', e: 'review_fail', v: 55 }], news: {}, shares: 0 } } };
  const s1 = await call('save', { base: 0, data: state, settings, progress: { next: { n: 1, d: 2, topic: 'Operadores' }, activity: {} } }, S);   // hoje ainda sem nada: o cron deve lembrar
  ok(s1.code === 200 && s1.rev === 1, 'estado gravado (rev 1)');
  const s2 = await call('save', { base: 0, data: state }, S);
  ok(s2.code === 409 && s2.rev === 1 && s2.data.days['1-1'], 'gravação com revisão antiga → 409 com o estado atual (fusão no cliente)');

  /* --- telemetria determinística --- */
  const mt = T.metrics(state, today.date);
  ok(mt.progresso.concluidos === 1 && mt.validacao_ia.reprovou_e_depois_passou === 1 && mt.obstaculos.dificuldades_depois_aprovadas === 1, 'métricas: concluídos, fénix, dificuldades superadas');
  ok(mt.comportamento.horas_preferidas[0] === '20h' && mt.energia.dias_baixa_energia === 1, 'métricas: horário preferido e energia');

  /* --- cron --- */
  let c = await call('cron', {}, KEY);
  ok(c.code === 200 && c.planned.includes('start'), 'cron planeia o lembrete de estudo: ' + JSON.stringify(c.planned));
  const before = ghCalls; c = await call('cron', {}, KEY);
  ok(c.planned.length === 0 && ghCalls === before, 'segundo ciclo não repete nem chama o GitHub');

  /* --- commits + validação --- */
  global.__commits = [{ sha: 'abcdef1234567', html_url: 'u', commit: { message: 'feat: ex1', committer: { date: new Date().toISOString() } } }];
  const r1 = await call('review', { date: today.date, topic: 't', challenge: 'c', week: 'S1' }, S);
  ok(r1.pass && r1.score === 88 && !r1.cached, 'validação por IA devolve nota');
  const r2 = await call('review', { date: today.date, topic: 't', challenge: 'c', week: 'S1' }, S);
  ok(r2.cached === true, 'repetição vem da cache (0 gasto de quota)');

  /* --- IA sobre a telemetria --- */
  const w1 = await call('weekly', { n: 1 }, S);
  ok(w1.code === 200 && w1.summary.titulo && w1.summary.gargalos[0].tema === 'Slicing' && !w1.summary.digest, 'resumo semanal gerado a partir da telemetria');
  const calls = aiCalls, w2 = await call('weekly', { n: 1 }, S);
  ok(w2.cached && aiCalls === calls, 'resumo semanal sem dados novos vem da cache');
  const sh = await call('sharetext', { kind: 'day', ctx: { n: 1, d: 1 } }, S);
  const { VERSES } = require('../lib/content/verses');
  ok(sh.code === 200 && sh.text && VERSES.some(v => v.id === sh.verse.id && v.t === sh.verse.text) && sh.verse.ref, 'partilha: texto + versículo do banco curado (' + sh.moment + ', ' + sh.verse.ref + ')');
  const ma = await call('mentor', { mode: 'ask', n: 1, d: 2 }, S);
  ok(ma.code === 200 && ma.ask.q.includes('tupla'), 'mentor faz pergunta de entrevista');
  ok((await call('mentor', { mode: 'grade', n: 1, d: 2, q: ma.ask.q, a: 'curta' }, S)).code === 400, 'mentor recusa resposta demasiado curta');
  const mg = await call('mentor', { mode: 'grade', n: 1, d: 2, q: ma.ask.q, a: 'Uma lista é mutável e uma tupla é imutável, por isso a tupla pode ser chave de dicionário.' }, S);
  ok(mg.code === 200 && mg.grade.s === 82 && mg.grade.vocab.includes('hashable'), 'mentor avalia a resposta');
  const fin = await call('final', {}, S);
  ok(fin.code === 400, 'balanço final só abre com os 156 dias concluídos');

  /* --- notícias --- */
  for (const k of [...db.keys()]) if (k.startsWith('cds:news')) db.delete(k);     // (o cron pode já ter começado o briefing)
  ok((await call('news', {}, S)).exists === false && !db.get(core.K.news(today.date)), '"news" só lê: não gera nada');
  global.__failItem = 3; const feeds0 = global.__feedCalls || 0;
  let run = await callStream('newsrun', {}, S);
  ok(run.logs.some(m => /Seleção: a IA está a avaliar/.test(m)) && run.logs.some(m => /Lista do dia gravada/.test(m)) && run.logs.some(m => /^IA: a pedir a /.test(m)), 'progresso em tempo real (streaming): seleção, gravação, modelo de IA');
  ok(run.docs.length >= 3, 'o briefing é gravado e enviado depois de CADA tarefa (' + run.docs.length + ' atualizações)');
  let doc = run.result, loops = 0;
  while (doc && doc.pending && loops++ < 6) doc = (await callStream('newsrun', {}, S)).result;
  let it = doc.items[0];
  ok(doc.items.length === 1 && it.link === 'https://news.example/a1' && it.score === 17 && it.picked, 'seleção rigorosa: pontuação 17/20 e motivo guardados; índice inventado ignorado');
  ok(it.state === 'failed' && !it.ai && it.summary.length > 20 && it.image === 'https://news.example/img/hero.jpg', 'resumo que falha 3 vezes fica com o excerto original e a imagem (nada se perde)');
  ok(JSON.parse(db.get(core.K.news(today.date))).items[0]._text.length > 300 && !it._text, 'o texto do artigo fica na base de dados para a nova tentativa (não vai para o navegador)');
  global.__failItem = 0; const feeds1 = global.__feedCalls;
  run = await callStream('newsrun', { retry: true }, S); doc = run.result; loops = 0;
  ok(run.logs.some(m => /Atualizar: 1 resumo\(s\) por refazer/.test(m)), 'Atualizar diz o que vai refazer');
  while (doc && doc.pending && loops++ < 6) doc = (await callStream('newsrun', {}, S)).result;
  it = doc.items[0];
  ok(it.state === 'done' && it.ai && it.summary.includes('Hugging Face') && doc.analysis && doc.analysis.text.length > 200, 'Atualizar refaz só o que faltava: resumo + análise do especialista');
  ok(global.__feedCalls === feeds1 && feeds1 > feeds0, 'Atualizar trabalha sobre a lista já selecionada (não volta a pesquisar os portais)');
  ok(doc.sourcesFailed.includes('Feed B') && doc.curiosity && !String(doc.curiosity.id).startsWith('ai-'), 'feed em baixo não parte nada; curiosidade do banco curado');
  ok(!JSON.stringify(doc.items).includes('news.example/old'), 'notícia com mais de 72 h nunca entra');
  const ai0 = aiCalls, again = await callStream('newsrun', {}, S);
  ok(again.logs.some(m => /já está completo/.test(m)) && aiCalls === ai0, 'dia 100% completo não é reprocessado (0 chamadas de IA)');
  const rd = await call('news', {}, S);
  ok(rd.exists && !rd.pending && rd.items[0].state === 'done', '"news" devolve o briefing gravado desse dia');
  db.set(core.K.newsLock, '1');
  ok((await callStream('newsrun', { retry: true }, S)).result.busy === true, 'só um escritor de cada vez (lock): o segundo vê o que está gravado');
  db.delete(core.K.newsLock);
  global.__gem429 = true; await call('sharetext', { kind: 'progress' }, S); global.__gem429 = false;
  ok(String(db.get(core.K.aiState) || '').includes('gemini|'), 'modelos em pausa ficam no Redis (partilhados entre execuções serverless)');
  require('../lib/ai').resetState(); db.delete(core.K.aiState);
  ok((await call('status', {}, S)).version === require('../package.json').version, 'status indica a versão do servidor');
  const yesterday = core.addDays(today.date, -1);
  db.set(core.K.news(yesterday), JSON.stringify({ at: 1, items: [{ title: 'Ontem', link: 'https://x/ontem', original: 'Ontem' }], curiosity: { title: 'c' } }));
  db.set(core.K.newsIndex, JSON.stringify([today.date, yesterday]));
  const old = await call('news', { date: yesterday }, S);
  ok(old.code === 200 && old.items[0].title === 'Ontem' && old.archive.length === 2, 'arquivo: briefings de dias anteriores continuam disponíveis');
  ok((await call('news', { date: '2020-01-01' }, S)).code === 404, 'dia sem briefing → 404');

  /* --- exportar / sessões / palavra-passe --- */
  const ex = await call('export', {}, S);
  ok(ex.code === 200 && ex.state.days['1-1'] && ex.summaries.w1, 'exportação completa (estado + resumos)');
  const ss = await call('sessions', {}, S);
  ok(ss.sessions.length === 1 && ss.sessions[0].current, 'lista de sessões');
  ok((await call('password', { current: process.env.APP_KEY, next: 'fraca' }, S)).code === 400, 'palavra-passe fraca recusada');
  const pw = await call('password', { current: process.env.APP_KEY, next: 'Uma Frase Muito Boa 42!' }, S);
  ok(pw.code === 200 && pw.token, 'palavra-passe alterada');
  ok((await call('state', {}, S)).code === 401, 'sessões antigas terminadas após mudar a palavra-passe');
  S = { 'x-session': pw.token };
  ok((await call('state', {}, S)).code === 200, 'a nova sessão funciona');
  ok((await call('login', { password: process.env.APP_KEY })).code === 401, 'a APP_KEY deixa de servir como palavra-passe');

  /* --- força bruta --- */
  for (let i = 0; i < 5; i++) await call('login', { password: 'x' + i }, { ip: '9.9.9.9' });
  const lk = await call('login', { password: 'Uma Frase Muito Boa 42!' }, { ip: '9.9.9.9' });
  ok(lk.code === 429, 'IP bloqueado após 5 tentativas falhadas');
  ok((await call('login', { password: 'Uma Frase Muito Boa 42!' }, { ip: '8.8.8.8' })).code === 200, 'outro IP entra normalmente');

  /* --- reset --- */
  ok((await call('reset', { password: 'errada', confirm: 'APAGAR' }, S)).code === 401, 'reset exige a palavra-passe');
  db.set(core.K.quota2(today.date), '7'); db.set(core.K.ai('abc'), '{}');
  const rs = await call('reset', { password: 'Uma Frase Muito Boa 42!', confirm: 'APAGAR', keepSeen: true }, S);
  ok(rs.code === 200 && (await call('state', {}, S)).data === null && db.get(core.K.sum('w1')) === undefined, 'reset total apaga estado e resumos');
  ok(![...db.keys()].some(k => /^cds:(ai|news:20|news:index|curio|log:)/.test(k)), 'reset apaga caches, contadores e estado da IA, curiosidades, registos e o arquivo de notícias');
  ok(JSON.parse(db.get(core.K.newsSeen)).includes('https://news.example/a1'), 'notícias já mostradas ficam na memória de vistos (o recomeço traz notícias novas)');
  const nw2 = await call('news', {}, S);
  const rr = (await callStream('newsrun', {}, S)).result;
  ok(nw2.exists === false && !JSON.stringify(rr.items).includes('news.example/a1'), 'com "não repetir": o briefing recomeça do zero e não repete a notícia anterior');
  await call('reset', { password: 'Uma Frase Muito Boa 42!', confirm: 'APAGAR' }, S);
  ok(![...db.keys()].some(k => k.startsWith('cds:news')), 'reset total sem opção: até a memória de notícias vistas é apagada');
  const rr2 = (await callStream('newsrun', {}, S)).result;
  ok(rr2.items.length === 1 && rr2.items[0].link === 'https://news.example/a1', 'pipeline refeito do zero: seleção, resumos e curiosidade novamente');
  ok((await call('state', {}, S)).code === 200, 'a sessão sobrevive ao reset');
  const lo = await call('logout', {}, S);
  ok(lo.code === 200 && (await call('state', {}, S)).code === 401, 'terminar sessão invalida o token');
})();

// balanço final com os 156 dias concluídos
(async () => {
  await main;
  const lg = await call('login', { password: 'Uma Frase Muito Boa 42!' }, { ip: '7.7.7.7' });
  const S = { 'x-session': lg.token }, { ALL } = require('../lib/content');
  const d0 = core.localParts(new Date(), 'Africa/Luanda').date, start = core.addDays(d0, -150), days = {}, activity = {};
  ALL.forEach((x, i) => { const on = core.addDays(start, Math.floor(i * 0.9)); days[x.key] = { b: [1, 1, 1], done: 1, grade: 'validated', doneOn: on, rv: { pass: true, score: 80 + (i % 20) }, learned: 'ok', u: 1 }; activity[on] = 'validated'; });
  const st = (await call('state', {}, S));
  await call('save', { base: st.rev, data: { start, tz: 'Africa/Luanda', days, activity, tele: {}, meta: {} } }, S);
  const f = await call('final', {}, S);
  ok(f.code === 200 && f.report.conquista.nome && f.report.metricas.fim.dias_de_antecipacao > 0, 'balanço final: conquista + eficiência (' + (f.report.metricas.fim && f.report.metricas.fim.dias_de_antecipacao) + ' dias de antecipação)');
})();

// cadeia de IAs grátis: Gemini sem quota → Groq responde
(async () => {
  await main; await new Promise(r => setTimeout(r, 300));
  const ai = require('../lib/ai');
  process.env.GROQ_API_KEY = 'fake-groq';
  ok(ai.info().provider === 'gemini + groq' && ai.chain().length >= 8, 'cadeia com 2 fornecedores e ' + ai.chain().length + ' modelos');
  ok(ai.chain().filter(x => true).sort((a, b) => b.q - a.q)[0].q === 3, 'pedidos exigentes começam por um modelo forte');
  global.__gem429 = true;
  const r = await ai.generateJSON({ system: 's', user: 'resumo semanal', quality: 'high' });
  ok(r.model.startsWith('groq:') && r.data.titulo, 'Gemini esgotado → passa ao Groq (' + r.model + ')');
  const g = global.__groq; await ai.generateJSON({ system: 's', user: 'resumo semanal' });
  ok(global.__groq === g + 1, 'modelos esgotados ficam em pausa e não se repetem');
  delete process.env.GROQ_API_KEY; global.__gem429 = false; ai._cooldown.clear();
})();

// Gemini 3.x: descoberta automática de modelos e regras novas da API
(async () => {
  await main; await new Promise(r => setTimeout(r, 900));
  const ai = require('../lib/ai');
  ai._discovered.at = 0; ai._discovered.list = null; ai._cooldown.clear();
  const sent = [];
  const prev = global.fetch;
  global.fetch = async (url, opt = {}) => {
    const u = String(url), res = (b, s = 200) => ({ ok: s < 400, status: s, json: async () => b });
    if (u.includes('/v1beta/models?')) return res({ models: ['gemini-2.5-flash', 'gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3.9-flash-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-image'].map(n => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) });
    if (u.includes(':generateContent')) {
      const b = JSON.parse(opt.body), m = u.match(/models\/([^:]+)/)[1]; sent.push([m, b.generationConfig]);
      if (m === 'gemini-3.8-flash') return res({ error: { message: 'This model models/gemini-3.8-flash is no longer available to new users. Please update your code to use models/gemini-3.6-flash.' } }, 404);
      return res({ candidates: [{ content: { parts: [{ text: 'a pensar...', thought: true }, { text: '{"ok":1}' }] } }] });
    }
    return prev(url, opt);
  };
  const r = await ai.generateJSON({ system: 's', user: 'u', quality: 'high', temperature: 0.3 });
  const disc = ai._discovered.list.map(x => x[0]).join(',');
  ok(disc === 'gemini-3.8-flash,gemini-3.6-flash,gemini-2.5-flash,gemini-3.5-flash-lite', 'descobre os modelos atuais (sem preview/imagem): ' + disc);
  ok(r.model === 'gemini:gemini-3.6-flash' && r.data.ok === 1, 'modelo retirado → salta para o seguinte; ignora o texto de "pensamento"');
  const g3 = sent.find(x => x[0] === 'gemini-3.6-flash')[1];
  ok(g3.temperature === undefined && g3.thinkingConfig.thinkingLevel === 'low', 'Gemini 3.x sem temperature e com thinkingLevel');
  global.fetch = prev;
})();

// v5.1: estudo, carreira e oportunidades
(async () => {
  await main; await new Promise(r => setTimeout(r, 3500));
  const lg = await call('login', { password: 'Uma Frase Muito Boa 42!' }, { ip: '6.6.6.6' }); const S = { 'x-session': lg.token };
  const d0 = core.localParts(new Date(), 'Africa/Luanda').date, days = {};
  for (let d = 1; d <= 6; d++) days['1-' + d] = { b: [1, 1, 1], done: 1, grade: 'validated', doneOn: d0, learned: 'Aprendi slicing de strings e listas em Python com exemplos.', stuck: d < 3 ? 'travei no slicing com passo negativo' : '', rv: { pass: d > 1, score: d === 1 ? 60 : 85, tries: d === 1 ? 4 : 1 }, rh: d === 1 ? [{ s: 40, p: false }, { s: 50, p: false }, { s: 55, p: false }, { s: 60, p: false }] : [], u: 1 };
  for (let n = 2; n <= 3; n++) for (let d = 1; d <= 6; d++) days[n + '-' + d] = { b: [1, 1, 1], done: 1, grade: 'validated', doneOn: d0, rv: { pass: true, score: 90 }, u: 1 };
  const rev = (await call('state', {}, S)).rev;
  await call('save', { base: rev, data: { v: 4, start: d0, tz: 'Africa/Luanda', gh: { user: 'eu', repo: 'daily' }, days, activity: {}, tele: {}, meta: {}, port: { 3: { repo: 'fintrack', u: 1 } }, jobPages: ['https://careers.example.ao/vagas'], prof: { name: 'Edu', email: 'e@x.ao' } } }, S);
  let r = await callStream('cards', { keys: ['1-1', '1-2'], terms: [{ term: 'tupla', def: 'sequência imutável' }] }, S);
  ok(r.result && r.result.cards.length === 2 && r.logs.some(m => /flashcards/.test(m)), 'flashcards gerados a partir do "Aprendi" e do glossário (com progresso em tempo real)');
  r = await callStream('quiz', { n: 1 }, S);
  ok(r.result && r.result.questions.length === 10 && r.result.questions[3].c === 3, 'quiz semanal: 10 perguntas de escolha múltipla');
  r = await callStream('reinforce', { mod: 1, mode: 'check' }, S);
  ok(r.result.items.length >= 1 && r.result.items[0].key === '1-1' && !r.result.plan, 'deteta bloqueio (nota baixa + 4 tentativas + travei) sem gastar IA');
  r = await callStream('reinforce', { mod: 1 }, S);
  ok(r.result.plan && r.result.plan.ex.length === 3, 'plano de reforço gerado para os temas bloqueados');
  r = await callStream('interview', { mode: 'start' }, S);
  ok(r.result.questions.length === 5 && r.result.questions[3].type === 'comportamental', 'entrevista estruturada: 5 perguntas (teoria, caso, comportamental, defesa)');
  const g1 = (await callStream('interview', { mode: 'grade', q: 'Q0', type: 'teoria', a: 'Uma lista é mutável e uma tupla não, por isso a tupla pode ser chave de dicionário.' }, S)).result.grade;
  const g2 = (await callStream('interview', { mode: 'grade', q: 'Q1', type: 'teoria', a: 'Tipo, basicamente, uma lista é tipo mutável e a tupla não, tipo isso.', voice: { words: 14, secs: 9, wpm: 93, fillers: { tipo: 3, basicamente: 1 }, pauses: 2 } }, S)).result.grade;
  ok(g1.s === 80 && g2.s === 64 && g2.tip.includes('tipo'), 'resposta por voz avaliada também na comunicação (muletas, ritmo, pausas)');
  const fin = (await callStream('interview', { mode: 'finish', results: [{ ...g1, type: 'teoria' }, { ...g2, type: 'teoria' }] }, S)).result.final;
  ok(fin.decision === 'talvez' && fin.priority, 'parecer final da entrevista');
  r = await callStream('portfolio', { n: 3 }, S); 
  ok(r.result.review.score === 72 && r.result.review.repo.files === 3 && r.logs.some(m => /GitHub: a ler a estrutura/.test(m)), 'revisão profunda: lê a árvore, ficheiros e commits do repositório e dá "Pronto para Portfólio"');
  r = await callStream('linkedin', { n: 3, lang: 'pt' }, S);
  ok(r.result.post.post.includes('FinTrack'), 'post de LinkedIn (building in public) a partir de commits e notas');
  const jr = await callStream('jobsrun', {}, S), j = jr.result;
  ok(j.items.some(x => x.title === 'Junior Data Scientist') && !j.items.some(x => x.title === 'Marketing Manager'), 'oportunidades: só Dados & IA');
  const jd = j.items.find(x => x.title === 'Junior Data Scientist');
  ok(jd.match.pct > 0 && jd.match.gaps.some(g => g.name === 'Docker' && g.week === 21) && jd.match.have.includes('Python'), 'match com o perfil real: ' + jd.match.pct + '% e lacunas com a semana do plano onde se aprendem');
  ok(j.items.find(x => x.title === 'Senior ML Engineer').match.senior, 'deteta vagas sénior');
  ok(j.items.some(x => x.group === 'hackathon' && /GenAI/.test(x.title)) && !j.items.some(x => /Blockchain/.test(x.title)), 'hackathons de IA com prémio; os outros ficam de fora');
  const bank = j.items.find(x => x.source === 'Banco Exemplo');
  ok(bank && bank.url === 'https://careers.example.ao/vagas/analista-dados' && bank.group === 'angola' && !j.items.some(x => x.title === 'Inventada'), 'páginas de carreira de Luanda: vaga extraída com o link REAL da página; links inventados recusados');
  ok(j.failed.includes('jobicy') && j.items.length >= 3, 'fontes em baixo não partem a recolha');
  ok(j.items.every(x => x.new), 'oportunidades marcadas como novas');
  await call('jobsseen', { urls: [jd.url] }, S);
  ok((await call('jobs', {}, S)).items.find(x => x.url === jd.url).new === false, 'vistas deixam de ser "novas"');
  const cvr = (await callStream('cv', { job: jd }, S)).result.cv;
  ok(cvr.headline && cvr.contact.email === 'e@x.ao' && cvr.match.pct === jd.match.pct, 'CV sob medida para a vaga, com os contactos do perfil');
  const mt = T.metrics({ days, srs: { cards: { a: { q: 'x', reps: 4, lapses: 2, box: 1 } } }, quiz: { 1: { score: 70, wrong: ['slicing'] } }, iv: { hist: [{ score: 60 }, { score: 78 }] } }, d0);
  ok(mt.retencao.taxa_acerto_pct === 50 && mt.quiz.temas_errados[0] === 'slicing' && mt.entrevistas_completas.ultima === 78, 'o mentor passa a ver o que foi esquecido (quiz, cartões) e a evolução nas entrevistas');
})();

// v6.1: quadros de vagas (ATS) lidos sem IA
(async () => {
  await main; await new Promise(r => setTimeout(r, 9000));
  const J = require('../lib/jobs');
  ok(J.atsOf('https://job-boards.greenhouse.io/anthropic').token === 'anthropic' && J.atsOf('https://jobs.ashbyhq.com/Deel').ats === 'ashby' && J.atsOf('https://apply.workable.com/huggingface/').ats === 'workable' && J.atsOf('https://jobs.smartrecruiters.com/StandardBankGroup?country=ao').country === 'ao' && !J.atsOf('https://kpmg.com/ao/pt/carreiras.html'), 'reconhece Greenhouse, Ashby, Workable e SmartRecruiters; páginas normais vão para a IA');
  const lg = await call('login', { password: 'Uma Frase Muito Boa 42!' }, { ip: '7.7.7.7' }); const S = { 'x-session': lg.token };
  const st = await call('state', {}, S);
  const pages = ['https://job-boards.greenhouse.io/acmeai', 'https://jobs.ashbyhq.com/lab', 'https://jobs.smartrecruiters.com/BancoX?country=ao', 'https://jobs.lever.co/naoexiste', ...Array.from({ length: 25 }, (_, i) => 'https://empresa' + i + '.example.ao/vagas')];
  await call('save', { base: st.rev, data: Object.assign({}, st.data, { jobPages: pages }) }, S);
  const quota0 = +(core._db ? 0 : 0);
  const r = (await callStream('jobsrun', { force: true }, S)).result;
  const ml = r.items.find(x => x.title === 'Machine Learning Engineer'), ds = r.items.find(x => x.title === 'Data Scientist'), bx = r.items.find(x => x.source.startsWith('Banco X'));
  ok(ml && ml.group === 'remote' && !r.items.some(x => x.title === 'Office Manager'), 'Greenhouse lido sem IA; só vagas de Dados & IA');
  ok(ds && ds.salary.includes('£70K') && ds.group === 'abroad', 'Ashby traz o salário; vaga presencial fora de Angola fica em "Presencial no estrangeiro"');
  ok(bx && bx.group === 'angola' && bx.url === 'https://jobs.smartrecruiters.com/BancoX/77', 'SmartRecruiters com filtro de país: vaga em Luanda no grupo Angola');
  ok(r.pages.find(p => p.url.includes('naoexiste')).state === 'failed', 'quadro inexistente fica marcado com erro sem partir o resto (IA do dia já esgotada)');
  const J2 = require('../lib/jobs'); let d2 = await J2.start({ pages: ['https://jobs.lever.co/naoexiste'], aiOk: true }); d2 = await J2.step(d2, { deadline: Date.now() + 20000 }); d2 = await J2.step(d2, { deadline: Date.now() + 20000 });
  ok(d2.pages[0].type === 'ia' && d2.pages[0].state === 'pending' && d2.aiLeft === 19, 'se a plataforma não responder e ainda houver IA, a página passa a ser lida pela IA');
  ok(r.pages.filter(p => p.type === 'ia' && p.state === 'skipped').length === 5, 'páginas para a IA limitadas a 20 por dia; o resto fica "saltado" e não gasta quota');
})();
