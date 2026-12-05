'use strict';
const { dayRangeUTC } = require('./core');
const H = () => {
  const h = { Accept: 'application/vnd.github+json', 'User-Agent': 'caderno-ds', 'X-GitHub-Api-Version': '2022-11-28' };
  if (process.env.GITHUB_TOKEN) h.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  return h;
};
function splitRepo(user, repo) {
  const r = String(repo || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
  if (!r) throw new Error('Repositório não definido.');
  return r.includes('/') ? r.split('/') : [user, r];
}
// commits of a local calendar day in a repo (author filter only for repos you do not own)
async function commitsOfDay({ user, repo, date, tz }) {
  if (!user) throw new Error('Utilizador do GitHub não definido.');
  const [o, n] = splitRepo(user, repo);
  const { since, until } = dayRangeUTC(date, tz || 'Africa/Luanda');
  let url = `https://api.github.com/repos/${o}/${n}/commits?since=${since}&until=${until}&per_page=30`;
  if (o.toLowerCase() !== user.toLowerCase()) url += '&author=' + encodeURIComponent(user);
  const r = await fetch(url, { headers: H() });
  if (r.status === 404) throw new Error(`Repositório ${o}/${n} não encontrado (se for privado, define GITHUB_TOKEN no servidor).`);
  if (r.status === 403 || r.status === 429) throw new Error('Limite de pedidos do GitHub atingido. Define GITHUB_TOKEN no servidor.');
  if (r.status === 409) return { owner: o, name: n, commits: [] }; // empty repo
  if (!r.ok) throw new Error('GitHub respondeu ' + r.status);
  const arr = await r.json();
  return { owner: o, name: n, commits: arr.map(c => ({ sha: c.sha, short: c.sha.slice(0, 7), msg: (c.commit.message || '').split('\n')[0].slice(0, 120), time: c.commit.committer && c.commit.committer.date, url: c.html_url })) };
}
const SKIP = /(^|\/)(package-lock\.json|yarn\.lock|poetry\.lock|uv\.lock|pnpm-lock\.yaml)$|\.(png|jpe?g|gif|svg|ico|pdf|zip|parquet|csv|db|duckdb|pkl|pt|pth|onnx|bin)$/i;
async function patchesFor(owner, name, commits, budget = 28000) {
  let left = budget, out = [];
  for (const c of commits.slice(0, 6)) {
    const r = await fetch(`https://api.github.com/repos/${owner}/${name}/commits/${c.sha}`, { headers: H() });
    if (!r.ok) continue;
    const j = await r.json();
    for (const f of (j.files || [])) {
      if (SKIP.test(f.filename) || !f.patch) continue;
      const chunk = `--- ${f.filename} (${f.status}, +${f.additions}/-${f.deletions}) [commit ${c.short}: ${c.msg}]\n${f.patch}`.slice(0, Math.min(left, 9000));
      if (left <= 200) break;
      out.push(chunk); left -= chunk.length;
    }
  }
  return out.join('\n\n');
}
// Pedido genérico à API do GitHub (para a revisão de repositório completo)
async function api(path) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch('https://api.github.com' + path, { headers: H(), signal: ctl.signal });
    if (r.status === 404) throw new Error('Repositório ou ficheiro não encontrado (se for privado, define GITHUB_TOKEN no servidor).');
    if (r.status === 403 || r.status === 429) throw new Error('Limite de pedidos do GitHub atingido. Define GITHUB_TOKEN no servidor.');
    if (r.status === 409) return [];
    if (!r.ok) throw new Error('GitHub respondeu ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const parseRepo = (user, repo) => { const [owner, name] = splitRepo(user, repo); if (!owner) throw new Error('Utilizador do GitHub não definido.'); return { owner, name }; };
module.exports = { commitsOfDay, patchesFor, api, parseRepo };
