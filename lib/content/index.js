'use strict';
// Conteúdo do curso, servido só a sessões autenticadas (a página pública não traz nenhum dado do caderno).
const crypto = require('crypto');
const plan = require('./plan.json');
const cases = require('./cases');
const { VERSES } = require('./verses');
const CURIOSITIES = require('./curiosities');

const payload = { plan, cases, verses: VERSES.map(({ id, ref, t, tr, m }) => ({ id, ref, t, tr, m })) };
const version = crypto.createHash('sha1').update(JSON.stringify(payload)).digest('hex').slice(0, 12);

const ALL = [];
plan.weeks.forEach(w => w.days.forEach((_, i) => ALL.push({ n: w.n, d: i + 1, key: w.n + '-' + (i + 1), idx: ALL.length })));
const topicOf = (n, d) => { const w = plan.weeks[n - 1], x = w && w.days[d - 1]; if (!x) return ''; return /^Dias?\s/.test(x.t) ? w.title + ' · ' + x.t : x.t; };
const chalOf = (n, d) => { const w = plan.weeks[n - 1], x = w && w.days[d - 1]; return x ? x.c : ''; };

module.exports = { plan, cases, VERSES, CURIOSITIES, payload, version, ALL, topicOf, chalOf };
