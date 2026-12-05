'use strict';
// Transforma o estado completo (JSON de telemetria) em métricas DETERMINÍSTICAS e resumos compactos para a IA.
// Regra: os números são calculados aqui, em código. A IA só os interpreta e narra (não inventa números).
const { plan, ALL, topicOf } = require('./content');
const { addDays, diffDays, localParts } = require('./core');

const counts = v => v === 'validated' || v === 'verified' || v === 'small';
const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length * 10) / 10 : null;
const pct = (a, b) => b ? Math.round(a / b * 100) : null;
const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

// Junta a telemetria de todos os aparelhos (cada aparelho escreve só no seu bloco: sem conflitos).
function mergeTele(state) {
  const out = { sessions: [], hr: Array(24).fill(0), wd: Array(7).fill(0), dt: {}, clicks: {}, ev: [], news: {}, shares: 0, kb: 0 };
  for (const dev of Object.values((state && state.tele) || {})) {
    if (!dev || typeof dev !== 'object') continue;
    out.sessions.push(...(dev.sessions || []));
    (dev.hr || []).forEach((v, i) => { if (i < 24) out.hr[i] += Number(v) || 0; });
    (dev.wd || []).forEach((v, i) => { if (i < 7) out.wd[i] += Number(v) || 0; });
    for (const [k, v] of Object.entries(dev.dt || {})) out.dt[k] = (out.dt[k] || 0) + (Number(v) || 0);
    for (const [k, v] of Object.entries(dev.clicks || {})) out.clicks[k] = (out.clicks[k] || 0) + (Number(v) || 0);
    out.ev.push(...(dev.ev || []));
    Object.assign(out.news, dev.news || {});
    out.shares += Number(dev.shares) || 0;
    out.kb += Number(dev.kb) || 0;
  }
  out.ev.sort((a, b) => (a.t || 0) - (b.t || 0));
  out.sessions.sort((a, b) => (a.s || 0) - (b.s || 0));
  return out;
}

function streaks(act, start, today) {
  const isRest = d => { const k = diffDays(start, d); return k >= 0 && k % 7 === 6; };
  let best = 0, run = 0, miss = 0;
  for (let d = start; d <= today; d = addDays(d, 1)) {
    if (counts(act[d])) { run++; miss = 0; best = Math.max(best, run); }
    else if (isRest(d) || d === today) { /* folga e hoje (ainda a decorrer) não quebram */ }
    else { miss++; if (miss >= 2) run = 0; }
  }
  // corrente atual, com a mesma regra da app (1 dia de tolerância)
  let cur = today, count = 0; miss = 0;
  if (!counts(act[cur])) cur = addDays(cur, -1);
  while (cur >= addDays(start, -1) && count < 1000) {
    if (counts(act[cur])) { count++; miss = 0; cur = addDays(cur, -1); }
    else { if (miss >= 1) break; miss++; cur = addDays(cur, -1); if (!counts(act[cur])) break; }
  }
  return { current: count, best: Math.max(best, count) };
}

// A atividade por data é recalculada a partir dos dias (fonte de verdade), como na app.
function activityOf(S) {
  const rank = { validated: 3, verified: 2, declared: 1, small: 0 }, act = {}, cutD = S.meta && S.meta.legacyCut;
  for (const d of Object.values(S.days || {})) {
    if (d.done && d.doneOn) { const g = d.grade || 'declared'; if (act[d.doneOn] === undefined || rank[g] > rank[act[d.doneOn]]) act[d.doneOn] = g; }
    if (d.small && d.smallOn && act[d.smallOn] === undefined) act[d.smallOn] = 'small';
  }
  // dias "declarados" de versões antigas (antes da migração) continuam a contar para a corrente
  if (cutD) for (const [k, v] of Object.entries(act)) if (v === 'declared' && k <= cutD) act[k] = 'verified';
  return act;
}

function metrics(state, today) {
  const S = state || {}, days = S.days || {}, act = activityOf(S), start = S.start || today;
  const T = mergeTele(S);
  const isRest = d => { const k = diffDays(start, d); return k >= 0 && k % 7 === 6; };
  const doneList = ALL.filter(x => days[x.key] && days[x.key].done);
  const k = Math.max(0, diffDays(start, today));
  let expected = 0; for (let i = 0; i < k; i++) if (!isRest(addDays(start, i))) expected++;
  const g = { validated: 0, verified: 0, declared: 0 };
  doneList.forEach(x => { g[days[x.key].grade || 'declared'] = (g[days[x.key].grade || 'declared'] || 0) + 1; });

  const reviewed = Object.entries(days).filter(([, d]) => d.rv && typeof d.rv.score === 'number');
  const scores = reviewed.map(([, d]) => d.rv.score);
  const firstTry = reviewed.filter(([, d]) => { const h = d.rh || []; return h.length ? h[0].p : (d.rv.pass && (d.rv.tries || 1) === 1); }).length;
  const failThenPass = reviewed.filter(([, d]) => { const h = d.rh || []; const f = h.findIndex(x => !x.p); return f > -1 && h.slice(f).some(x => x.p); }).length;
  const tries = reviewed.map(([, d]) => (d.rh || []).length || d.rv.tries || 1);

  const perDate = {}; doneList.forEach(x => { const on = days[x.key].doneOn; if (on) perDate[on] = (perDate[on] || 0) + 1; });
  const studyDates = Object.keys(act).filter(d => counts(act[d]) || act[d] === 'declared').length;
  let comebacks = 0;
  for (const d of Object.keys(act).sort()) {
    if (!counts(act[d]) || d <= start) continue;
    let p = addDays(d, -1); if (isRest(p)) p = addDays(p, -1);
    if (p >= start && !counts(act[p])) comebacks++;
  }
  const energies = Object.values(days).map(d => d.energy).filter(e => e > 0);
  const scoreAt = f => avg(reviewed.filter(([, d]) => f(d.energy || 0)).map(([, d]) => d.rv.score));
  const stuck = Object.entries(days).filter(([, d]) => String(d.stuck || '').trim().length >= 10);
  const sessAct = T.sessions.map(s => Number(s.a) || 0);
  const topH = T.hr.map((v, h) => [h, v]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
  const wdTop = T.wd.map((v, i) => [i, v]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => WD[x[0]]);
  const doneAts = doneList.map(x => days[x.key].doneAt).filter(Boolean);
  const tz = S.tz || 'Africa/Luanda';
  const night = doneAts.filter(t => { const h = Number(localParts(new Date(t), tz).hm.slice(0, 2)); return h >= 23 || h < 5; }).length;
  const mentor = Object.values(days).flatMap(d => (d.mt || []).filter(m => typeof m.s === 'number'));
  const st = streaks(act, start, today);
  const finished = doneList.length === ALL.length;
  const finishedOn = finished ? doneList.map(x => days[x.key].doneOn).filter(Boolean).sort().pop() : null;
  const plannedEnd = addDays(start, 26 * 7 - 1);
  const evCount = {}; T.ev.forEach(e => { evCount[e.e] = (evCount[e.e] || 0) + 1; });
  const activeMinDone = doneList.map(x => (T.dt[x.key] || 0) / 60).filter(v => v > 0);

  return {
    hoje: today, inicio: start, dias_decorridos: k, fim_previsto: plannedEnd,
    progresso: { concluidos: doneList.length, total: ALL.length, pct: Math.round(doneList.length / ALL.length * 100), esperados_ate_hoje: expected, adiantado_em_dias: doneList.length - expected,
      semanas_completas: plan.weeks.filter(w => w.days.every((_, i) => days[w.n + '-' + (i + 1)] && days[w.n + '-' + (i + 1)].done)).length },
    qualidade: { validados: g.validated, verificados: g.verified, declarados: g.declared, dias_pequenos: Object.values(days).filter(d => d.small && !d.done).length,
      rigor_pct: doneList.length ? Math.round((g.validated + g.verified * 0.6) / doneList.length * 100) : null },
    validacao_ia: { avaliados: reviewed.length, nota_media: avg(scores), aprovados_a_primeira_pct: pct(firstTry, reviewed.length), tentativas_medias: avg(tries),
      notas_90_mais: scores.filter(s => s >= 90).length, notas_100: scores.filter(s => s === 100).length, reprovou_e_depois_passou: failThenPass },
    consistencia: { corrente_atual: st.current, melhor_corrente: st.best, datas_com_estudo: studyDates, max_dias_num_so_dia: Math.max(0, ...Object.values(perDate)), regressos_apos_falha: comebacks },
    ritmo: { dias_concluidos_por_data_de_estudo: studyDates ? Math.round(doneList.length / studyDates * 100) / 100 : null,
      minutos_ativos_medios_por_dia_concluido: avg(activeMinDone), horas_de_blocos: Object.values(days).reduce((a, d) => a + (d.b || []).reduce((x, y) => x + (y ? 1 : 0), 0), 0) },
    comportamento: { sessoes: T.sessions.length, horas_ativas: Math.round(sessAct.reduce((a, b) => a + b, 0) / 360) / 10, sessao_media_min: avg(sessAct.map(s => s / 60)),
      horas_preferidas: topH.map(h => h + 'h'), dias_da_semana_preferidos: wdTop, conclusoes_noturnas: night, cliques: T.clicks, travamentos: evCount },
    energia: { media_1a5: avg(energies), dias_baixa_energia: energies.filter(e => e <= 2).length, nota_ia_com_energia_baixa: scoreAt(e => e > 0 && e <= 2), nota_ia_com_energia_alta: scoreAt(e => e >= 4) },
    obstaculos: { notas_de_dificuldade: stuck.length, dificuldades_depois_aprovadas: stuck.filter(([, d]) => d.rv && d.rv.pass).length },
    mentor: { entrevistas: mentor.length, nota_media: avg(mentor.map(m => m.s)) },
    retencao: (() => { const cs = Object.values((S.srs && S.srs.cards) || {}).filter(c => c && !c.del), rev = cs.reduce((a, c) => a + (c.reps || 0), 0), lap = cs.reduce((a, c) => a + (c.lapses || 0), 0);
      return { cartoes: cs.length, revisoes: rev, taxa_acerto_pct: rev ? Math.round((rev - lap) / rev * 100) : null, dominados: cs.filter(c => (c.box || 0) >= 4).length,
        mais_esquecidos: cs.filter(c => (c.lapses || 0) >= 2).sort((a, b) => b.lapses - a.lapses).slice(0, 5).map(c => cut(c.q, 80)) }; })(),
    quiz: (() => { const qz = Object.entries(S.quiz || {}).filter(([, q]) => q && q.score != null); return { feitos: qz.length, media_pct: avg(qz.map(([, q]) => q.score)), temas_errados: [...new Set(qz.flatMap(([, q]) => q.wrong || []))].slice(0, 8) }; })(),
    entrevistas_completas: (() => { const h = ((S.iv && S.iv.hist) || []); return { feitas: h.length, media: avg(h.map(x => x.score)), ultima: h.length ? h[h.length - 1].score : null, primeira: h.length ? h[0].score : null }; })(),
    fim: finished ? { concluido_em: finishedOn, dias_de_antecipacao: diffDays(finishedOn, plannedEnd) } : null
  };
}

function dayLine(state, key, T) {
  const d = (state.days || {})[key] || {}, [n, dd] = key.split('-').map(Number);
  return { dia: `S${n}·D${dd}`, tema: cut(topicOf(n, dd), 90), estado: d.done ? (d.grade || 'declared') : d.small ? 'dia pequeno' : 'pendente',
    concluido_em: d.doneOn || null, nota_ia: d.rv ? d.rv.score : null, tentativas_ia: (d.rh || []).length || (d.rv ? d.rv.tries || 1 : 0),
    em_falta_segundo_ia: d.rv && !d.rv.pass ? (d.rv.missing || []).slice(0, 2).map(x => cut(x, 90)) : [],
    energia: d.energy || null, minutos_ativos: T.dt[key] ? Math.round(T.dt[key] / 60) : null,
    aprendi: cut(d.learned, 240), travei: cut(d.stuck, 240), entrevista: (d.mt || []).filter(m => typeof m.s === 'number').map(m => m.s) };
}

function weekDigest(state, n, today) {
  const w = plan.weeks[n - 1]; if (!w) throw new Error('Semana inválida.');
  const T = mergeTele(state), keys = w.days.map((_, i) => n + '-' + (i + 1));
  const ev = T.ev.filter(e => keys.includes(e.k)).slice(-25).map(e => ({ dia: e.k, tipo: e.e, v: e.v }));
  const m = metrics(state, today);
  const qz = (state.quiz || {})[n], lost = Object.values((state.srs && state.srs.cards) || {}).filter(c => keys.includes(c.src) && (c.lapses || 0) >= 1);
  return { semana: { n, titulo: w.title, objetivo: w.win, projeto: w.proj ? w.proj.name : null }, dias: keys.map(k => dayLine(state, k, T)), travamentos_na_semana: ev,
    quiz_da_semana: qz && qz.score != null ? { nota_pct: qz.score, temas_errados: qz.wrong || [] } : null,
    esquecido_na_revisao: lost.slice(0, 6).map(c => ({ cartao: cut(c.q, 90), falhas: c.lapses })),
    contexto_global: { corrente_atual: m.consistencia.corrente_atual, adiantado_em_dias: m.progresso.adiantado_em_dias, nota_media_global: m.validacao_ia.nota_media, horas_preferidas: m.comportamento.horas_preferidas } };
}

function journeyDigest(state, today) {
  const T = mergeTele(state), days = state.days || {};
  const semanas = plan.weeks.map(w => {
    const ks = w.days.map((_, i) => w.n + '-' + (i + 1)), sc = ks.map(k => days[k] && days[k].rv && days[k].rv.score).filter(x => typeof x === 'number');
    const st = ks.map(k => days[k] && days[k].stuck).filter(s => String(s || '').trim().length >= 10);
    return { n: w.n, titulo: w.title, concluidos: ks.filter(k => days[k] && days[k].done).length, nota_media: avg(sc), uma_dificuldade: st.length ? cut(st[0], 140) : null };
  });
  const dificuldades = Object.entries(days).filter(([, d]) => String(d.stuck || '').trim().length >= 10).slice(-15).map(([k, d]) => ({ dia: k, texto: cut(d.stuck, 160), depois_aprovado: !!(d.rv && d.rv.pass) }));
  const aprendizagens = Object.entries(days).filter(([, d]) => String(d.learned || '').trim().length >= 15).slice(-8).map(([k, d]) => ({ dia: k, texto: cut(d.learned, 120) }));
  return { metricas: metrics(state, today), semanas, dificuldades, aprendizagens, partilhas: T.shares };
}

module.exports = { mergeTele, activityOf, metrics, weekDigest, journeyDigest, counts, cut };
