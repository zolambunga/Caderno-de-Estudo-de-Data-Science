# Caderno de Dados & IA v6 — instalação (≈ 25 minutos, 0 € e sem cartão)

A v4 transforma o caderno num sistema de aprendizagem adaptativa: **tudo vive na base de dados** (acedes de qualquer aparelho), a entrada é **protegida por palavra-passe**, e a IA lê o teu **JSON de telemetria** para escrever resumos semanais, o balanço final, textos de partilha com versículo, treino de entrevistas e o briefing diário de notícias. Tudo abaixo tem plano grátis permanente.

> **Já tinhas a v3 a funcionar?** Salta para [Atualizar da v3](#atualizar-da-v3-5-minutos).

## A regra de ouro: não ponhas cartão em nenhum sítio
| Serviço | Para quê | O que é grátis | Cuidado para nunca pagares |
|---|---|---|---|
| **Vercel** (plano Hobby) | site + servidor | sem cartão, uso pessoal | não faças upgrade para Pro |
| **Upstash Redis** (Free) | base de dados | 500 mil comandos/mês, ~250 MB. Este projeto usa ~35 mil/mês | **não adiciones método de pagamento**: a Upstash passa a base de dados para o plano pago |
| **Google AI Studio** (Gemini) | validação por IA | chave grátis, sem cartão | não ligues faturação ao projeto Google. A app ainda limita a 15 validações/dia |
| **cron-job.org** | acorda o servidor de 5 em 5 min | grátis | — |
| **GitHub** | repositórios e prova de commits | grátis | — |

> Se um serviço te pedir cartão para continuar, pára e confirma que escolheste o plano **Free/Hobby**.

---

## Passo 1 — Gerar as chaves e a palavra-passe (3 min)
Precisas de [Node.js 18+](https://nodejs.org) só para este passo. Na pasta `caderno-ds`:

    node generate-keys.js o-teu-email@gmail.com
    node generate-keys.js --password "uma frase comprida que só tu sabes"

A primeira linha gera `APP_KEY`, `SESSION_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`. A segunda gera `APP_PASSWORD_HASH` (só o *hash*: a palavra-passe não fica escrita em lado nenhum). **Copia tudo para um bloco de notas**; usas no passo 4.

- **Palavra-passe**: 12+ caracteres com 3 tipos (minúsculas, maiúsculas, números, símbolos) ou uma frase com 20+ caracteres. É o que escreves para entrar na app.
- **APP_KEY**: chave de máquina. Só serve para o cron-job.org e para o `check.js`; não dá acesso aos teus dados.

## Passo 2 — Publicar o site na Vercel (5 min, sem instalar nada)
1. No GitHub cria um repositório novo chamado `caderno-ds` (pode ser privado) e carrega para lá **o conteúdo da pasta** (`index.html`, `api/`, `lib/`, `package.json`, `vercel.json`…). Não carregues chaves.
2. Vai a [vercel.com/signup](https://vercel.com/signup), escolhe **Hobby** e entra com o GitHub.
3. **Add New → Project →** importa `caderno-ds`. **Framework Preset: Other.** Deixa o resto em branco e carrega **Deploy**.
4. Quando acabar, copia o endereço (`https://caderno-ds-xxxx.vercel.app`). O site abre, mas ainda não liga ao servidor: é normal.

*Alternativa com linha de comandos:* `npm i -g vercel`, depois `vercel --prod` dentro da pasta.

## Passo 3 — Base de dados grátis (3 min)
1. Cria conta em [console.upstash.com](https://console.upstash.com) (Google ou GitHub, sem cartão).
2. **Redis → Create Database.** Nome: `caderno`. **Type: Regional.** Região: uma da Europa (a mais perto de Angola). **Plano: Free.** Não actives réplicas de leitura (são pagas).
3. Na página da base de dados, secção **REST API**, copia `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` (o token normal, **não** o *read-only*).

Não precisas de criar tabelas nem de correr nada: o servidor organiza tudo sozinho (esquema em `DATABASE.md`).

## Passo 4 — Variáveis de ambiente (3 min)
Vercel → o teu projeto → **Settings → Environment Variables.** Podes colar as linhas todas de uma vez no campo *Key*.

| Variável | Valor |
|---|---|
| `APP_KEY` `SESSION_SECRET` `APP_PASSWORD_HASH` `VAPID_PUBLIC_KEY` `VAPID_PRIVATE_KEY` `VAPID_SUBJECT` | do passo 1 |
| `UPSTASH_REDIS_REST_URL` `UPSTASH_REDIS_REST_TOKEN` | do passo 3 |

## Passo 5 — IA grátis em cadeia (validação, mentor, resumos, notícias) (5 min)
A app usa **vários fornecedores grátis em cadeia**: cada modelo tem a sua própria quota, e quando um esgota (erro 429) o pedido passa logo ao seguinte. Quanto mais chaves puseres, mais difícil é ficares sem IA. Nenhum pede cartão.

| Variável na Vercel | Onde se cria | Modelos que a app usa |
|---|---|---|
| `GEMINI_API_KEY` | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) | descobertos sozinhos todos os dias: os Gemini Flash e Flash-Lite estáveis mais recentes (hoje 3.x) |
| `GROQ_API_KEY` | [console.groq.com/keys](https://console.groq.com/keys) | gpt-oss-120b, llama-3.3-70b, gpt-oss-20b, llama-3.1-8b |
| `OPENROUTER_API_KEY` (opcional) | [openrouter.ai/keys](https://openrouter.ai/keys) | llama-3.3-70b `:free` |

- **Qualidade primeiro onde conta**: validar código, resumos, balanço final e avaliar entrevistas começam pelos modelos mais fortes. Notícias e textos de partilha começam pelos intermédios e deixam os mais pequenos para último recurso.
- Um modelo que esgota fica em pausa (1 minuto, ou 3 horas se for a quota diária) e um modelo que já não existe é saltado, sem perder tempo.
- O Google retira modelos com frequência (ex.: o `gemini-2.5-flash` deixou de aceitar contas novas). Por isso a app pergunta à API do Google que modelos existem e usa os mais recentes; se um modelo for retirado, salta para o seguinte e segue a sugestão de substituto que o Google indica no erro. Só precisas de `GEMINI_MODELS` / `GROQ_MODELS` se quiseres fixar uma lista tua.
- A mesma nota com o mesmo código fica em cache, e cada resumo semanal só é refeito se houver dados novos: repetir não gasta quota.
- `AI_DAILY_LIMIT` (50) e `AI_EXTRA_LIMIT` (150) são só tetos de segurança da app; podes subi-los. O excerto original das notícias e o texto de partilha calculado só aparecem se **todos** os modelos da cadeia falharem.

## Passo 6 — Confirmar que está tudo certo (1 min)
No computador:

    node check.js https://O-TEU-SITE.vercel.app A_TUA_APP_KEY

Cada linha deve ter ✓. Se alguma tiver ✗, a seta `→` diz o que fazer. (Ainda vais ver ✗ no cron e no telemóvel: faltam os passos 7 e 8.)

## Passo 7 — Entrar e ligar o telemóvel (3 min)
1. Abre o site e **entra com a palavra-passe** do passo 1. Em cada aparelho novo (ou quando a sessão expira, ao fim de 30 dias) a app volta a pedi-la.
2. **Definições → GitHub e servidor:** escreve o **utilizador GitHub** e o **repositório** (ex.: `daily-challenges`). Sem isto não há prova do trabalho e os dias não podem ser concluídos.
3. **Testar ligação:** tudo com ✓ (o cron ainda não).
4. No telemóvel: **iPhone:** Partilhar → *Adicionar ao ecrã principal* e abre sempre a partir do ícone (obrigatório para push; exige iOS 16.4+). **Android:** menu ⋮ → *Instalar app*. Entra, liga **Push neste aparelho** e carrega em **Enviar teste**.

## Passo 8 — Cron grátis (o que faz os lembretes chegarem com o site fechado) (3 min)
A Vercel grátis só corre tarefas 1×/dia, por isso usa-se o cron-job.org:
1. Cria conta em [cron-job.org](https://cron-job.org) → **Create cronjob.**
2. **URL:** `https://O-TEU-SITE.vercel.app/api/cron?key=A_TUA_APP_KEY`
3. **Execution schedule:** a cada **5 minutos.** Guarda e carrega em **Test run:** deve devolver `200`.
4. Em Definições do site, "Cron externo" passa a mostrar *último ciclo há X min*.

*Mais seguro (opcional):* usa o URL sem `?key=` e, em **Advanced → Headers**, acrescenta `x-app-key` com a tua chave.

*Rede de segurança (opcional):* o `vercel.json` já traz um cron diário (~08:00 em Luanda). Para o activares, cria na Vercel a variável `CRON_SECRET` com o **mesmo valor** da `APP_KEY` e faz Redeploy. Se o cron-job.org falhar um dia, este ainda te avisa de manhã.

---

## Como funciona a v4

### Progressão bloqueada, ritmo livre
- O dia seguinte só abre com o **sucesso integral** do anterior: os 3 blocos marcados, "O que aprendi hoje" escrito (40+ caracteres), **commit verificado** e **exercício aprovado pela IA** (≥70). Se a IA estiver em baixo ou sem quota nesse dia, o dia pode fechar como "verificado".
- Podes fazer **vários dias no mesmo dia**: ao concluir aparece "Avançar ›". As métricas usam a data real em que fizeste cada dia, por isso a corrente, o ritmo e a antecipação continuam certos.
- "Dia difícil: 10 min + 1 commit" mantém a corrente, mas **não** desbloqueia o dia seguinte.

### Telemetria (a única fonte de verdade da IA)
Tudo o que fazes é guardado no servidor num único JSON (`cds:state`): progresso, notas, tentativas de validação com notas, energia, entrevistas, conquistas e, por aparelho, sessões, minutos ativos por hora e por dia da semana, tempo em cada dia do plano, cliques e "travamentos" (exercício reprovado, commit em falta, >10 min parado, tentativa de fechar o dia incompleto…). O servidor calcula os números em código e só depois os envia à IA, já resumidos, para ela **interpretar e não inventar**.

### O que a IA escreve com esses dados
| Onde | O quê |
|---|---|
| Roteiro → semana → 🩺 | Resumo semanal: diagnóstico, gargalos reais (cita o que escreveste em "Travei"), ações com critério de sucesso e vocabulário para entrevistas. No 7º dia chega também por push. |
| Troféus → 📊 | Balanço executivo final (abre quando fechas os 156 dias, mesmo antes das 26 semanas): resumo, conquista final com nome próprio, eficiência (ritmo, precisão, superação, antecipação) e pitch de 60 s. |
| 📤 Partilhar | Cartão **3:4 (1080×1440)** com texto na 1.ª pessoa e um versículo escolhido para o teu momento (foco, disciplina, desânimo ou vitória). A IA só escolhe entre 42 versículos curados (Almeida Revista e Corrigida): não pode inventar citações. Podes editar o texto. |
| Hoje → 🎙️ Mentor | Pergunta de entrevista sobre o tema do dia (nos dias de projeto, pede-te para defender decisões), nota, resposta de referência, vocabulário e dica de postura. |
| 🧠 Ball Knowledge | 1 a 5 notícias **reais** publicadas nas últimas 24 h (alarga para 48 h e no máximo 72 h só se houver poucas; notícias sem data ficam de fora), de portais como TechCrunch, The Verge, MIT Technology Review, VentureBeat, The Guardian, Wired, Hugging Face, Google, OpenAI, KDnuggets e Hacker News. Para cada uma, o servidor abre o **artigo original**, mostra a **imagem do portal** (com crédito e link) e a IA escreve um resumo executivo em prosa que responde a **o quê, quem, quando, onde, porquê, como, impacto e próximo passo** só com o que a fonte diz (o que a fonte não diz aparece como "não divulgado", e os chips ✓/– mostram que perguntas a fonte cobre). No fim, a **Análise do especialista** liga as notícias do dia às dos dias anteriores. Mais 1 curiosidade por dia. **Cada dia fica guardado**: navega com ‹ › ou escolhe a data. O cron prepara o briefing às 07:00. |

### Como o Ball Knowledge é feito (v5)
1. **Recolha e filtros**: lê os portais, fica só com notícias com data, das últimas 24 h (até 72 h se houver poucas), relevantes e ainda não mostradas.
2. **Seleção rigorosa**: a IA pontua cada candidata de 0 a 5 em relevância, impacto, novidade e credibilidade; só entram as que somam 12/20 ou mais (máx. 5). A lista e a curiosidade do dia são **gravadas logo**, com a pontuação e o motivo de cada escolha.
3. **Geração sobre a lista gravada**: abre os artigos originais (texto e imagem) e escreve um resumo de cada vez; cada resumo é gravado assim que fica pronto. Um resumo que falha 3 vezes fica com o excerto original (nada se perde). Depois vem a análise do especialista.
4. **↻ Atualizar** refaz **só** o que falhou ou falta, sem voltar a pesquisar e sem tocar no que já está pronto. Um dia completo nunca é reprocessado.
5. **Progresso em tempo real**: o servidor envia cada passo enquanto trabalha (streaming): no Ball Knowledge aparece o "Registo do servidor"; nas outras ações de IA (validar, mentor, resumos, partilha) aparece uma consola no canto do ecrã.
6. **Serverless**: rondas de no máximo ~42 s, um único escritor de cada vez (lock), tudo retomado a partir do que está na base de dados; as pausas dos modelos de IA esgotados também ficam no Redis, partilhadas entre execuções.

### Novidades da v6: estudo, carreira e análise
- **Estudo**: cartões de revisão espaçada (1, 3, 7 e 21 dias) criados pela IA a partir do teu “Aprendi” e do glossário; sessões de 5 minutos. **Quiz semanal** de 10 perguntas: as erradas viram cartões e o mentor vê os temas no resumo. **Glossário** com as tuas definições.
- **Carreira**: feed diário de vagas, freelances e hackathons de Dados & IA (Himalayas, Remotive, Jobicy, Arbeitnow, RemoteOK, Open Hackathons API e, se quiseres, ReliefWeb) com a compatibilidade calculada a partir do que praticaste e as lacunas com a semana do plano onde as aprendes. Em **Definições → Páginas de carreira** cola até 80 endereços. Quadros de vagas Greenhouse, Lever, Ashby, Workable, SmartRecruiters e Workday são lidos diretamente, sem IA; as outras páginas (bancos, petrolíferas, embaixadas) são lidas pela IA, até 20 por dia, e só são aceites links que existem na página. A recolha corre sozinha todos os dias entre as 06:00 e as 07:00 (cron) e também quando abres Oportunidades. **Entrevista** de 5 perguntas com resposta escrita ou falada (ditado do Chrome/Edge: mede ritmo, muletas e pausas). **Portfólio**: revisão profunda do repositório com a pontuação “Pronto para Portfólio” e post de LinkedIn. **CV** ATS sob medida para cada vaga (preenche o perfil profissional nas Definições).
- **Progresso**: painel com evolução das notas, horas por módulo, mapa de horas produtivas e energia × nota; previsão dinâmica da data de conclusão; dia de reforço sugerido antes de mudares de módulo quando um tema ficou mal resolvido; desafios semanais com medalhas; **Wrapped** mensal ou por ciclo com cartões 3:4.

### Projetos com casos de mercado
Os 11 projetos trazem um **Caso A** (evento real, com ano, pioneiro, organização, solução, vantagem competitiva e fontes) e um **Caso B** (simulação para estudo, claramente marcada, com estatísticas reais de mercado e projeções com fonte, alternativas usadas no mercado e desafios extra).

### Sons
Todos os sons são gerados no próprio navegador (sem ficheiros): toques curtos nos botões e marcações, e celebrações para dia concluído, dia pequeno, semana, marco, subida de nível e conquistas (cada nível, de Micro a Lendária, tem o seu som). Liga/desliga no 🔊 da barra de cima ou em Definições → Sons, com volume. A preferência fica em cada aparelho.

### Conquistas
52 conquistas em 6 níveis (Micro, Bronze, Prata, Ouro, Épica, Lendária), cada uma com nome, ícone e animação próprios, e XP por nível. Premeiam consistência (correntes), notas altas, velocidade (vários dias num dia, semanas relâmpago, avanço sobre o plano) e superação (Fénix: reprovar e depois passar; Escalador: dificuldades registadas que acabaram aprovadas; Regresso; Depósito na Reserva).

## Segurança
- **Nada do caderno é público**: a página só mostra o ecrã de entrada. O plano, os casos e os teus dados vêm do servidor depois do login. `lib/`, `test/` e os ficheiros `.md` não são servidos.
- **Sessões**: assinadas (HMAC) e registadas na base de dados, por isso podem ser revogadas. Em Definições → Segurança vês os aparelhos com sessão, terminas a sessão atual ou **todas**. Mudar a palavra-passe termina todas as outras.
- **Força bruta**: 5 tentativas erradas bloqueiam esse IP 15 min; 20 no total bloqueiam o login 1 hora.
- **Sessão expirada**: a cópia local do aparelho é apagada e a app pede a palavra-passe antes de mostrar qualquer coisa.
- **Dados**: Definições → Dados → **Exportar JSON completo** (estado, telemetria e resumos do mentor) e **Apagar tudo e recomeçar** (pede a palavra-passe e "APAGAR"): apaga tudo o que foi gerado (progresso, resumos do mentor, todos os briefings, curiosidades, caches, contadores e estado da IA) e o pipeline recomeça do zero. Opção "Não repetir as notícias que já vi": guarda só a lista de links vistos. Mantém a palavra-passe, as sessões e o push.
- **Definições → Sobre** mostra a versão da app e a do servidor. Se forem diferentes, o deploy não terminou ou o navegador tem a página antiga: faz Redeploy e recarrega.

### Recuperar o acesso
- Esqueceste a palavra-passe que definiste **na app**? Na consola da Upstash → a tua base de dados → **Data Browser**, apaga a chave `cds:pwd`. Volta a valer a `APP_PASSWORD_HASH` da Vercel.
- Esqueceste a da Vercel? Gera outra com `node generate-keys.js --password "..."`, substitui `APP_PASSWORD_HASH` e faz Redeploy.
- Suspeitas que alguém entrou? Muda a palavra-passe e muda também `SESSION_SECRET` (todas as sessões morrem de imediato).

## Atualizar da v3 (5 minutos)
1. Substitui os ficheiros do repositório pelos desta versão e faz push (a Vercel faz o deploy sozinha).
2. Na Vercel acrescenta `SESSION_SECRET` e `APP_PASSWORD_HASH` (passo 1) e faz **Redeploy**. Se ainda não o fizeres, entras com a tua `APP_KEY` como palavra-passe e a app avisa-te para definires uma própria.
3. Abre o site **no aparelho onde tens o progresso**, entra, e o progresso guardado nesse aparelho é copiado sozinho para o servidor. A partir daí, qualquer aparelho vê o mesmo.
4. Dias "declarados" (sem prova) das versões anteriores continuam a contar para a corrente; daqui para a frente cada dia exige commit e validação.

## Como funcionam os lembretes
Todos os dias de estudo (menos o 7º, livre):

| Hora (configurável) | Se ainda não há commit hoje |
|---|---|
| 08:00 | avisa se ontem falhou (mais forte se foram 2 dias) |
| 19:00 estudar | "Hora de estudar S3·D2 + tema" |
| 21:30 | "Ainda sem commit hoje" (ou "commit detetado: falta validar") |
| 22:45 | "Última chamada" |
| 7º dia, 10:00 | resumo da semana |

Assim que houver commit hoje, o servidor **para de insistir**, mesmo que nunca abras o site, e deixa de consultar o GitHub nesse dia.

## Rigor
- ★ **validado**: commit de hoje + IA aprovou (≥70/100). ✓ **verificado**: commit com a IA indisponível nesse dia. **declarado**: só existe em dias de versões antigas.
- Só ★, ✓ e dia pequeno contam para a corrente (mais os declarados anteriores à migração).
- Limites honestos: as datas dos commits podem ser forjadas e a IA pode errar. O objetivo é seres honesto contigo. Se a IA reprovar um exercício que achas correto, melhora o código ou conclui como "verificado".

## Partilhar
Troféus → "Partilhar o meu progresso", 📤 em cada conquista, ou o botão que aparece ao concluir um dia / semana / marco. O cartão é sempre 3:4. No telemóvel abre a folha de partilha (Instagram, WhatsApp). No computador guarda a imagem.

## Problemas comuns
| Sintoma | Causa e solução |
|---|---|
| "Palavra-passe errada" | confirma a palavra-passe; se a mudaste na app, vê "Recuperar o acesso" |
| "Demasiadas tentativas" | espera os minutos indicados (proteção contra força bruta) |
| "Sessão expirada" | normal ao fim de 30 dias ou depois de "Terminar em todos os aparelhos": entra de novo |
| Ícone ⚠️ ou 📴 ao lado de "x/156 dias" | sem rede ou servidor em baixo: continuas a trabalhar e a app sincroniza quando voltar |
| O dia não fecha | abre a lista "Ainda não podes fechar o dia": diz exatamente o que falta |
| Ball Knowledge vazio | algumas fontes podem estar em baixo; carrega em ↻ Procurar novidades mais tarde |
| Ball Knowledge a meio | normal: o briefing é feito em rondas curtas (nunca passa dos 60 s da Vercel) e cada parte é gravada assim que fica pronta. O "Registo do servidor" mostra cada passo. Se fechares a app, o cron continua a partir das 07:00. |
| "APP_KEY não definida" | falta a variável, ou fizeste-a mas não deste **Redeploy** |
| ✗ Base de dados | `UPSTASH_REDIS_REST_URL`/`TOKEN` em falta ou token *read-only* |
| Push não chega no iPhone | tens de abrir pelo ícone do ecrã principal e aceitar as notificações |
| "Limite de pedidos do GitHub" | define `GITHUB_TOKEN` (passo 5) |
| "A quota grátis da IA esgotou" | espera uns minutos, ou conclui como "verificado". Muda de modelo em `AI_MODEL` |
| Cron "nunca correu" | confirma o URL no cron-job.org e o *Test run* a `200` |
| Vinhas da versão anterior | entra no aparelho onde tinhas o progresso: é copiado sozinho para o servidor |

## Testar o código (opcional)
`npm test` corre 68 verificações locais, sem rede, que simulam a base de dados, o GitHub, a IA e os feeds de notícias (login, sessões, força bruta, conflitos entre aparelhos, cron, validação, resumos, mentor, notícias, exportação e reset).
