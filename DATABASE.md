# Base de dados — desenho e orçamento (Upstash Redis, plano grátis)

Na v4 **todo o progresso vive no servidor**, num único documento JSON de telemetria. Os aparelhos guardam só uma cópia de trabalho enquanto a sessão é válida e sincronizam sozinhos. Redis chega e sobra: acesso por chave, sem tabelas nem migrações.

## Esquema (prefixo `cds:`)
| Chave | Tipo | Conteúdo | Expira |
|---|---|---|---|
| `cds:state` | STRING (JSON) | **estado completo + telemetria** (fonte de verdade da app e da IA) | nunca |
| `cds:state:rev` | STRING (inteiro) | revisão do estado, para detetar gravações concorrentes de dois aparelhos | nunca |
| `cds:settings` | STRING (JSON) | horários, fuso e GitHub (cópia leve para o cron) | nunca |
| `cds:progress` | STRING (JSON) | próximo dia e atividade por data (cópia leve para o cron) | nunca |
| `cds:sessions` | HASH `sid → {exp, ua, at, last}` | sessões ativas (revogáveis) | campos limpos no login |
| `cds:pwd` | STRING | hash scrypt da palavra-passe definida na app (opcional) | nunca |
| `cds:fail:<ip>` / `cds:fail:all` | STRING (contador) | tentativas de login falhadas | 15 min / 1 h |
| `cds:sum:w1…w26`, `cds:sum:final` | STRING (JSON) | resumos semanais e balanço final da IA (com o hash dos dados usados) | nunca |
| `cds:news:AAAA-MM-DD` | STRING (JSON) | Ball Knowledge desse dia: notícias (título, link, imagem, resumo), análise do especialista e curiosidade (~15 KB) | nunca (arquivo) |
| `cds:jobs:AAAA-MM-DD` | STRING (JSON) | oportunidades recolhidas nesse dia (antes do filtro; o match é recalculado a cada leitura) | 15 dias |
| `cds:jobs:lock` | STRING NX | um único recolhedor de vagas de cada vez | 55 s |
| `cds:jobs:seen` | STRING (JSON) | links de oportunidades já vistas (para marcar as novas) | nunca (máx. 3000) |
| `cds:news:lock` | STRING NX | um único escritor do briefing de cada vez | 55 s |
| `cds:aistate` | STRING (JSON) | modelos de IA em pausa e modelos Gemini descobertos (partilhado entre execuções) | 1 dia |
| `cds:news:index` | STRING (JSON) | datas com briefing, mais recente primeiro | nunca |
| `cds:news:seen` | STRING (JSON) | links e títulos já mostrados (sobrevive ao reset, para não repetir notícias) | nunca (máx. 4000) |
| `cds:curio:used` | STRING (JSON) | curiosidades já mostradas | nunca |
| `cds:subs` | HASH `id → {sub, at}` | aparelhos com push | removido quando o push devolve 404/410 |
| `cds:log:AAAA-MM-DD` | HASH `flag → 1` | lembretes já enviados nesse dia | 3 dias |
| `cds:gh:AAAA-MM-DD` | STRING `1`/`0` | cache de "há commit nesse dia?" | `1`: 3 dias · `0`: 4 min / 1 dia |
| `cds:ai:<hash>` | STRING (JSON) | resultado da validação de código | 7 dias |
| `cds:aiq:` / `cds:aiq2:AAAA-MM-DD` | STRING (contador) | pedidos de IA hoje (código / restantes) | 2 dias |
| `cds:lastcron` · `cds:lock` | STRING | "último ciclo há X min" · evita envios duplicados | 1 h · 60 s |

## O documento `cds:state`
```
{ v: 4, name, start, tz, time, check, last, gh, signed, theme, su,        ← definições (su = carimbo de alteração)
  days: { "S-D": { b:[1,1,1], learned, stuck, energy, done, grade, doneOn, doneAt,
                   ev:{commit,count,repo,date}, rv:{pass,score,verdict,met,missing,tips,tries},
                   rh:[{s,p,at}],        ← histórico de tentativas de validação
                   mt:[{q,a,s,fb,at}],   ← entrevistas do mentor (máx. 3)
                   fa, aiDown, u } },    ← 1.ª atividade, IA em baixo, carimbo
  activity: { "AAAA-MM-DD": "validated|verified|small" },   ← derivado dos dias
  badges: { id: "AAAA-MM-DD" }, ms: { modId: {repo,rel,post,reward,u} },
  tele: { <aparelho>: { sessions:[{s,e,a}], hr:[24], wd:[7], dt:{"S-D":segundos}, clicks:{}, ev:[{t,k,e,v}], news:{}, shares, kb, u } },
  meta: { created, legacyCut, sums } }
```
- **Telemetria por aparelho**: cada aparelho só escreve no seu bloco de `tele`, por isso nunca há conflito. O servidor soma os blocos.
- **Fusão entre aparelhos**: cada dia, marco e o grupo de definições levam um carimbo `u`. Se dois aparelhos gravam ao mesmo tempo, o servidor responde `409` com o estado atual e o cliente funde (fica a versão mais recente de cada dia), depois volta a gravar.
- **Limites**: sessões ≤300 e eventos ≤300 por aparelho, entrevistas ≤2 por dia, e os dias fechados há mais de 14 dias são compactados (ficam as notas, as notas da IA e o vocabulário; saem as respostas longas). No pior caso realista o documento fica perto de 500 KB no fim das 26 semanas; o servidor recusa acima de 900 KB.

### Campos novos no estado (v6)
`srs.cards` (cartões: pergunta, resposta, caixa, próxima data, revisões, falhas), `srs.log` (revisões por dia), `srs.gen` (dias já transformados em cartões), `quiz` (nota e temas errados por semana), `gloss` (termos e definições), `iv.hist` (entrevistas completas), `port` (repositório, revisão e post por projeto), `ch` (desafios por semana), `extra` (dias de reforço por módulo), `apps` (candidaturas), `prof` (perfil do CV) e `jobPages`. Cada entrada leva o carimbo `u` e funde-se entre aparelhos como os dias; apagar um cartão ou termo deixa a marca `del`. O limite do estado passou a 2 MB (anos de cartões cabem com folga).

## O documento `cds:news:AAAA-MM-DD` (fmt 4)
```
{ fmt: 4, at, phase: "writing|done", pending, progress: {done, failed, total, analysis, curiosity},
  selection: {considered, read, ai, minScore, model},
  items: [{ id, original, source, link, ts, image, score, picked,          ← seleção (pontuação /20 e motivo)
            state: "selected|fetched|done|failed", tries,                  ← máquina de estados por notícia
            title, summary, why, term, coverage[8], ai, fromArticle,
            _text }],                                                       ← texto do artigo, só até o resumo ficar pronto
  analysis, analysisState, curiosity, curioState, log: [{t, m}], aiErrors, sourcesTried, sourcesFailed, window }
```

## Orçamento do plano grátis (500 mil comandos/mês)
| Origem | Por mês (estimativa) |
|---|---|
| Cron de 5 em 5 min (≈4 comandos por ciclo) | ≈ 35 000 |
| Gravações do estado (alterações + telemetria de 5 em 5 min enquanto estudas, ≈6 comandos cada) | ≈ 15 000 |
| Sincronização entre aparelhos (de 2 em 2 min com a app aberta) e restantes pedidos | ≈ 15 000 |
| Lembretes, IA, notícias, sessões | ≈ 3 000 |
| **Total** | **≈ 70 000 (≈ 14 % do limite)** |

Cada pedido autenticado custa mais 1 comando (verificar a sessão). Se quiseres mais folga, muda o cron para 10 minutos.

## Dados e privacidade
O servidor guarda o teu progresso, notas, telemetria e resumos, e os dados do GitHub (utilizador/repositório). Não guarda código: os *diffs* só passam pelo servidor para a IA avaliar (fica só a nota). Os textos enviados à IA são resumos compactos calculados no servidor. **Exportar JSON** devolve tudo; **Apagar tudo** remove estado, revisão, cópias do cron, resumos, todos os briefings e o índice (`cds:news*`), curiosidades, caches, contadores e estado da IA (`cds:ai*`), registos do cron e cache do GitHub. Com a opção "não repetir", guarda só `cds:news:seen`. Mantém palavra-passe, sessões e push. Para apagar mesmo tudo: apaga a base de dados na consola da Upstash.
