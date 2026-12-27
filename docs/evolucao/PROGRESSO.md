# Progresso da evolução

Acompanha o [PLAN.md](PLAN.md). Cada item só conta como pronto com o comando e a saída, ou a captura.

## Preparação

| Item | Estado | Prova |
|---|---|---|
| `CLAUDE.md` e ajustes do plano | feito | commit `b6cac48` |
| Banco local | feito | `npx supabase@3.8.0 start` sobe e aplica `20261227072013_base.sql` |
| Ensaio no banco local | feito | login anônimo devolveu `is_anonymous=true`; leitura da tabela temporária: 200 com sessão, 401 sem sessão; `DELETE 1` e `DROP TABLE` seguidos |
| Projeto real | feito | `maos-de-tesoura`, ref `fksbqpoetzvynlthlypx`, São Paulo, plano grátis; autorização do Lucas por escrito em 27/12/2026 |
| Migração no projeto real | feito | `list_migrations` devolve `20261227072013_base`; o arquivo local tem a mesma versão |
| Gravação, login e leitura no projeto real | feito | login anônimo `is_anonymous=true`; tabela temporária: 200 com sessão, 401 sem sessão, 403 ao gravar direto; `anon` sem acesso ao schema `private` |
| Remoções seguidas no projeto real | feito | linha, tabela e usuário de teste apagados em chamadas seguidas, sem bloqueio; no fim, 0 tabelas e 0 usuários |
| Workflow | feito | um agente leu o banco local e abriu o Chromium a 390 px |

**Para retomar numa máquina nova:** iniciar o `dockerd`, esperar o contêiner do banco ficar *healthy* e rodar `npx supabase@3.8.0 start`.

## Fase 1: o básico funciona

Branch `feat/evolucao-1-basico`. Migração no projeto real: `20261227081943_agendamento`.

| Pronto quando | Estado | Prova |
|---|---|---|
| Da Home a "Horário marcado" a 390 px, só com toques e o nome | passou | `yarn test:e2e` (30 testes do agendamento, a 390 e 1440 px); refeito no projeto real: [captura](capturas/fase-1-confirmacao-390.png) |
| 10 visitantes no mesmo horário, 20 vezes: 1 consegue e 9 recebem `SLOT_TAKEN`, sem erro 500 | passou | `yarn test:integration`: 16 de 16. Refeito por fora, em HTTP direto: 20 respostas 200, 180 `SLOT_TAKEN`, nenhum 5xx |
| Terceiro horário recusado, inclusive com chamadas simultâneas; dois toques criam um só | passou | `yarn test:integration` e `yarn test:e2e`; por fora, 12 chamadas paralelas, 15 rodadas: sempre 2 linhas |
| B não lê a linha de A; sem sessão não se lê tabela; gravar direto é recusado | passou | `yarn test:db`: 170 asserções, `Result: PASS` |
| Limpeza: 7 dias e 1 minuto some, 6 dias e 23 horas fica | passou | `yarn test:db`. No projeto real, um agendamento de teste envelhecido para 7 dias e 1 minuto sumiu, com o usuário, na execução `succeeded` de 27/12/2026 08:21 UTC em `cron.job_run_details`. A tarefa voltou para `17 * * * *` |
| Nenhum "não implementada"; cada botão tocado | passou | `grep` em `src/` e no build: 0; roteiro do conferente tocou os botões das 7 telas nas duas larguras |
| Recarregar cada rota abre a tela certa | passou | `yarn test:e2e` sobre o servidor que imita o Pages, inclusive a confirmação e uma rota inexistente |
| Domingo, horário passado e serviço que passa do fechamento não aparecem nem são aceitos | passou | `yarn test:db`; por fora, 2.808 comparações com um cálculo separado, 0 diferenças |
| Com o Supabase bloqueado, as páginas abrem e o agendamento avisa | passou | `yarn test:e2e`; [captura](capturas/fase-1-fora-do-ar-390.png) |
| Nenhum `github.com/ldickmann` nem `ldickmann.github.io` em `src/` e no README | passou | `grep`: 0 |

**Projeto real:** funções, tabelas, permissões e restrições iguais às do banco local (soma MD5 igual nos três grupos). `node scripts/consultar-banco.mjs` respondeu com 354 horários livres de 354. Avisos de segurança: só os três que o plano espera, mais o mesmo aviso de login anônimo nas tabelas internas do `pg_cron`. Dados de teste apagados: 0 agendamentos, 0 usuários.

**GitHub Actions:** o workflow Testes passou inteiro no commit `5cdc5cc`.

**Conferência:** dois agentes, uma rodada. Três achados pequenos, confirmados e corrigidos, com teste ou medição:
- com rede lenta, quem saía da tela durante o "Confirmando..." era puxado de volta;
- a 320 px, a Home rolava para o lado e os botões de serviço saíam da caixa;
- quem pusesse um e-mail na própria sessão, chamando a API à mão, escapava da limpeza de 7 dias.

**Limites que ficam:**
- Quem chamar a API à mão pode criar sessões com muito texto dentro e ocupar espaço. O limite de logins por IP e a limpeza atrasam, mas não impedem.
- No pior caso, a espera ao confirmar com a rede ruim chega a 16 segundos: 8 do pedido e 8 da consulta que evita duplicar.

## Fase 2: conteúdo honesto

Branch `feat/evolucao-2-conteudo`. Sem mudança no banco.

| Pronto quando | Estado | Prova |
|---|---|---|
| Nenhum `wa.me`, `tel:` ou `mailto:` no `dist/`; nenhum e-mail pessoal no repositório | passou | `grep -rlE 'wa\.me\|tel:\|mailto:'` no build: 0; `git grep` do e-mail: 0. Nas capturas antigas de `docs/ux-audit/screenshots`, o e-mail aparecia 50 vezes em 44 imagens: esse trecho foi coberto, e uma nova busca por semelhança achou 0 |
| Depoimentos e números com a etiqueta visível sem rolar na seção, a 390 px | passou | `yarn test:e2e` (`exemplos.spec.js`) |
| Contato e newsletter sem nenhuma requisição, e a tela diz isso | passou | `yarn test:e2e` (`contato.spec.js`) |

**No fim da fase, tudo de novo:** `yarn test` 73 de 73; `yarn test:db` `PASS`; `yarn test:e2e` 139 passaram e 7 não se aplicam (menu do celular a 1440 px).

**Conferência:** um agente, uma rodada, 22 itens conferidos nas 7 telas. A primeira tentativa caiu com um reinício da máquina e foi refeita. Dois achados pequenos no menu do celular, confirmados e corrigidos, cada um com teste:
- tocar no espaço vazio do cabeçalho não fechava o menu;
- com o celular deitado, "Agendar Horário" ficava fora da tela, sem rolagem (já era assim antes da fase).

## Fase 3: agenda do barbeiro

Branch `feat/evolucao-3-agenda`. Migração no projeto real: `20261227093720_agenda`.

| Pronto quando | Estado | Prova |
|---|---|---|
| Da confirmação à agenda em um toque, com o próprio horário visível a 390 px | passou | `yarn test:e2e` (`agenda.spec.js`), inclusive com dois horários no mesmo dia; refeito no projeto real: [390 px](capturas/fase-3-agenda-390.png), [1440 px](capturas/fase-3-agenda-1440.png) (esta, do banco local) |
| O segundo visitante vê só "Reservado", e a resposta não traz nome, serviço nem id | passou | `yarn test:integration` e `yarn test:e2e`; por fora, o corpo recebido tem só `kind`, `starts_at` e `ends_at` |
| Exemplos iguais aos da tabela, em dia par, ímpar e sábado | passou | `yarn test:db`; o conferente transcreveu a tabela à parte e comparou com o banco e com a tela: 0 diferenças |
| Agenda com conteúdo às 21h de segunda e no domingo | passou | `yarn test:db` e `yarn test:e2e` |
| Gerar duas vezes não duplica | passou | `yarn test:db`; por fora, 81 linhas com a mesma soma MD5 antes e depois |

**No fim da fase, tudo de novo:** `yarn test` 89 de 89; `yarn test:db` 228 asserções, `PASS`; `yarn test:integration` 19 de 19; `yarn test:e2e` 172 passaram e 8 não se aplicam (7 do menu do celular a 1440 px e 1 que só vale para um dos barbeiros).

**Projeto real:** funções, tabelas, restrições, permissões, tarefas e exemplos iguais aos do banco local (somas MD5). Agendamento completo até a agenda feito no site com o banco real, e apagado depois. `node scripts/consultar-banco.mjs`: `has_examples: true`. Avisos de segurança: só os esperados. A tarefa `exemplos` rodou sozinha às 10:07 UTC de 27/12/2026, `succeeded` em `cron.job_run_details`.

**Conferência:** dois agentes, uma rodada. O do banco não achou nada. O do site achou três pontos, confirmados e corrigidos, cada um com teste:
- com dois horários no mesmo barbeiro e dia, a tela parava no primeiro, e não no que a pessoa acabou de marcar;
- dentro da agenda, o link do rodapé podia deixar o próprio horário fora da tela;
- a confirmação de um horário de dia passado oferecia uma agenda que não o mostra mais: o botão some nesse caso.

## Fase 4: controle do dia

Branch `feat/evolucao-4-controle`. Migração no projeto real: `20261227101552_controle`.

| Pronto quando | Estado | Prova |
|---|---|---|
| Marcar, desfazer e bloquear continuam depois de recarregar | passou | `yarn test:e2e` (`agenda.spec.js`); refeito no projeto real: [390 px](capturas/fase-4-controle-390.png), [1440 px](capturas/fase-4-controle-1440.png) (esta, do banco local) |
| O horário bloqueado some do agendamento da mesma pessoa e continua livre para outra | passou | `yarn test:integration` e `yarn test:e2e`; por fora, 36 listas de horários comparadas com um cálculo separado: 0 diferenças |
| 2 cortes e 1 combo: 3 clientes, 0 faltas, R$ 85,00; uma falta: R$ 60,00; desfeita, volta | passou | `yarn test` (`daySummary.test.js`) e `yarn test:e2e`; o conferente repetiu na agenda do Pedro de sábado, 2 de janeiro |
| Um visitante não lê nem altera marcas e bloqueios de outro | passou | `yarn test:db` e `yarn test:integration`; por fora, pela API, em tabela e em função |

**No fim da fase, tudo de novo:** `yarn test` 106 de 106; `yarn test:db` 381 asserções, `PASS`; `yarn test:integration` 29 de 29; `yarn test:e2e` 196 passaram e 8 não se aplicam.

**Projeto real:** funções, tabelas, restrições, permissões, tarefas e exemplos iguais aos do banco local (somas MD5). Agendar, marcar falta, bloquear e recarregar feitos no site com o banco real, e apagados depois. Avisos de segurança: só os esperados, agora também para as tabelas e funções novas.

**Conferência:** dois agentes, uma rodada. Cinco achados pequenos, confirmados e corrigidos:
- marcar um agendamento vencido no instante da limpeza dava *deadlock*, que chegava como erro 500. Refeito o mesmo ataque: 0;
- com a resposta perdida no caminho, o aviso dizia "não foi salva" mesmo quando tinha sido;
- com o usuário apagado e a tela aberta, ficavam na tela as marcas do anterior;
- com a tela aberta de um dia para o outro, o aviso pedia para conferir uma lista que não se atualizava;
- voltando pelo teclado, os botões dos barbeiros paravam atrás do cabeçalho.

## Fase 5: meus horários

Branch `feat/evolucao-5-meus-horarios`. Migração no projeto real: `20261227110809_meus_horarios`.

| Pronto quando | Estado | Prova |
|---|---|---|
| Remarcar muda a agenda do barbeiro e libera o horário antigo | passou | `yarn test:db` e `yarn test:e2e` (`meus-horarios.spec.js`); refeito no projeto real: 28/12 às 16:00 virou "Livre" e 29/12 às 10:00, "VOCÊ MARCOU ESTE". [390 px](capturas/fase-5-meus-horarios-390.png), [1440 px](capturas/fase-5-remarcar-1440.png) (esta, do banco local) |
| Com 1h59, cancelar e remarcar falham também na chamada direta | passou | `yarn test:db`, no limite exato de 2 horas; por fora, pela API, `TOO_LATE` |
| Um visitante não cancela nem remarca o horário de outro | passou | `yarn test:db`; por fora, a resposta é a mesma de um horário que não existe, inclusive no tempo |
| O menu cabe em uma linha a 969, 1024 e 1440 px | passou | `yarn test:e2e`, com a fonte real; menor folga: 29 px, a 969 |

**No fim da fase, tudo de novo:** `yarn test` 137 de 137; `yarn test:db` 620 asserções, `PASS`; `yarn test:integration` 42 de 42; `yarn test:e2e` 244 passaram e 8 não se aplicam. Depois das correções da conferência, `yarn test` e `meus-horarios.spec.js` de novo: 137 e 44, todos passaram.

**Projeto real:** funções, tabelas, restrições, permissões, tarefas e exemplos iguais aos do banco local (somas MD5). A primeira chamada da migração passou de 60 segundos sem resposta; conferido que nada tinha entrado, foi repetida. Agendar, remarcar, ver na agenda e cancelar feitos no site com o banco real, e apagados depois. Avisos de segurança: só os esperados, agora também para as três funções novas.

**Conferência:** dois agentes, uma rodada. O do banco não achou nada: cerca de 14 mil chamadas simultâneas, sem erro 5xx nem *deadlock*. O do site achou dois pontos, confirmados e corrigidos, cada um com teste:
- num celular com pouca altura, o aviso de falha ao remarcar ficava fora da tela;
- quem saía e voltava no meio de uma gravação via o horário antigo.

## Fase 6: lembrete contra faltas

Branch `feat/evolucao-6-lembrete`. Sem mudança no banco.

| Pronto quando | Estado | Prova |
|---|---|---|
| O `.ics` tem data, hora, fuso e duração certos e abre num leitor de calendário | passou | `yarn test` (`calendar.test.js`) e `yarn test:e2e` (`lembrete.spec.js`); por fora, 48 arquivos baixados do site, com o aparelho em 4 fusos, lidos com `icalendar` e `vobject` e comparados com o banco: 0 diferenças |
| O link do Google abre com os mesmos dados | passou, até a porta do Google | os 48 links decodificados têm os mesmos dados, e abrem em outra aba. A página do Google pede login e não foi aberta: está na lista do Lucas |
| Nenhuma requisição ao mostrar o balão | passou | `yarn test:e2e`; baixar o `.ics` também não faz nenhuma |

Capturas: [390 px](capturas/fase-6-lembrete-390.png), [1440 px](capturas/fase-6-lembrete-1440.png).

**No fim da fase, tudo de novo:** `yarn test` 155 de 155; `yarn test:db` 620 asserções, `PASS`; `yarn test:integration` 42 de 42; `yarn test:e2e` 266 passaram e 8 não se aplicam. Depois da correção da conferência, `lembrete.spec.js` e `paginas.spec.js` de novo: todos passaram.

**Conferência:** um agente, uma rodada, 22 itens. Um achado pequeno, confirmado e corrigido com teste: a confirmação deixada aberta de um dia para o outro ainda dizia "amanhã". A página de privacidade passou a dizer o que acontece com o que a pessoa salva no próprio calendário.

**Limite que fica:** quem salva no calendário e depois remarca ou cancela continua com o evento antigo lá. Pelo `.ics`, alguns calendários atualizam o mesmo evento; pelo Google, é criado outro.

## Fase 7: convite ao dono

Branch `feat/evolucao-7-convite`. Sem mudança no banco.

| Pronto quando | Estado | Prova |
|---|---|---|
| O convite aparece depois da agenda, a 390 e 1440 px, sem cobrir nada | passou | `yarn test:e2e` (`convite.spec.js`); na conferência, também a 320, 768, 1024 e 844x390. Capturas: [390 px](capturas/fase-7-convite-390.png) (com o banco real), [1440 px](capturas/fase-7-convite-1440.png) |
| Com `SYNAPSE_LIVE` em `false`, não há link do Synapse na tela. Com `true`, os dois lugares apontam para ele | passou | `yarn test` (`links.test.js`) e `yarn test:e2e`; com `true`, numa cópia do projeto com só essa linha trocada, `convite.spec.js` e `paginas.spec.js` a 390 px, e a conferência no navegador em 11 endereços |

**Synapse:** em 27/12/2026, `curl` em `https://dlk-systems.pages.dev/` devolveu 404. Por isso `SYNAPSE_LIVE` fica em `false`. Para ligar, basta trocar essa linha em `src/config/links.js`: os testes acompanham.

**No fim da fase, tudo de novo:** `yarn test` 158 de 158; `yarn test:db` 620 asserções, `PASS`; `yarn test:integration` 42 de 42; `yarn test:e2e` 293 passaram, 8 não se aplicam e 1 falhou. A falha era do teste novo "sem internet", que não esperava o site terminar de verificar a rede. Corrigido o teste, ele passou 8 vezes seguidas em cada largura, e o grupo dele (`paginas`, `exemplos`, `contato` a 1440 px) passou inteiro.

**Conferência:** dois agentes, uma rodada: um no convite (15 itens), outro na jornada inteira das sete fases (18 itens). Quatro achados, confirmados e corrigidos; as correções foram reconferidas pela sessão principal, e não por outro agente:

- Quando o arquivo da próxima tela não carregava, o botão ficava mudo. Agora, se o site foi publicado de novo com a aba aberta, o endereço abre por inteiro; sem internet, aparece um aviso e nada do que a pessoa escolheu se perde. Vale também para a confirmação logo depois de gravar.
- O aviso do limite prometia "Cancelar em Meus horários" mesmo com menos de 2 horas, quando já não dá para cancelar. Agora diz "Ver meus horários".
- Voltando pelo teclado, o foco parava atrás do cabeçalho no convite.
- O README dizia que a sessão anônima só nasce ao confirmar; ela também nasce ao abrir a agenda.

**No projeto real:** jornada completa a 390 px (agendar, balão, Google, `.ics`, agenda com "Você marcou este", convite, cancelar), sem erro. O usuário criado foi apagado por id: sobraram 0 agendamentos de visitante e 81 exemplos. As duas tarefas agendadas só têm execuções `succeeded`.

**Teste intermitente:** a execução `52099531969`, na branch da fase 6, falhou em "tocar no logo ou em Home leva ao topo", porque o teste rolava a página antes de ela montar. O teste foi corrigido nesta fase; nas branches 1 a 6 ele ainda pode falhar de vez em quando, e basta rodar de novo.

## Assinatura do rodapé

Pedido do Lucas em 27/12/2026: trocada pela Traço escura com a logo DLK, do pacote dele. Conferida lado a lado com a faixa oficial de 375 px e medida a 320, 375 e 1440 px: 40 px de altura, quadrado de 29 px em y = 5, sem estouro. Capturas em [`docs/assinatura/`](../assinatura/).

## O que só o Lucas confere

- [ ] Fase 1: o fluxo inteiro no próprio celular.
- [ ] Fase 1: no GitHub, trocar o endereço em *About* do repositório, que ainda é o antigo.
- [ ] Fase 2: o tom dos textos de aviso no Contato, na newsletter e nos botões.
- [ ] Fase 3: se a passagem de cliente para barbeiro causa o efeito desejado.
- [ ] Fase 4: se o resumo (clientes, faltas e previsto) é o que um dono olharia primeiro.
- [ ] Fase 5: fechar e reabrir o navegador do próprio celular e achar o horário em "Meus horários".
- [ ] Fase 6: salvar de verdade no iPhone (Safari e Chrome) e no Android, pelos dois botões, e abrindo o site por dentro do WhatsApp ou do Instagram.
- [ ] Fase 7: o texto do convite. Quando o Synapse estiver no ar, trocar `SYNAPSE_LIVE` para `true` em `src/config/links.js`.
- [ ] Depois de publicar: recarregar uma página interna no endereço real e ver se os ícones aparecem.
- [ ] Depois de publicar com o Synapse no ar: o caminho completo, do site ao Synapse.
- [ ] Depois de publicar: em **Actions → Manter acordado**, desligar e religar a tarefa, para os avisos de falha chegarem no seu e-mail.
