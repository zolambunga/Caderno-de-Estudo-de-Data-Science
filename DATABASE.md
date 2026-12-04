# Base de dados — desenho e orçamento (Upstash Redis, plano grátis)

O progresso completo vive **no telemóvel**. O servidor guarda só o mínimo para os lembretes funcionarem com o site fechado. Por isso Redis chega e sobra: pouca informação, acesso por chave, sem tabelas nem migrações.

## Esquema (prefixo `cds:`)
| Chave | Tipo | Conteúdo | Expira |
|---|---|---|---|
| `cds:settings` | STRING (JSON) | contrato, horários, fuso, utilizador/repositório GitHub | nunca |
| `cds:progress` | STRING (JSON) | próximo dia/tema, atividade por data | nunca |
| `cds:subs` | HASH `id → {sub, at}` | um campo por telemóvel; `id` = hash do endpoint | removido quando o push devolve 404/410 |
| `cds:log:AAAA-MM-DD` | HASH `flag → 1` | lembretes já enviados nesse dia (`morning`, `start`, `check`, `last`, `digest`) | 3 dias |
| `cds:gh:AAAA-MM-DD` | STRING `1`/`0` | cache de "há commit nesse dia?" | `1`: 3 dias · `0`: 4 min (hoje) / 1 dia (passado) |
| `cds:ai:<hash>` | STRING (JSON) | resultado da validação por IA | 7 dias |
| `cds:aiq:AAAA-MM-DD` | STRING (contador) | validações de IA feitas hoje | 2 dias |
| `cds:lastcron` | STRING (timestamp) | para mostrar "último ciclo há X min" | 1 hora |
| `cds:lock` | STRING `NX` | impede dois ciclos a enviar ao mesmo tempo | 60 s |

## Decisões
- **Sem limpeza manual:** tudo o que é diário expira sozinho (TTL). Nada cresce sem limite.
- **HASH para dispositivos e flags:** adicionar/remover é atómico (`HSET`/`HDEL`), sem "ler, alterar, reescrever" que podia perder dados.
- **Sem notificações duplicadas:** o cron grava as flags antes de enviar e usa `lock` (`SET NX`) para só um ciclo enviar.
- **Cache do GitHub:** quando há commit, o servidor deixa de perguntar ao GitHub nesse dia. Isto poupa o limite de pedidos.
- **Quota de IA protegida:** a mesma submissão não é reavaliada (cache) e há tecto diário (`AI_DAILY_LIMIT`, por defeito 15).
- **Migração automática:** chaves da v2 (`caderno:*`) são copiadas uma vez para este esquema.

## Orçamento do plano grátis (500 mil comandos/mês)
| Origem | Comandos | Por mês |
|---|---|---|
| Cron de 5 em 5 min (4 comandos por ciclo: 3 de leitura/escrita + `HGETALL`) | 288 ciclos/dia × 4 | ≈ 34 500 |
| Dias com lembretes (gravar flags, subs, cache) | ~15/dia | ≈ 450 |
| Abrir a app, sincronizar, validar | ~50/dia | ≈ 1 500 |
| **Total estimado** | | **≈ 36 500 (≈ 7 % do limite)** |

Se quiseres folga ainda maior, muda o cron para 10 minutos: metade dos comandos. As janelas de lembrete têm 2 horas de tolerância, por isso nada se perde.

## Dados e privacidade
O servidor guarda o teu utilizador/repositório GitHub, os horários e as datas dos dias estudados. Não guarda código teu: os *diffs* só passam pelo servidor para a IA avaliar e não são armazenados (só a nota). Para apagar tudo: apaga a base de dados na consola da Upstash.
