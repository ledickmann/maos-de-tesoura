# Evolução do Mãos de Tesoura: agendamento de verdade com Supabase

Plano para uma sessão de construção que **não viu a entrevista**. Tudo o que muda o resultado está decidido aqui. Conferido no código em 27/12/2026, commit `59dedcf` da `develop` (mesmos arquivos da `main` publicada).

**A construção foi autorizada em 27/12/2026**, com os ajustes de execução da seção "Orquestração". As decisões abaixo não mudaram.

## Contexto

O Mãos de Tesoura é o site de demonstração de uma barbearia fictícia, ligado ao site profissional do Lucas. Quem abre é dono de negócio local, quase sempre no celular. Hoje a demonstração quebra no ponto principal: o botão do topo mostra "Função Não implementada", o agendamento para na etapa dos dados e recarregar uma página interna dá 404.

**Resultado esperado:** o dono agenda como se fosse cliente, passa com um toque para o lado do barbeiro, vê o próprio horário na agenda e pensa **"eu controlaria meu dia por aqui"**.

## Decisões do Lucas (não reabrir)

| Assunto | Decisão |
|---|---|
| Lado do barbeiro | Entrada com um toque, sem senha. O visitante vê o próprio agendamento e os de exemplo. Os de outros visitantes aparecem só como "Reservado", sem nome nem serviço |
| Dados do visitante | **Só o nome**, com aviso de demonstração. Telefone, e-mail e observações saem do formulário |
| Prazo | Apagado sozinho **7 dias** depois de criado |
| Depoimentos e números | Ficam, com etiqueta visível de exemplo, sem a palavra "reais" e com valores iguais nas duas páginas |
| Contato e newsletter | **Demonstração honesta** prevalece: funcionam na tela e dizem que nada foi enviado. WhatsApp e telefone só mostram aviso. Instagram e Street View saem. As três políticas viram uma página de privacidade. O e-mail pessoal sai |
| Links para o Lucas | GitHub (`https://github.com/ledickmann`) e Synapse, o site profissional. Produção do Synapse: `https://dlk-systems.pages.dev/`, **ainda fora do ar** |
| Agenda | Visão do dia, por barbeiro, com troca de barbeiro e de dia |
| Controle do dia | Marcar atendido ou faltou, bloquear horário e resumo do dia. Vale só para quem mexeu. **Sem** encaixe de cliente |
| Meus horários | Ver, cancelar e remarcar no mesmo aparelho, com antecedência de 2 horas |
| Lembrete | Botão de calendário e exemplo da mensagem. Nada é enviado |
| Convite ao dono | Completo no fim da agenda e uma linha discreta no rodapé |
| Testes | Navegação, regras e banco |
| Supabase | O Lucas cria o projeto no painel; a construção cria as tabelas pelo conector |

**Regras que o Lucas confirmou no resumo**
1. Agenda de hoje até 6 dias à frente. O campo de data vira botões com os dias.
2. Segunda a sexta, 9h às 19h; sábado, 8h às 17h; domingo fechado. Grade de 30 minutos. O serviço ocupa blocos inteiros: 45 minutos ocupam dois.
3. Até 2 horários futuros por visitante.
4. Com o servidor fora, o site abre normalmente. Só as telas que usam a agenda mostram aviso com "Tentar de novo".
5. Uma tarefa no GitHub consulta o banco algumas vezes por dia.
6. A assinatura do rodapé passa a ser a **Traço escura com a logo DLK** e o texto "Developer | Lucas Elias Dickmann", do pacote de assinaturas do Lucas, com link para `ledickmann`. Decisão dele em 27/12/2026, no lugar de mudar só o usuário no link.

**Detalhes que decidi sem perguntar** (pequenos e fáceis de desfazer)
- O primeiro horário oferecido começa pelo menos 30 minutos depois de agora.
- Remarcar só aceita dias até o 6º dia depois da criação, para o prazo de 7 dias nunca apagar um horário antes da data.
- Fuso sempre `America/Sao_Paulo`, no site e no banco. Feriados não são tratados.
- Cancelar apaga a linha. Não fica histórico.
- O lint continua fora: exige outra dependência e não foi pedido.

## O que existe e será aproveitado

- **Etapas e visual do agendamento:** `src/views/BookingView.vue` (`.step`, `.time-slot`, `.professional-card`, `.confirmation-summary`).
- **Componentes:** `ErrorMessage.vue` (tem `title`, `message` e o evento `retry`), `LoadingSpinner.vue`, `NotificationSystem.vue`, com `stores/notification.js`.
- **Estilo:** tokens de `_variables.scss`, mixins `down`/`up`, `.btn*` e `.form-*`. A etiqueta de exemplo vira o componente `ExampleTag.vue`, com o visual de `.section-tag` (`HomeView.vue:508`), que hoje só vale dentro de `.about-content`.
- **Utilitário:** `formatPrice` em `src/utils/format.js`.
- **`CLAUDE.md`** da branch `claude/new-session-ltb6dk`: vale, proíbe o link da sessão no GitHub. Trazido como está antes da fase 1.
- **`backup/develop-2026-10-19`:** nada a aproveitar. A galeria repete duas fotos, e o fluxo é mais simples que o atual.

## Defeitos da auditoria

Os 19 da seção 14 de `docs/ux-audit/AUDIT.md` continuam no código, mas **as linhas de lá são antigas**. Atuais:

| Defeito | Onde está hoje | Fase |
|---|---|---|
| B1, B2, B4: confirmação nunca aparece, sem botão de envio | `BookingView.vue:116-190`, `:194`, `:233`; `stores/booking.js:120` | 1 |
| B3: validação lê campos que não existem | `utils/validation.js:42-56`; `stores/booking.js:74-85` | 1 |
| B5: datas em UTC | `BookingView.vue:277-280`; `validation.js:22`; `booking.js:138` | 1 |
| B6: horários fixos, com domingo e passado | `booking.js:56-71`, `:99-112` | 1 |
| B7: foto que nunca aparece | `BookingView.vue:48-50`; `booking.js:31`, `:40`, `:49` | 1 |
| B8: botões "não implementada" | `BannerComponent.vue:22`, `:39`; `HomeView.vue:194`, `:251`; `ServicosView.vue:55`, `:95`, `:199`; `AboutView.vue:190`, `:213`; `ContatoView.vue:237`, `:326`; `FooterComponent.vue:45-52`, `:166-168`, `:256-263` | 1 |
| B9, B10: dois avisos no card; volta sem saída | `HomeView.vue:24`, `:35`; `BookingView.vue:240-249` | 1 |
| B11, B12: `href="#"` e página abre no meio | `HeaderFloating.vue:6`, `:16`, `:32`; `FooterComponent.vue:46`, `:61`, `:76-79`; `router/index.js:3` | 1 |
| B13: mesmo serviço com dados diferentes | `FooterComponent.vue:214-244`; `ServicosView.vue:121-193`; `stores/services.js:5-65` | 1 |
| B14, B17, B18: escuta acumulada, escolha apagada, estado pela metade | `BookingView.vue:391-401`, `:288-299`, `:273` | 1 |
| B16: recarregar dá 404 | `router/index.js:4`; não há `404.html` | 1 |
| B15: assunto e limite do contato sem validação | `ContatoView.vue:78-115`; `validation.js:64-85` | 2 |
| B19: menu não fecha ao tocar fora | `HeaderFloating.vue:50-101` | 2 |

---

## Arquitetura

```
Site estático (GitHub Pages) ── chave pública ──► Supabase
  catálogo e textos no código                      sessão anônima (sem e-mail nem senha)
  supabase-js só nas telas de agenda               tabelas com RLS + funções que validam tudo
```

- **Identidade do visitante:** login anônimo do Supabase, criado só ao confirmar um horário ou abrir a agenda. O visitante anônimo usa o papel `authenticated` ([documentação](https://supabase.com/docs/guides/auth/auth-anonymous)).
- **Gravação só por função.** Nenhuma tabela aceita `insert`, `update` ou `delete` direto do site.
- **Horário em dobro é impedido pelo banco**, por restrição de exclusão, e não pela tela.
- **O catálogo exibido fica no código** (`src/data/catalog.js`), para o site abrir sem servidor. O banco tem o mínimo para validar, e um teste compara os dois.

### Tabelas (schema `public`, RLS ligado em todas)

| Tabela | Colunas principais | Acesso direto do site |
|---|---|---|
| `services` | `id smallint`, `name`, `duration_min`, `price_cents` | nenhum |
| `professionals` | `id smallint`, `name` | nenhum |
| `professional_services` | `professional_id`, `service_id` (chave dupla) | nenhum |
| `bookings` | `id uuid`, `visitor_id` → `auth.users` (`on delete cascade`), `is_example`, `customer_name` (2 a 40), `customer_phone` (só exemplo), `service_id`, `professional_id`, `starts_at`, `ends_at`, `created_at` | `authenticated` **lê** só `visitor_id = (select auth.uid())` |
| `visitor_marks` (fase 4) | chave dupla `visitor_id` + `booking_id` (as duas com `on delete cascade`), `status` `attended`/`no_show`, `created_at` | `authenticated` lê só as próprias |
| `visitor_blocks` (fase 4) | `id`, `visitor_id`, `professional_id`, `starts_at`, `ends_at`, `created_at`, único por visitante, barbeiro e início | `authenticated` lê só os próprios |

Regras de `bookings`:

```sql
check (is_example = (visitor_id is null)),
check (is_example or customer_phone is null),
foreign key (professional_id, service_id) references public.professional_services,
constraint bookings_sem_sobreposicao
  exclude using gist (professional_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
```

`ends_at` é o fim da ocupação: início mais a duração arredondada para cima em blocos de 30 minutos. Precisa da extensão `btree_gist`, no schema `extensions`.

**Permissões:** a primeira migração começa tirando os acessos automáticos (`alter default privileges ... revoke`). Logo depois de cada `create table`: `revoke all` para `anon` e `authenticated`, RLS ligado e só o `grant select` da tabela acima. Não confiar no padrão da plataforma, [que está mudando](https://supabase.com/docs/guides/api/securing-your-api).

### Funções

Todas `security definer`, com `set search_path = ''`, nomes completos de tabela e `revoke execute ... from public, anon, authenticated` antes do `grant`. Erros saem como `raise exception` com o código na mensagem.

| Função | Quem chama | O que faz | Fase |
|---|---|---|---|
| `get_free_slots(service, professional)` | `anon`, `authenticated` | Todos os inícios livres dos 7 dias, em uma chamada. Na fase 4, desconta os bloqueios de quem chama | 1 |
| `book(id, service, professional, starts_at, name)` | `authenticated` | Valida nome, serviço do barbeiro, grade, funcionamento, janela e limite de 2 | 1 |
| `ping()` | `anon` | Faz uma consulta real e devolve `jsonb` com horários livres, total de horários e a última limpeza **com sucesso**. Na fase 3, também diz se há exemplos no próximo dia aberto | 1 |
| `get_day_agenda(professional, day)` | `authenticated` | `jsonb` com linhas `own`, `example` e `reserved`; na fase 4, `blocked`. Em `reserved` só saem início e fim, sem id | 3 |
| `set_mark(booking, status)` | `authenticated` | Marca ou desfaz (`null`), em agendamento próprio ou de exemplo, a qualquer hora | 4 |
| `set_block(professional, starts_at, blocked)` | `authenticated` | Bloqueia ou libera um bloco livre de 30 minutos, com limite de 40 | 4 |
| `cancel_booking(id)` | `authenticated` | Só o próprio, com 2 horas ou mais | 5 |
| `get_reschedule_slots(id)` | `authenticated` | Inícios livres, ignorando o horário atual do próprio agendamento e descontando os próprios bloqueios | 5 |
| `reschedule(id, starts_at)` | `authenticated` | Só o próprio, com 2 horas ou mais; mesmas validações; apaga a marca antiga | 5 |

`jsonb` em `ping` e `get_day_agenda` é de propósito: elas ganham campos em outras fases, e o Postgres não troca o tipo de retorno sem apagar a função.

Ordem dentro de `book`, que evita erro:
1. Sem sessão: `NO_SESSION`. Quando a sessão já expirou, a chamada nem entra na função e volta como 401: `bookingApi.js` trata 401 como `NO_SESSION` também.
2. Trava por visitante (`pg_advisory_xact_lock`).
3. Procura o `id`, que vem do site (`crypto.randomUUID()`). Mesmo visitante e mesmos dados: devolve o agendamento que já existe, então dois toques não duplicam. Dados diferentes ou outro dono: `ID_REUSED`.
4. Valida nome, serviço do barbeiro, grade, funcionamento, janela e limite de 2. Horário bloqueado pelo próprio visitante: `INVALID_SLOT`.
5. Trava por barbeiro e dia, sempre depois da trava do visitante. **Sem ela, duas gravações simultâneas podem terminar em *deadlock***, que chega ao site como erro 500 e pareceria servidor fora.
6. Grava. `exclusion_violation` e `deadlock_detected` viram `SLOT_TAKEN`; `foreign_key_violation` do visitante (usuário já apagado, com sessão ainda válida) vira `NO_SESSION`.

`reschedule` e `set_block` pegam as duas travas, na mesma ordem de `book`; a geração de exemplos usa só a de barbeiro e dia. `set_mark` e `set_block` também traduzem usuário apagado para `NO_SESSION`.

No site: um `id` novo a cada mudança de escolha **ou de nome**. Se vier `ID_REUSED`, abrir a confirmação daquele `id`. Se a resposta não chegar em 8 segundos, procurar esse `id` em `bookings` **antes** de deixar tentar de novo; se existir, ir para a confirmação.

Códigos: `SLOT_TAKEN`, `INVALID_SLOT`, `INVALID_NAME`, `LIMIT_REACHED`, `TOO_LATE`, `NOT_FOUND`, `NO_SESSION`, `ID_REUSED`, `BLOCK_LIMIT` (40 bloqueios).

**Schema `private`** (não exposto): horário de funcionamento, grade, regra das 2 horas, geração de exemplos e limpeza. As que dependem da hora, inclusive as duas tarefas abaixo, recebem `(p_now timestamptz default now())` desde a criação, para os testes não falharem à noite nem no domingo.

**Duas tarefas separadas no `pg_cron`, de hora em hora**, para um erro nos exemplos nunca parar a limpeza:
- **`private.cleanup()`** (fase 1): apaga agendamentos de visitante com mais de 7 dias e, em seguida, usuários anônimos com mais de 7 dias que não tenham agendamento. Na fase 4, a função é substituída para também apagar marcas e bloqueios antigos e só apagar usuários sem nenhum dos três.
- **`private.seed_examples()`** (fase 3): apaga exemplos de dias passados e gera os de hoje até +7, com `on conflict do nothing`. A migração já roda uma vez. De hora em hora, a agenda se recompõe sozinha depois de uma pausa.

### Se o servidor estiver fora

- **O que o visitante vê:** Home, Serviços, Sobre, Contato e Privacidade abrem normalmente. Em agendamento, agenda e meus horários aparece o `ErrorMessage`: "A agenda está fora do ar agora. O resto do site continua funcionando. Tente de novo em alguns minutos." As escolhas já feitas ficam na tela.
- **Quando:** falha de rede, 8 segundos sem resposta ou erro 5xx.
- **Para evitar a pausa:** `.github/workflows/manter-acordado.yml` chama `ping()` 4 vezes por dia, fora da hora cheia, e **falha** se a resposta não vier, se a limpeza estiver parada há mais de 1 dia ou se sobrarem menos de 10% dos horários. A documentação diz que "algumas consultas por dia" [normalmente bastam](https://supabase.com/docs/guides/platform/free-project-pausing); **não é garantia**.
- **Limite conhecido:** em repositório público, o GitHub desliga tarefas agendadas após 60 dias sem atividade. O Supabase avisa por e-mail cerca de uma semana antes de pausar. Para religar: Actions → a tarefa → *Enable workflow*; no Supabase, *Resume project* (até 1 ano). Isso entra no README.

### Arquivos novos

| Arquivo | Papel |
|---|---|
| `src/data/catalog.js` | Fonte única de serviços, equipe e números de exemplo |
| `src/config/links.js` | `GITHUB_URL`, `SYNAPSE_URL` e `SYNAPSE_LIVE = false` |
| `src/utils/dates.js` | Dias, horários e formatação no fuso de São Paulo, sem biblioteca |
| `src/services/bookingApi.js` | Único arquivo que fala com o Supabase: importa o cliente sob demanda, aplica o limite de 8 s e traduz os erros |
| `.env` (versionado) | Só `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`, que são públicas. `.env.local` já é ignorado e serve para o banco local |
| `scripts/spa-fallback.mjs` | Depois do build, copia `index.html` para `404.html` e para `<rota>.html` de cada rota fixa |
| `supabase/` | `config.jsonc` (é o que a CLI 3.8.0 cria, não `config.toml`), `migrations/` e `tests/` |
| `tests/unit`, `tests/integration`, `tests/e2e` | Vitest e Playwright |
| `.github/workflows/testes.yml`, `manter-acordado.yml` | Testes a cada push e PR; consulta periódica |

**Dependências:** `@supabase/supabase-js` 2.x; de desenvolvimento, `vitest` **4.x** (a 5 exige Vite 6.4 ou mais, e o projeto usa a 6.2.2) e `@playwright/test` **1.63.0** (mesma versão do navegador já instalado no ambiente). O `supabase-js` atual exige Node 22: atualizar o README.

---

## Preparação: o que só o Lucas faz (antes da fase 1)

No painel, em `https://supabase.com/dashboard`:

1. **New project**, na sua organização gratuita. A conta tem vaga no limite grátis, sem mexer em nenhum outro projeto.
2. Nome `maos-de-tesoura`, região **South America (São Paulo)**. Gere a senha do banco e guarde no seu gerenciador de senhas. **Não cole a senha no chat.**
3. Deixe *Enable Data API* **ligada**: é por ela que o site conversa com o banco. Se aparecer *Automatically expose new tables*, deixe **desligada**.
4. **Authentication → Sign In / Providers:** ligue *Allow anonymous sign-ins* e desligue o provedor *Email*. Deixe ligada a opção que permite novos usuários.
5. Se algum passo pedir cartão ou mostrar custo, **pare** e avise a sessão.
6. O Lucas avisa que o projeto existe. A sessão mostra o `ref` que o conector achou e **espera a autorização por escrito** para gravar nele. Só depois busca o endereço e a chave **pública**.
7. Aprove o cartão que libera o endereço `<projeto>.supabase.co` na rede da sessão.

**Antes de iniciar qualquer workflow, com o Lucas presente**, a sessão testa o caminho inteiro no projeto novo:
- pelo conector, a **primeira migração de verdade** (`alter default privileges`, extensões e schema `private`), com o arquivo já no repositório;
- por `execute_sql`, uma tabela temporária com `grant select`, uma linha gravada e apagada;
- login anônimo e leitura de `/rest/v1/<tabela temporária>`, que prova a Data API. A raiz `/rest/v1/` responde 401 para a chave pública mesmo com tudo certo;
- remoção da tabela temporária, também por `execute_sql`, para não sujar o histórico de migrações. São **duas remoções seguidas** (a linha e a tabela), para saber se cada uma pede confirmação.

Quando nada mais depender do Lucas, a sessão escreve "pode sair".

Se alguma ferramenta pedir confirmação, o Lucas libera nesse momento, para a construção não parar de madrugada esperando. Se apagar sempre pedir confirmação, a limpeza dos testes passa a usar uma função `private` própria.

---

## Fases

**Branches:** a construção parte da branch deste plano. Cada fase tem a sua (`feat/evolucao-1-basico`, `feat/evolucao-2-conteudo`…), criada a partir da anterior. O Lucas abre os PRs para a `develop` **na ordem** e usa *Create a merge commit*, não *squash*, porque uma branch contém a anterior. Se o ambiente impuser uma branch única, fazer as fases nela, em ordem, e avisar.

**Durante a fase:** commit e push a cada parte que passar nos testes, com o `PROGRESSO.md` em dia. Só o que foi enviado sobrevive se a máquina for reciclada.

**No fim de cada fase:** testes verdes, conferência dos agentes, migração aplicada no projeto real, README atualizado, `docs/evolucao/PROGRESSO.md` (fase, commit, provas, pendências do Lucas), commit e push. Depois, seguir para a próxima. O texto do PR vai no chat.

**Migrações só acrescentam:** tabela nova, função nova ou `create or replace` com os mesmos parâmetros e retorno. O site publicado continua funcionando mesmo com o banco uma fase à frente. Depois de aplicar pelo conector, renomear o arquivo local para a versão que ele registrou, antes do commit.

### Fase 1: o básico funciona

**O que muda**
- **Banco:** `services`, `professionals`, `professional_services`, `bookings`, `get_free_slots`, `book`, `ping` e `private.cleanup()` com a tarefa no `pg_cron`. Dados iniciais iguais aos de `stores/services.js:5-65` e `stores/booking.js:26-54`. Pedro faz só os serviços 1 e 3.
- **Agendamento em 4 etapas** em `/booking`: serviço, barbeiro, dia e hora, nome.
  - Sem serviço escolhido, a etapa 1 lista os quatro, em vez de mandar para outra página.
  - Dias em botões no estilo de `.time-slot`, com o primeiro dia **que tem horário livre** já marcado. Domingo e dias lotados ficam desabilitados. Se nenhum dia tiver vaga: "Todos os horários deste barbeiro estão ocupados. Escolha outro ou volte amanhã."
  - Trocar serviço, barbeiro ou dia limpa só a hora. Se o barbeiro não faz o serviço novo, ele também é limpo, como já faz `booking.js:151-159`. Tocar no mesmo barbeiro não apaga nada.
  - Etapa final: resumo, campo "Seu nome", aviso "Isto é uma demonstração. Pode usar um nome inventado. O nome e o horário são apagados em 7 dias." com link para `/privacidade`, e o botão "Confirmar agendamento".
  - `SLOT_TAKEN`: "Alguém acabou de marcar esse horário. Escolha outro.", lista recarregada e nome preservado.
  - `LIMIT_REACHED`: "Esta demonstração permite 2 horários por pessoa. Eles são apagados em até 7 dias."
- **Confirmação** em `/booking/confirmacao/:id`, que lê o agendamento no banco e por isso sobrevive ao recarregar. Diz "Horário marcado" e "Demonstração: não há atendimento de verdade". Se não encontrar, explica e oferece agendar de novo.
- **Sessão:** se o usuário anônimo já foi apagado, entrar de novo e repetir a chamada uma vez.
- **Todos os botões de agendar** (B8) abrem `/booking`; os que têm serviço já o levam escolhido, inclusive os 4 links do rodapé. O card da Home deixa de ser clicável, e só o botão age.
- **Botões sem função:** Instagram (`FooterComponent.vue:45-52`) e Street View (`ContatoView.vue:237-240`) saem. As três políticas (`FooterComponent.vue:166-168`) viram um link para `/privacidade`: o nome e o horário, a sessão anônima no aparelho, os dados técnicos que o Supabase registra (como o endereço IP), o prazo de 7 dias e como pedir para apagar antes. O pedido é pelo GitHub, que é público: informar só dia, hora e barbeiro, **sem o nome**.
- **Catálogo único**, sem o segundo de espera simulado. Home, Serviços, Sobre, rodapé e agendamento leem dele. Valem os textos mais completos de `ServicosView.vue:121-193`, com os ícones de `services.js`. Na equipe, valem os de `AboutView.vue:217-245`; somem a experiência e as notas de `booking.js:26-54`, que não aparecem em lugar nenhum e contradizem a Sobre. O card do barbeiro mostra nome e função, sem foto, porque a foto provisória é a mesma para os três.
- **Rolagem:** `scrollBehavior` no roteador leva ao topo e respeita o voltar.
- **Recarregar:** `scripts/spa-fallback.mjs` no comando `build`.
- **Usuário do GitHub:** `README.md:11`, `:63`; `AssinaturaTraco.vue:22`; `FooterComponent.vue:19`; `ContatoView.vue:187`.
- **`CLAUDE.md`**, trazido como está da branch citada (já feito, antes da fase).
- **Workflows** `testes.yml` e `manter-acordado.yml`.

**Pronto quando**
- [ ] A 390 px, do botão do topo da Home até "Horário marcado", só com toques e o nome.
- [ ] 10 visitantes simultâneos no mesmo horário, 20 vezes seguidas: exatamente 1 consegue e 9 recebem `SLOT_TAKEN`, sem nenhum erro 500.
- [ ] O terceiro horário da mesma pessoa é recusado, inclusive com chamadas simultâneas. Dois toques em "Confirmar" criam um só.
- [ ] O visitante B não lê a linha do A; sem sessão não se lê tabela nenhuma; gravar direto em qualquer tabela é recusado.
- [ ] Limpeza: linha com 7 dias e 1 minuto some, com 6 dias e 23 horas fica, e a tarefa aparece com sucesso em `cron.job_run_details` do projeto real. Para não esperar 1 hora, agendar de minuto em minuto, conferir e voltar para de hora em hora.
- [ ] Nenhum texto "não implementada" no código nem na tela; cada botão de cada página foi tocado.
- [ ] Recarregar cada rota, inclusive a confirmação e uma inexistente, abre a tela certa num servidor que imita o GitHub Pages.
- [ ] Domingo, horário passado e serviço que passaria do fechamento não aparecem nem são aceitos pela função.
- [ ] Com o Supabase bloqueado no navegador, as páginas abrem e o agendamento mostra o aviso.
- [ ] Nenhuma ocorrência de `github.com/ldickmann` ou `ldickmann.github.io` em `src/` e no README.

| Eu testo | Só o Lucas confere | Só depois de publicar |
|---|---|---|
| Fluxo a 390 e 1440 px, concorrência, RLS, servidor fora, varredura de chave secreta no repositório e no `dist/` | O fluxo no próprio celular; no GitHub, trocar o endereço em *About* do repositório, que ainda é o antigo | Recarregar no endereço real; ícones, bloqueados na rede da sessão; a tarefa agendada, que só roda na `main`. **Desligar e religar a tarefa em Actions**, para os avisos de falha irem para o Lucas: por padrão, vão para quem criou o arquivo |

### Fase 2: conteúdo honesto

**O que muda**
- **Depoimentos** (`HomeView.vue:155-156`): etiqueta "Exemplo" e subtítulo "Depoimentos de exemplo, para mostrar como ficaria".
- **Números** (`HomeView.vue:91-104`; `AboutView.vue:12-25`, `:81-98`): vêm do catálogo e ficam iguais: 16+ anos, 3000+ clientes, 96% de satisfação, 3 profissionais. Legenda "Números de exemplo".
- **Contato:** valida o assunto e o limite de 500 caracteres. Resposta: "Demonstração: sua mensagem não foi enviada. Num site real, ela chegaria ao dono." Sai "responderemos em breve" (`ContatoView.vue:22`).
- **Newsletter** (`FooterComponent.vue:192-211`): mesmo princípio, sem a espera simulada. Nada é gravado nem enviado.
- **WhatsApp** (`HomeView.vue:199`; `FooterComponent.vue:37`; `ContatoView.vue:205`), **telefone** (`FooterComponent.vue:97`; `ContatoView.vue:148`), **e-mail** (`FooterComponent.vue:112`; `ContatoView.vue:160`) e **"Como Chegar"** (`ContatoView.vue:229`) viram botões com o aviso "Demonstração: numa barbearia real, aqui abriria…". O telefone exibido passa a `(00) 00000-0000`, e o e-mail, a `contato@exemplo.com`. O e-mail pessoal também sai de `docs/ux-audit/PLAN.md` e de `screenshots/depois/metrics.json`; no histórico do Git ele continua, e o histórico não será reescrito.
- **Promessas de atendimento:** o horário do telefone (`ContatoView.vue:149`) fica igual ao funcionamento, sai "Resposta em até 24h" (`:164`), e a pergunta sobre agendamento (`:286`) cita só o site.
- **Menu do celular** fecha ao tocar fora.

**Pronto quando**
- [ ] Nenhum `wa.me`, `tel:` ou `mailto:` no `dist/`, e nenhum e-mail pessoal nos arquivos do repositório.
- [ ] Depoimentos e números têm a etiqueta visível sem rolar dentro da própria seção, a 390 px.
- [ ] Contato e newsletter não fazem nenhuma requisição e dizem isso na tela.

| Eu testo | Só o Lucas confere | Só depois de publicar |
|---|---|---|
| Requisições, validações, menu, textos nas duas larguras | O tom dos textos | Nada específico |

### Fase 3: agenda do barbeiro

**O que muda**
- **Banco:** `private.seed_examples()` com a tarefa própria, `get_day_agenda` e `ping()` verificando os exemplos.
- **Exemplos por barbeiro e dia**, com nomes fictícios só de primeiro nome e telefones `(00) 90000-00NN`. Nos dias pares do ano vale o modelo A; nos ímpares, o B:

| Barbeiro | Seg-sex A | Seg-sex B | Sábado |
|---|---|---|---|
| João | 9:00 corte, 10:30 corte + barba, 14:00 barba, 16:30 corte, 18:00 sobrancelha | 9:30 barba, 11:00 corte, 13:30 corte + barba, 15:30 corte, 17:30 barba | 8:30 corte, 10:00 corte + barba, 13:00 barba, 15:00 corte |
| Pedro | 9:30 corte, 11:00 corte + barba, 14:30 corte, 17:00 corte + barba | 10:00 corte + barba, 13:00 corte, 15:00 corte, 18:00 corte | 9:00 corte + barba, 11:00 corte, 14:00 corte |
| Carlos | 10:00 barba, 11:30 corte, 13:00 sobrancelha, 15:00 corte + barba, 17:30 corte | 9:00 corte + barba, 11:30 sobrancelha, 14:00 corte, 16:00 barba, 18:00 corte | 8:00 barba, 10:30 corte, 12:00 corte + barba, 15:30 corte |

- **Tela `/agenda`**, com `?barbeiro=` e `?dia=` no endereço para sobreviver ao recarregar:

```
 Agenda do dia            [Demonstração]
 [João] [Pedro] [Carlos]
 ‹   Segunda, 4 de janeiro   ›
 09:00  Rafael · Corte          [Exemplo]
        (00) 90000-0001
 09:30  VOCÊ MARCOU ESTE        (destaque)
        Ana · Corte
 10:00  Livre
 10:30  Bruno · Corte + Barba   [Exemplo]
 11:30  Reservado
```

- Vai de hoje até +6; domingo mostra "Fechado". Sem `?dia=` no endereço, abre em hoje ou, com a casa já fechada, no próximo dia aberto. O próprio agendamento usa `$secondary-tint` com borda `$secondary` e a tela rola até ele. Texto sempre escuro sobre fundo claro.
- **Entradas:** botão "Ver como o barbeiro recebe" na confirmação, já no barbeiro e no dia certos, e link "Lado do barbeiro (demonstração)" no rodapé.

**Pronto quando**
- [ ] Da confirmação à agenda em um toque, com o próprio horário em destaque visível a 390 px.
- [ ] Dois visitantes: o segundo vê o horário do primeiro só como "Reservado", e a resposta da rede não traz nome, serviço nem id.
- [ ] Os exemplos no banco são exatamente os da tabela, para um dia par, um ímpar e um sábado.
- [ ] A agenda abre com conteúdo às 21h de segunda e no domingo.
- [ ] Rodar a geração duas vezes não duplica nada.

| Eu testo | Só o Lucas confere | Só depois de publicar |
|---|---|---|
| Destaque, troca de barbeiro e dia, privacidade entre visitantes, `pg_cron` ativo no projeto real | Se a passagem de cliente para barbeiro causa o efeito desejado | A agenda recomposta no dia seguinte |

### Fase 4: controle do dia

**O que muda**
- **Banco:** `visitor_marks`, `visitor_blocks`, `set_mark`, `set_block`, `private.cleanup()` ampliada; `get_day_agenda`, `get_free_slots` e `book` passam a considerar os bloqueios de quem chama.
- **Tela:** "Atendido" e "Faltou" em cada cliente próprio ou de exemplo, com "Desfazer". "Bloquear" em horário livre futuro e "Liberar" no bloqueado. "Reservado" não tem botões e, se cair sobre um bloqueio, é ele que aparece.
- **Resumo no topo**, do barbeiro e do dia na tela: *clientes* = próprios + exemplos; *faltas* = os marcados "faltou"; *previsto* = preços dos clientes menos os das faltas. Se houver, uma linha "+N reservados por outros visitantes", fora da soma.
- **Aviso:** "O que você mudar aqui aparece só para você." A página de privacidade passa a citar marcas e bloqueios.

**Pronto quando**
- [ ] Marcar, desfazer e bloquear continuam lá depois de recarregar.
- [ ] O horário bloqueado some do agendamento da mesma pessoa e continua livre para outra.
- [ ] Num dia com 2 cortes e 1 combo: 3 clientes, 0 faltas, R$ 85,00. Marcando falta num corte: 3 clientes, 1 falta, R$ 60,00. Desfazendo, volta a R$ 85,00.
- [ ] Um visitante não lê nem altera marcas e bloqueios de outro.

| Eu testo | Só o Lucas confere | Só depois de publicar |
|---|---|---|
| Tudo acima, nas duas larguras e por teclado | Se o resumo é o que um dono olharia primeiro | Nada específico |

### Fase 5: meus horários

**O que muda**
- **Banco:** `cancel_booking`, `get_reschedule_slots`, `reschedule`.
- **Tela `/meus-horarios`:** lista os horários do aparelho, com "Remarcar" e "Cancelar". Cancelar pede confirmação na própria tela. Remarcar troca só dia e hora.
- Faltando menos de 2 horas, os botões dão lugar a "Faltam menos de 2 horas. Numa barbearia real, você ligaria para avisar."
- **Vazia:** "Nenhum horário marcado neste aparelho", com botão para agendar. Abrir sem sessão não cria usuário.
- **Entradas:** item "Meus horários" no menu (`HeaderFloating.vue:148`), no rodapé e na confirmação.
- A mensagem de `LIMIT_REACHED` passa a levar para esta tela, e a página de privacidade diz que dá para apagar cancelando.

**Pronto quando**
- [ ] Remarcar muda a agenda do barbeiro e libera o horário antigo.
- [ ] Com 1h59, cancelar e remarcar falham também quando a função é chamada direto.
- [ ] Um visitante não cancela nem remarca o horário de outro.
- [ ] O menu cabe em uma linha a 969, 1024 e 1440 px.

| Eu testo | Só o Lucas confere | Só depois de publicar |
|---|---|---|
| Regra das 2 horas, disputa por horário ao remarcar, menu | Fechar e reabrir o navegador do próprio celular e achar o horário | Nada específico |

### Fase 6: lembrete contra faltas

**O que muda** (sem mudança no banco)
- Na confirmação e em "Meus horários", dois botões: "Google Agenda" (link) e "iPhone e outros" (arquivo `.ics`). Título "Demonstração: Corte Masculino, Mãos de Tesoura". O nome da pessoa **não** vai no evento.
- Na confirmação, um balão com a etiqueta "Exemplo do lembrete. Nada foi enviado.": "Oi, Ana! Seu horário é amanhã, segunda, às 10:00, com João. Responda 1 para confirmar ou 2 para remarcar." Se o horário é hoje, usa "hoje".

**Pronto quando**
- [ ] O `.ics` tem data, hora, fuso e duração certos e abre num leitor de calendário.
- [ ] O link do Google abre com os mesmos dados.
- [ ] Nenhuma requisição é feita ao mostrar o balão.

| Eu testo | Só o Lucas confere | Só depois de publicar |
|---|---|---|
| Conteúdo do arquivo e do link, com o aparelho em outro fuso | Salvar de verdade no iPhone e no Android, e abrindo o site por dentro do WhatsApp ou do Instagram | O mesmo, no endereço real |

### Fase 7: convite ao dono

**O que muda**
- **Fim da agenda:** "Você acabou de usar os dois lados" para quem já tem agendamento; para quem entrou direto pelo rodapé, "Este é o lado de quem atende", com o botão "Agendar como cliente". Nos dois casos, três linhas: o cliente marca sozinho pelo celular; dois clientes nunca pegam o mesmo horário; o dia inteiro cabe em uma tela. Botão principal "Quero algo assim" (Synapse) e link "Ver no GitHub".
- **Rodapé**, em `footer-bottom` (`FooterComponent.vue:159`): "Site de demonstração. Quer algo assim para o seu negócio?", com link para o Synapse ou, com `SYNAPSE_LIVE` em `false`, para o GitHub.
- **Synapse:** só aparece com `SYNAPSE_LIVE = true`. No início da fase, conferir se `https://dlk-systems.pages.dev/` responde 200. Se não responder, manter `false`: o botão principal leva ao GitHub, com o texto "Ver o projeto no GitHub".

**Pronto quando**
- [ ] O convite aparece depois da agenda, a 390 e 1440 px, sem cobrir nada.
- [ ] Com `SYNAPSE_LIVE` em `false`, não há link do Synapse na tela. Com `true`, os dois lugares apontam para ele.

| Eu testo | Só o Lucas confere | Só depois de publicar |
|---|---|---|
| Os dois estados do interruptor e todos os links | O texto do convite; avisar quando o Synapse estiver no ar | O caminho completo, do site ao Synapse |

---

## Verificação

- **Regras (`yarn test`):** Vitest em `dates.js`, validação, tradução de erros, resumo do dia, `.ics` e catálogo igual aos dados iniciais do banco. Casos obrigatórios: 21h30 em São Paulo, sábado às 16h30 e virada de ano.
- **Banco (`supabase test db`):** pgTAP para cada tabela, em três papéis: sem sessão, visitante A e visitante B. Tenta ler e gravar o que não deveria.
- **Concorrência (`tests/integration`):** 10 sessões anônimas chamando `book` ao mesmo tempo.
- **Navegação (`yarn test:e2e`):** Playwright a 390 e 1440 px, sobre o `dist/` servido por um servidor que imita o Pages: devolve `404.html` com status 404 e acha `/servicos` em `servicos.html`. O `vite preview` não serve, porque esconde o B16.
- **Onde roda:** banco local com `supabase start`, **nunca no projeto real**. O `.env` versionado aponta para a produção; por isso o script de teste e o `testes.yml` definem as `VITE_*` locais antes do build, e os testes abortam se o endereço não for local.
- **`supabase/config.jsonc`:** login anônimo ligado e limite alto de logins, só no local. O padrão é desligado e 30 por hora, e os testes falhariam sem motivo aparente.
- **No GitHub:** roda em todo push de `feat/**`, `fix/**` e `claude/**` e em todo PR, sem nenhum segredo.
- **Docker na sessão:** testado neste ambiente em 27/12/2026. `dockerd` e `npx supabase start` (versão 3.8.0) sobem, com pgTAP, `pg_cron`, `btree_gist` e login anônimo. O serviço vem parado: iniciar antes, e ligar os dois de novo se a máquina reiniciar. Falhas de download antes de a CLI passar para o Docker Hub são esperadas. Se um dia não subir em três tentativas, os testes automáticos ficam no GitHub Actions, acionados pelo push.
- **No projeto real,** no fim de cada fase: comparar as migrações, conferir os avisos de segurança do Supabase, fazer um agendamento completo e apagar o que o teste criou. São esperados e **não** devem ser "resolvidos": função `security definer` executável (as da tabela acima), RLS sem política (`services`, `professionals`, `professional_services`, fechadas de propósito) e login anônimo permitido. Outro aviso de nível erro precisa ser corrigido; os demais, anotados em `PROGRESSO.md`.

**Fluxo por fase:** está em "Orquestração".

## Riscos

| Risco | O que o plano faz |
|---|---|
| Projeto pausado | Consulta 4 vezes por dia, aviso na tela e instruções para religar no README |
| Alguém lotar a agenda de propósito | 2 horários por visitante, limite de logins por IP e limpeza em 7 dias **atrasam, mas não impedem**. A tarefa do GitHub falha e avisa. Para liberar, no *SQL Editor*: `delete from public.bookings where not is_example;` |
| Muitos visitantes no mesmo IP de operadora | O login só acontece ao confirmar ou abrir a agenda. Erro 429 mostra "Muita gente testando agora. Tente daqui a pouco" |
| Nome real digitado | Aviso, só o dono da sessão lê, 7 dias |
| Chave secreta vazar | Nenhuma é usada. Os testes procuram `sb_secret_` e `service_role` com valor no repositório e no `dist/` |
| Rota fixa servida sem `.html` no Pages | O `404.html` cobre o caso. Conferir depois de publicar |

**Ainda não testado:** o SQL deste plano não foi executado.

---

## Orquestração

A construção roda com ultracode e sem o Lucas por perto depois do "pode sair".

**Execução**
- A sessão principal comanda e responde pelo resultado. Só ela grava no Supabase real e faz commit e push. Os agentes usam o banco local.
- Uma fase por vez, na ordem. Um workflow curto por etapa, nunca um só para as sete fases. Agentes em paralelo só em partes que não mexem nos mesmos arquivos: até 2 ao mesmo tempo, ou 3 se precisar.
- Reler o plano e o `PROGRESSO.md` no começo de cada fase.
- Uma branch por fase, a partir de `feat/evolucao-1-basico`. Nada de push em `main`, `develop` ou `gh-pages`, nem `yarn deploy`. PR e merge são do Lucas.

**Conferência no fim de cada fase**
- Um agente compara a fase com o plano e usa o site no navegador, a 390 e 1440 px, tocando em cada botão. Outro testa as regras do banco, nas fases 1, 3, 4 e 5, tentando ler e gravar o que não deveria.
- Cada um recebe o caminho do plano, a fase, o diff e os endereços locais.
- Quem confere não edita. Devolve só o que afeta o funcionamento, a segurança ou o combinado, com a prova, sem questão de estilo.
- A sessão principal confirma cada achado no código antes de corrigir e reconfere só o que mudou, em no máximo duas rodadas. Agente sem resultado conta como "não conferido".

**Pronto quando**
- Cada item de "Pronto quando" tem no `PROGRESSO.md` o comando e a saída, ou a captura. Sem prova, o item fica como "não testado".
- O que só o Lucas confere vira uma lista para ele e não trava a fase.
- Os testes do que mudou rodam uma vez, e todos rodam uma vez no fim da fase. Em migração, permissão e concorrência, conferir o quanto precisar. Não pular nem afrouxar teste para passar.

## Limites

- O repositório é público: nada de senha, chave secreta, telefone ou dado pessoal no código, no plano ou em captura.
- Só serviço grátis e de código aberto. Se um passo pedir cartão ou puder gerar cobrança, pare e me avise.
- A identidade visual decidida em docs/ux-audit/PLAN.md continua, a não ser que eu mude na entrevista.
- Siga o fluxo do README, com branch a partir da develop. PR e merge são meus, porque o merge na main publica o site.
- Nunca ponha o link da sessão do Claude Code em commit, PR ou comentário.
- Fora do escopo: o Smash Burger e o meu site profissional.

## Autonomia

Depois do "pode sair", ninguém responde: não parar entre fases nem para resumir. Decidir sozinho só o que é pequeno e fácil de desfazer. Parar antes de mudar a arquitetura, trazer tecnologia nova além do Supabase, gerar cobrança, publicar ou sair do combinado. Apagar só o que os próprios testes criarem.

Se a mesma verificação falhar três vezes, ou se uma ação for bloqueada, não insistir nem contornar: enviar o que existe, anotar no `PROGRESSO.md`, fazer o que não depende disso e contar ao Lucas. No fim, contar o que foi decidido sem perguntar.
