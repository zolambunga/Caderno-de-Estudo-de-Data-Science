'use strict';
// Dicionário de competências do mercado de Dados & IA, ligado à semana do plano em que cada uma é aprendida.
// Serve para: perfil real do utilizador (a partir dos dias concluídos), match com vagas e lacunas ("faltam X e Y").
const SKILLS = [
  ['Python', /\bpython\b/i, 1], ['Git', /\bgit\b|github|gitlab/i, 2], ['Testes (pytest)', /\bpytest\b|unit test|testes? unit/i, 2],
  ['Estatística', /\bstatistic|estat[ií]stic|hypothesis test|a\/b test/i, 3], ['Probabilidade', /\bprobabilit|bayes/i, 4],
  ['NumPy', /\bnumpy\b/i, 3], ['SciPy', /\bscipy\b/i, 4], ['Pandas', /\bpandas\b/i, 6], ['SQL', /\bsql\b|postgres|mysql|sqlite|t-sql|pl\/sql/i, 8],
  ['DuckDB', /\bduckdb\b/i, 8], ['Visualização de dados', /data visuali|visualiza[çc][ãa]o|dashboards?\b/i, 9], ['Plotly', /\bplotly\b/i, 9],
  ['Streamlit', /\bstreamlit\b/i, 9], ['Power BI', /power ?bi\b/i, 0], ['Tableau', /\btableau\b/i, 0], ['Excel', /\bexcel\b/i, 0],
  ['Machine Learning', /machine learning|\bml\b|aprendizagem autom/i, 11], ['Regressão', /\bregression|regress[ãa]o/i, 11],
  ['Classificação', /\bclassification|classifica[çc][ãa]o/i, 12], ['scikit-learn', /scikit|sklearn/i, 11],
  ['XGBoost/LightGBM', /xgboost|lightgbm|catboost|gradient boosting/i, 13], ['Explicabilidade (SHAP)', /\bshap\b|explainab|interpretab/i, 13],
  ['Clustering', /\bcluster/i, 14], ['MLflow', /\bmlflow\b/i, 13], ['Feature engineering', /feature engineering/i, 14],
  ['Deep Learning', /deep learning|neural net|redes neura/i, 16], ['PyTorch', /\bpytorch\b|\btorch\b/i, 16], ['TensorFlow/Keras', /tensorflow|keras/i, 0],
  ['Visão computacional', /computer vision|vis[ãa]o computacional|\bcnn\b|image classif/i, 17], ['Hugging Face', /hugging ?face|transformers library/i, 17],
  ['LLMs', /\bllms?\b|large language model|\bgpt\b|generative ai|genai|ia generativa/i, 19], ['Prompt engineering', /prompt engineering/i, 19],
  ['RAG', /\brag\b|retrieval.augmented|vector (db|database|store)|embeddings?/i, 20], ['Agentes de IA', /\bai agents?\b|agentic|langchain|llamaindex/i, 20],
  ['FastAPI', /\bfastapi\b/i, 21], ['APIs REST', /\brest(ful)? api|\bapis?\b/i, 21], ['Docker', /\bdocker\b|container/i, 21],
  ['CI/CD', /ci\/cd|github actions|continuous integration/i, 21], ['MLOps', /\bmlops\b|model deployment|model monitoring/i, 21],
  ['IA Responsável', /responsible ai|ai ethics|fairness|bias mitigation|governan/i, 22], ['Séries temporais', /time.series|forecast|s[ée]ries temporais|previs[ãa]o de procura/i, 23],
  ['Monitorização (Evidently)', /\bevidently\b|data drift|model drift/i, 25],
  ['Cloud (AWS/GCP/Azure)', /\baws\b|amazon web services|\bgcp\b|google cloud|\bazure\b/i, 0], ['Spark', /\bspark\b|pyspark|databricks/i, 0],
  ['Airflow/ETL', /\bairflow\b|\betl\b|\belt\b|data pipeline/i, 0], ['dbt', /\bdbt\b/i, 0], ['Kubernetes', /kubernetes|\bk8s\b/i, 0],
  ['NLP', /\bnlp\b|natural language processing/i, 19], ['R', /\bR\b(?! ?&)|\brstudio\b/, 0], ['Inglês', /fluent english|english (proficiency|fluency)|ingl[eê]s fluente/i, 0]
];
const weekDone = (days, n) => { let c = 0; for (let d = 1; d <= 6; d++) if (days[n + '-' + d] && days[n + '-' + d].done) c++; return c; };

// Perfil real: competências de semanas com pelo menos 4 dos 6 dias feitos ("dominada" com a semana completa).
function profile(state) {
  const days = (state && state.days) || {};
  const out = [];
  for (const [name, , w] of SKILLS) {
    if (!w) continue;
    const c = weekDone(days, w);
    if (c >= 4) out.push({ name, week: w, level: c === 6 ? 'praticada' : 'em consolidação' });
  }
  return out;
}
function detect(text) {
  const t = String(text || '');
  return SKILLS.filter(([, re]) => re.test(t)).map(([name, , w]) => ({ name, week: w }));
}
// Compatibilidade de uma oportunidade com o perfil: % das competências pedidas que já tens + lacunas com a semana em que as aprendes.
function match(job, prof) {
  const req = detect([job.title, (job.tags || []).join(' '), job.desc].join(' ')).filter(s => s.name !== 'Inglês').slice(0, 14);
  const have = new Set(prof.map(p => p.name));
  const ok = req.filter(s => have.has(s.name)), gaps = req.filter(s => !have.has(s.name));
  const senior = /\b(senior|sr\.?|lead|principal|staff|head of|director|manager)\b/i.test(job.title) || /\b([5-9]|1\d)\+? years/i.test(job.desc || '');
  const pct = req.length ? Math.round(ok.length / req.length * 100) : null;
  return { pct, have: ok.map(s => s.name), gaps: gaps.map(s => ({ name: s.name, week: s.week })), senior, english: /\benglish\b/i.test((job.desc || '') + job.title) || !/[ãõçáéíóú]/i.test(job.title) };
}
module.exports = { SKILLS, profile, detect, match };
