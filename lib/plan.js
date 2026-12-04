'use strict';
// Regras de lembretes: puras e testáveis. Decide O QUE enviar agora, sem enviar nada.
const { localParts, addDays, diffDays, hm2min } = require('./core');
const WINDOW = 120; // minutos de tolerância depois da hora marcada
const counts = v => v === 'validated' || v === 'verified' || v === 'small';

async function planTick({ cfg, log, now, hasCommit }) {
  const sends = [];
  const st = cfg && cfg.settings;
  if (!st || !st.start) return { sends, log, skipped: 'sem configuração' };
  const tz = st.tz || 'Africa/Luanda';
  const { date: today, hm } = localParts(now, tz);
  const mins = hm2min(hm);
  const k = diffDays(st.start, today);
  const prog = cfg.progress || {}, act = prog.activity || {};
  for (const d of Object.keys(log)) if (diffDays(d, today) > 14) delete log[d];
  if (k < 0) return { sends, log, skipped: 'ainda não começou' };
  const L = log[today] || (log[today] = {});
  const due = t => { const m = hm2min(t); return mins >= m && mins < m + WINDOW; };
  const rest = k % 7 === 6;
  const next = prog.next;
  const tag = next ? `S${next.n}·D${next.d}` : '';
  const topic = next ? next.topic : '';
  const hadDay = async d => counts(act[d]) || await hasCommit(d);
  const yRest = k >= 1 && (k - 1) % 7 === 6;

  if (rest) {
    if (due('10:00') && !L.digest) {
      L.digest = 1;
      let ok = 0, val = 0;
      for (let i = 1; i <= 6; i++) { const d = addDays(today, -i); if (counts(act[d]) || await hasCommit(d)) ok++; if (act[d] === 'validated') val++; }
      sends.push({ id: 'digest', title: '📊 Resumo da semana', body: `${ok}/6 dias com commit, ${val} validados por IA. Hoje é o teu dia livre: revê o que travou.` });
    }
    return { sends, log };
  }

  if (due('08:00') && !L.morning && k >= 1 && !yRest) {
    L.morning = 1;
    if (!(await hadDay(addDays(today, -1)))) {
      const twoBack = addDays(today, -2), tRest = k >= 2 && (k - 2) % 7 === 6;
      const double = k >= 2 && !tRest && !(await hadDay(twoBack));
      sends.push(double
        ? { id: 'miss2', title: '🛑 Dois dias sem commit', body: 'Quebraste a regra dos 2 dias. Recomeça hoje com 10 minutos e 1 commit. Não saltes tópicos: prolonga a semana.' }
        : { id: 'miss1', title: '⚠️ Ontem não houve commit', body: 'Regra do contrato: nunca falhes dois dias seguidos. Hoje é obrigatório (10 min + 1 commit já contam).' });
    }
  }
  const done = counts(act[today]);
  if (due(st.time) && !L.start) {
    L.start = 1;
    if (!done && !due(st.check) && !(await hasCommit(today))) sends.push({ id: 'start', title: `📖 Hora de estudar ${tag}`.trim(), body: `${topic || 'Abre o Caderno.'} 3 horas: aprende, pratica, constrói. 1 commit no fim.` });
  }
  if (due(st.check) && !L.check) {
    L.check = 1;
    const c = await hasCommit(today);
    if (!done && !c && !due(st.last)) sends.push({ id: 'check', title: '⏳ Ainda sem commit hoje', body: 'Dia difícil? 10 min + 1 commit e a corrente mantém-se.' });
    else if (c && act[today] === undefined && !due(st.last)) sends.push({ id: 'val', title: '🔎 Commit detetado', body: 'Falta validar o exercício de hoje no Caderno para fechar o dia.' });
  }
  if (due(st.last) && !L.last) {
    L.last = 1;
    if (!done && !(await hasCommit(today))) {
      const yMiss = k >= 1 && !yRest && !(await hadDay(addDays(today, -1)));
      sends.push({ id: 'last', title: '🚨 Última chamada', body: yMiss ? 'Ontem também falhaste: se não fizeres commit hoje, são dois dias seguidos.' : 'Sem commit hoje. Faz pelo menos 10 minutos e 1 commit para manteres a corrente.' });
    }
  }
  return { sends, log };
}
module.exports = { planTick, counts };
