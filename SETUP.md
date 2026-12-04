# Caderno de Dados & IA — instalação (≈ 20 minutos, 0 € e sem cartão)

O site funciona sozinho (modo manual). O servidor acrescenta: **lembretes no telemóvel com o site fechado**, **prova real do trabalho** (commits no GitHub) e **validação dos exercícios por IA**. Tudo abaixo tem plano grátis permanente.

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

## Passo 1 — Gerar as chaves (2 min)
Precisas de [Node.js 18+](https://nodejs.org) só para este passo. Na pasta `caderno-ds`:

    node generate-keys.js o-teu-email@gmail.com

Aparecem 4 linhas (`APP_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`). **Copia-as para um bloco de notas**; usas no passo 4. A `APP_KEY` é a tua palavra-passe do servidor.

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
| `APP_KEY` `VAPID_PUBLIC_KEY` `VAPID_PRIVATE_KEY` `VAPID_SUBJECT` | do passo 1 |
| `UPSTASH_REDIS_REST_URL` `UPSTASH_REDIS_REST_TOKEN` | do passo 3 |

## Passo 5 — IA grátis para validar exercícios (3 min)
1. Abre [aistudio.google.com/apikey](https://aistudio.google.com/apikey), entra com a tua conta Google e carrega **Create API key**. Não ligues faturação.
2. Na Vercel acrescenta `GEMINI_API_KEY` = a chave.
3. *(Recomendado)* `GITHUB_TOKEN`, para o GitHub não te limitar a 60 pedidos/hora: GitHub → Settings → Developer settings → **Fine-grained tokens → Generate**. *Only select repositories* → `daily-challenges`. Permissão **Contents: Read-only**. Acrescenta-o como `GITHUB_TOKEN`.
4. Vercel → **Deployments → ⋯ → Redeploy.**

Notas sobre a IA:
- O servidor tenta `gemini-2.5-flash-lite` e, se falhar ou esgotar, `gemini-2.5-flash`. Os modelos grátis do Google mudam com o tempo: se um desaparecer, define `AI_MODEL` com um modelo que o AI Studio mostre como grátis (aceita vários, separados por vírgula).
- Alternativa grátis: `GROQ_API_KEY` (console.groq.com/keys). Qualquer API compatível com OpenAI serve com `AI_API_KEY`, `AI_BASE_URL` e `AI_MODEL`.
- No plano grátis a Google pode usar os pedidos para melhorar os produtos dela. Não ponhas segredos nem dados pessoais nos teus commits.
- A mesma nota com o mesmo código fica em cache: repetir "Validar" sem mexer no código não gasta quota.

## Passo 6 — Confirmar que está tudo certo (1 min)
No computador:

    node check.js https://O-TEU-SITE.vercel.app A_TUA_APP_KEY

Cada linha deve ter ✓. Se alguma tiver ✗, a seta `→` diz o que fazer. (Ainda vais ver ✗ no cron e no telemóvel: faltam os passos 7 e 8.)

## Passo 7 — Ligar o telemóvel (3 min)
1. Abre o site no telemóvel. **iPhone:** Partilhar → *Adicionar ao ecrã principal* e abre sempre a partir do ícone (obrigatório para push; exige iOS 16.4+). **Android:** menu ⋮ → *Instalar app*.
2. **Definições:** cola a **chave de acesso** (`APP_KEY`), escreve o **utilizador GitHub** e o **repositório** (ex.: `daily-challenges`).
3. **Testar ligação:** tudo com ✓ (o cron ainda não).
4. Liga **Push neste aparelho** e carrega em **Enviar teste**. A notificação chega em segundos.

## Passo 8 — Cron grátis (o que faz os lembretes chegarem com o site fechado) (3 min)
A Vercel grátis só corre tarefas 1×/dia, por isso usa-se o cron-job.org:
1. Cria conta em [cron-job.org](https://cron-job.org) → **Create cronjob.**
2. **URL:** `https://O-TEU-SITE.vercel.app/api/cron?key=A_TUA_APP_KEY`
3. **Execution schedule:** a cada **5 minutos.** Guarda e carrega em **Test run:** deve devolver `200`.
4. Em Definições do site, "Cron externo" passa a mostrar *último ciclo há X min*.

*Mais seguro (opcional):* usa o URL sem `?key=` e, em **Advanced → Headers**, acrescenta `x-app-key` com a tua chave.

*Rede de segurança (opcional):* o `vercel.json` já traz um cron diário (~08:00 em Luanda). Para o activares, cria na Vercel a variável `CRON_SECRET` com o **mesmo valor** da `APP_KEY` e faz Redeploy. Se o cron-job.org falhar um dia, este ainda te avisa de manhã.

---

## Como funcionam as regras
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
- ★ **validado**: commit de hoje + IA aprovou (≥70/100). ✓ **verificado**: commit sem validação. **declarado**: sem prova.
- Com a chave ligada, só ★, ✓ e dia pequeno contam para a corrente.
- Limites honestos: as datas dos commits podem ser forjadas e a IA pode errar. O objetivo é seres honesto contigo. Se a IA reprovar um exercício que achas correto, melhora o código ou conclui como "verificado".

## Partilhar
Troféus → "Partilhar o meu progresso", ou o botão que aparece ao concluir um dia / semana / marco. No telemóvel abre a folha de partilha (Stories do Instagram, WhatsApp). No computador guarda a imagem.

## Problemas comuns
| Sintoma | Causa e solução |
|---|---|
| "Chave inválida" | a `APP_KEY` colada no site difere da da Vercel (sem espaços no fim) |
| "APP_KEY não definida" | falta a variável, ou fizeste-a mas não deste **Redeploy** |
| ✗ Base de dados | `UPSTASH_REDIS_REST_URL`/`TOKEN` em falta ou token *read-only* |
| Push não chega no iPhone | tens de abrir pelo ícone do ecrã principal e aceitar as notificações |
| "Limite de pedidos do GitHub" | define `GITHUB_TOKEN` (passo 5) |
| "A quota grátis da IA esgotou" | espera uns minutos, ou conclui como "verificado". Muda de modelo em `AI_MODEL` |
| Cron "nunca correu" | confirma o URL no cron-job.org e o *Test run* a `200` |
| Vinhas da versão anterior | os dados são copiados sozinhos para o novo esquema na primeira abertura |

## Testar o código (opcional)
`npm test` corre um teste local, sem rede, que simula a base de dados e o GitHub.
