// Verifica se o teu servidor está bem montado.
// Uso:  node check.js https://O-TEU-SITE.vercel.app A_TUA_APP_KEY
const [base, key] = process.argv.slice(2);
if (!base || !key) { console.log('Uso: node check.js https://O-TEU-SITE.vercel.app A_TUA_APP_KEY'); process.exit(1); }
const url = p => base.replace(/\/$/, '') + '/api/' + p;
const line = (ok, t, fix) => console.log((ok ? '✓ ' : '✗ ') + t + (!ok && fix ? '\n    → ' + fix : ''));
(async () => {
  let r, j;
  try { r = await fetch(url('status'), { headers: { 'x-app-key': key } }); j = await r.json(); }
  catch (e) { return console.log('✗ Não consegui ligar a ' + base + ' (' + e.message + ')\n    → confirma o endereço do site e que o deploy terminou.'); }
  if (r.status === 401) return line(false, 'Chave de acesso', 'a APP_KEY que escreveste é diferente da que está na Vercel.');
  if (r.status === 503) return line(false, 'APP_KEY no servidor', 'cria a variável APP_KEY na Vercel e faz Redeploy.');
  if (!r.ok) return line(false, 'Servidor respondeu ' + r.status + ': ' + (j.error || ''));
  line(true, 'Servidor e chave de acesso');
  line(j.redis, 'Base de dados (Upstash Redis)', 'define UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN e faz Redeploy (passo 3).');
  line(j.vapid, 'Chaves de notificações (VAPID)', 'define VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT (passo 4).');
  line(j.ai && j.ai.ok, 'Validação por IA' + (j.ai && j.ai.ok ? ` (${j.ai.provider} · ${j.ai.model} · ${j.ai.free ? 'grátis' : 'PAGO'})` : ''), 'define GEMINI_API_KEY (grátis em aistudio.google.com/apikey) e faz Redeploy (passo 5).');
  console.log((j.githubToken ? '✓' : '–') + ' Token GitHub ' + (j.githubToken ? 'definido' : '(opcional; recomendado: evita o limite de 60 pedidos/hora)'));
  const ago = j.lastCron ? Math.round((j.now - j.lastCron) / 60000) : null;
  line(ago != null && ago <= 15, ago == null ? 'Cron: ainda nunca correu' : `Cron: último ciclo há ${ago} min`, 'cria o cron no cron-job.org (passo 8).');
  line(j.subs > 0, j.subs + ' telemóvel(eis) com push', 'abre o site no telemóvel > Definições > liga "Push neste aparelho" (passo 7).');
  line(j.pwdSource && j.pwdSource !== 'app_key', 'Palavra-passe própria' + (j.pwdSource ? ` (${j.pwdSource})` : ''), 'ainda entras com a APP_KEY. Define APP_PASSWORD_HASH (passo 4) ou muda-a em Definições > Segurança.');
})();
