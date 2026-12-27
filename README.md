# 💈 Mãos de Tesoura

Site de demonstração de uma barbearia fictícia, com catálogo de serviços, páginas institucionais e agendamento online de verdade: o horário é gravado num banco Supabase, que impede duas pessoas de marcarem a mesma hora. Não há atendimento real, e o que o visitante digita é apagado em 7 dias.

[![Vue.js](https://img.shields.io/badge/Vue.js_3-4FC08D?style=flat&logo=vue.js&logoColor=white)](https://vuejs.org/)
[![Vite](https://img.shields.io/badge/Vite_6-646CFF?style=flat&logo=vite&logoColor=white)](https://vite.dev/)
[![Sass](https://img.shields.io/badge/Sass-CC6699?style=flat&logo=sass&logoColor=white)](https://sass-lang.com/)
[![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?style=flat&logo=supabase&logoColor=white)](https://supabase.com/)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)](LICENSE.txt)
![Status](https://img.shields.io/badge/status-em%20desenvolvimento-yellow)

**Site publicado:** https://ledickmann.github.io/maos-de-tesoura/

## Sumário

- [Funcionalidades](#funcionalidades)
- [Tecnologias](#tecnologias)
- [Começando](#começando)
- [Banco de dados](#banco-de-dados)
- [Testes](#testes)
- [Scripts](#scripts)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Estilos e tokens de design](#estilos-e-tokens-de-design)
- [Acessibilidade](#acessibilidade)
- [Deploy](#deploy)
- [Fluxo de trabalho](#fluxo-de-trabalho)
- [Limitações conhecidas](#limitações-conhecidas)
- [Próximos passos](#próximos-passos)
- [Documentação](#documentação)
- [Contribuição](#contribuição)
- [Licença](#licença)

## Funcionalidades

| Rota                       | Página        | O que oferece                                                                                      |
| -------------------------- | ------------- | -------------------------------------------------------------------------------------------------- |
| `/`                        | Home          | Banner, serviços em destaque, números da casa, equipe, depoimentos e chamada para agendar          |
| `/servicos`                | Serviços      | Catálogo com preço, duração e detalhes de cada serviço                                             |
| `/about`                   | Sobre         | História, valores, equipe e missão                                                                 |
| `/contato`                 | Contato       | Formulário validado, informações de contato, localização e perguntas frequentes                    |
| `/booking`                 | Agendamento   | Quatro etapas: serviço, barbeiro, dia e hora, nome. `?servico=<id>` já abre com um marcado         |
| `/booking/confirmacao/:id` | Confirmação   | O horário marcado, lido do banco, com Google Agenda, arquivo `.ics` e o exemplo do lembrete        |
| `/meus-horarios`           | Meus horários | Os horários deste aparelho, com remarcar e cancelar até 2 horas antes                              |
| `/agenda`                  | Agenda        | O dia de cada barbeiro: atendido, faltou, bloquear e o previsto. `?barbeiro=<id>&dia=<aaaa-mm-dd>` |
| `/privacidade`             | Privacidade   | O que fica guardado, por quanto tempo, quem vê e como pedir para apagar                            |
| qualquer outra             | 404           | Página de rota inexistente                                                                         |

Depoimentos e números trazem a etiqueta "Exemplo". Contato, newsletter, WhatsApp, telefone e e-mail funcionam só na tela e dizem que nada foi enviado. Também há notificações (toasts) globais e título da aba por página.

## Tecnologias

- [Vue 3](https://vuejs.org/) com `<script setup>` e Composition API
- [Vue Router 5](https://router.vuejs.org/), em modo history
- [Pinia 4](https://pinia.vuejs.org/) para o estado: agendamento, depoimentos e notificações
- [Supabase](https://supabase.com/) (Postgres, login anônimo e API) para a agenda; o cliente só é baixado nas telas que a usam
- [Vite 8](https://vite.dev/) para o servidor de desenvolvimento e o build
- [Sass](https://sass-lang.com/), com módulos `@use`/`@forward`
- [Font Awesome 6](https://fontawesome.com/) e Google Fonts (Archivo Black, Bungee Hairline e Hanken Grotesk), carregados por CDN no `index.html`
- [Vitest](https://vitest.dev/), [Playwright](https://playwright.dev/) e [pgTAP](https://pgtap.org/) para os testes
- [Prettier](https://prettier.io/) para formatação e [ESLint](https://eslint.org/) com `eslint-plugin-vue`

## Começando

### Pré-requisitos

- **Node.js** 22 (a partir da 22.13), 24 ou 26, as versões que o ESLint e o Vitest aceitam
- **Docker**, só para o banco local e os testes que usam o banco
- **Yarn 1.22**: a versão está fixada em `packageManager` no `package.json`. Com o Corepack, basta rodar `corepack enable`.

### Instalação

```bash
git clone https://github.com/ledickmann/maos-de-tesoura.git
cd maos-de-tesoura
yarn install
yarn dev
```

Abra **http://localhost:5173/maos-de-tesoura/**. O caminho `/maos-de-tesoura/` é a `base` do Vite, a mesma do GitHub Pages, e também vale no desenvolvimento.

O `.env` versionado traz o endereço e a chave **pública** do projeto no Supabase: os dois vão para o navegador de qualquer visitante, e quem protege os dados são as regras do banco. Chaves secretas não entram no repositório, e um teste procura por elas.

Assim, `yarn dev` conversa com o banco de produção. Para mexer à vontade, use o [banco local](#banco-de-dados).

## Banco de dados

```bash
npx supabase@3.8.0 start      # sobe o banco local, com as migrações aplicadas
npx supabase@3.8.0 db reset   # recria do zero, depois de mudar uma migração
```

Para o site usar o banco local, crie um `.env.local` (ignorado pelo Git) com o endereço e a chave que o `start` mostra:

```
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Como funciona:

- **O visitante entra com uma sessão anônima**, sem e-mail nem senha, criada só ao confirmar um horário ou abrir a agenda do barbeiro.
- **O site não grava direto em tabela nenhuma.** Tudo passa por funções que validam nome, serviço, horário de funcionamento, antecedência e o limite de 2 horários por pessoa.
- **Cancelar e remarcar só com 2 horas ou mais.** Quem confere é o banco, e não só a tela.
- **Horário em dobro é impedido pelo próprio banco**, com uma restrição de exclusão.
- **Cada visitante lê só o que é seu** (RLS). O que ele criou é apagado 7 dias depois, por uma tarefa de hora em hora.
- **Na agenda do barbeiro, o horário de outro visitante sai só como "Reservado"**, sem nome, serviço nem id.
- **Marcas e bloqueios valem só para quem fez.** O horário que uma pessoa bloqueia continua livre para as outras.
- **Os horários de exemplo se recompõem sozinhos**, de hora em hora, em `private.seed_examples()`.
- **O catálogo exibido fica em `src/data/catalog.js`.** O banco repete só o mínimo para validar, e um teste compara os dois.

As migrações ficam em `supabase/migrations/` e só acrescentam: nunca edite uma que já foi aplicada.

### Se a agenda sair do ar

O plano gratuito do Supabase pausa projetos com pouco uso. O workflow [`Manter acordado`](.github/workflows/manter-acordado.yml) consulta o banco 4 vezes por dia, o que normalmente basta, e falha se ele não responder, se a limpeza parar, se a agenda ficar sem exemplos ou se sobrarem menos de 10% dos horários.

- **Projeto pausado:** no painel do Supabase, abra o projeto e clique em **Resume project** (possível até 1 ano depois da pausa).
- **Consulta desligada:** o GitHub desliga tarefas agendadas após 60 dias sem atividade no repositório. Em **Actions → Manter acordado**, clique em **Enable workflow**.
- **Agenda lotada de propósito:** no _SQL Editor_ do Supabase, rode `delete from public.bookings where not is_example;`.

Enquanto isso, o resto do site continua funcionando, e as telas da agenda mostram um aviso com "Tentar de novo".

## Testes

| Comando                 | O que confere                                                                     | Precisa do banco local |
| ----------------------- | --------------------------------------------------------------------------------- | ---------------------- |
| `yarn test`             | Datas, validação, erros, estado do agendamento e catálogo igual ao banco (Vitest) | não                    |
| `yarn test:db`          | Permissões e regras de cada tabela e função (pgTAP)                               | sim                    |
| `yarn test:integration` | Pessoas disputando o mesmo horário ao mesmo tempo                                 | sim                    |
| `yarn test:e2e`         | Navegação a 390 e 1440 px, num servidor que imita o GitHub Pages (Playwright)     | sim                    |

Na primeira vez, rode `yarn playwright install chromium`. Os testes se recusam a rodar contra um banco que não seja local. No GitHub, todos rodam a cada push nas branches de trabalho e em todo PR.

## Scripts

| Comando        | O que faz                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `yarn dev`     | Servidor de desenvolvimento com recarga automática                                                                       |
| `yarn build`   | Gera o build em `dist/`, com o `404.html` e uma página por rota para o GitHub Pages                                      |
| `yarn preview` | Serve o `dist/` localmente para conferir o build                                                                         |
| `yarn deploy`  | Roda o build e publica o `dist/` na `gh-pages` à mão; o workflow faz isso a cada push na `main` (veja [Deploy](#deploy)) |
| `yarn test`    | Testes das regras; os outros estão em [Testes](#testes)                                                                  |
| `yarn format`  | Formata `src/` com o Prettier                                                                                            |
| `yarn lint`    | Roda o ESLint com `--fix`                                                                                                |

Para conferir a formatação sem alterar arquivos: `npx prettier --check src/`.

## Estrutura do projeto

```
├── index.html                 # HTML base: fontes, ícones e ponto de montagem
├── vite.config.js             # base do Pages, alias @ → src e tokens injetados no Sass
├── docs/
│   ├── assinatura/            # capturas da assinatura de autoria
│   ├── evolucao/              # plano e progresso do agendamento com Supabase
│   └── ux-audit/              # auditoria de UI/UX, plano de execução e capturas antes/depois
├── scripts/                   # páginas por rota do Pages, consulta ao banco e busca de chaves secretas
├── supabase/                  # configuração do banco local, migrações e testes pgTAP
├── tests/                     # unit e integration (Vitest) e e2e (Playwright)
└── src/
    ├── main.js                # cria o app e registra Pinia e Router
    ├── App.vue                # layout: link de pular, header, <main>, rodapé, assinatura e toasts
    ├── router/index.js        # rotas, rolagem e título da aba por rota
    ├── views/                 # uma tela por rota
    ├── components/
    │   ├── layouts/           # HeaderFloating e FooterComponent
    │   └── *.vue              # banner, toasts, spinner, mensagem de erro, resumo do horário e assinatura
    ├── config/links.js        # endereços do autor e SYNAPSE_LIVE, que liga o convite para o Synapse
    ├── data/catalog.js        # serviços, equipe e números: a fonte única do site
    ├── services/bookingApi.js # único arquivo que fala com o Supabase
    ├── stores/                # booking, content e notification (Pinia)
    ├── utils/                 # datas no fuso de São Paulo, validação e preço em BRL
    └── assets/
        ├── images/            # banners (Home e Sobre) e foto provisória da equipe
        └── styles/
            ├── main.scss      # ponto de entrada global
            └── scss/          # tokens, reset, mixins, botões e formulários
```

## Estilos e tokens de design

Os estilos globais entram por `src/assets/styles/main.scss`:

| Arquivo           | Conteúdo                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `_variables.scss` | Tokens: cores da marca, texto, superfícies, bordas, raios, sombras, tamanhos de fonte, durações, layout, breakpoints e z-index |
| `_base.scss`      | Reset, fonte do `body`, anel de foco, `prefers-reduced-motion`, `.sr-only` e link de pular                                     |
| `_mixins.scss`    | `down($bp)` e `up($bp)` para media queries, `container` e `on-dark-surface`                                                    |
| `_buttons.scss`   | `.btn` e variantes: `--primary`, `--outline`, `--outline-light`, `--on-accent`, `--whatsapp` e `--lg`                          |
| `_forms.scss`     | `.form-label`, `.form-input`, `.form-select`, `.form-textarea`, `.form-input--dark` e `.form-error`                            |

Nos componentes, importe os tokens e os mixins com namespace:

```scss
<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

.card {
  padding: 1.5rem;
  border-radius: var.$radius-lg;
  box-shadow: var.$shadow-md;

  @include mx.down(var.$bp-md) {
    padding: 1rem;
  }
}
</style>
```

Convenções:

- **Cores e medidas vêm dos tokens.** Hex no CSS dos componentes fica só para cores de marcas de terceiros (GitHub, LinkedIn e WhatsApp) e para a assinatura de autoria, que tem estilo próprio.
- **Botões usam `.btn` com um modificador**, e campos usam as classes `.form-*`. O CSS do componente cuida só do que é próprio da tela, como padding e largura.
- **Contraste mínimo:** 4,5:1 para texto, 3:1 para texto grande e para bordas de campos.
- **Transições** listam as propriedades animadas. Não use `transition: all`.

## Acessibilidade

- Link "Pular para o conteúdo" e `<main>` com foco programático
- Anel de foco visível em todos os elementos interativos (`:focus-visible`)
- Notificações em região `aria-live`, e erros de formulário ligados aos campos por `aria-describedby` e `aria-invalid`
- Opções do agendamento como `<button>` com `aria-pressed`
- Alvo de toque de 44×44px no botão do menu mobile e no fechar das notificações, e de pelo menos 24px de altura nos links de texto
- Animações reduzidas quando o sistema pede `prefers-reduced-motion`
- Título da aba atualizado a cada rota

Os achados, as decisões e as verificações estão em [`docs/ux-audit/`](docs/ux-audit/).

## Deploy

O site é servido pelo **GitHub Pages** a partir da branch `gh-pages`.

**O deploy é automático.** Cada push na `main`, inclusive o merge de um PR, roda o workflow [`Deploy no GitHub Pages`](.github/workflows/deploy.yml). Ele:

1. instala as dependências com `yarn install --frozen-lockfile`;
2. roda `yarn build`;
3. publica o `dist/` na `gh-pages` com o pacote [`gh-pages`](https://github.com/tschaub/gh-pages).

Em seguida, o GitHub Pages leva cerca de 1 minuto para publicar.

- Para publicar de novo sem um commit novo, use **Actions → Deploy no GitHub Pages → Run workflow**.
- Para publicar da sua máquina, rode `yarn deploy` na `main`. Ele faz o mesmo build e a mesma publicação.
- A publicação **substitui todo o conteúdo** da branch `gh-pages` pelo `dist/` atual.
- Se o repositório mudar de nome, ajuste a `base` em `vite.config.js`.

## Fluxo de trabalho

1. Crie uma branch a partir da `develop` (`feat/...`, `fix/...`, `docs/...`).
2. Antes de abrir o PR, rode `yarn format`, `yarn build` e os [testes](#testes).
3. Abra o PR para a `develop`.
4. Para lançar uma versão, abra um PR da `develop` para a `main`. O merge dispara o [deploy](#deploy).

As mensagens de commit seguem o padrão `tipo: descrição` (`feat`, `fix`, `style`, `docs`, `refactor`), como no histórico.

## Limitações conhecidas

- **É uma demonstração.** Contato e newsletter não enviam nada, e o agendamento não gera atendimento.
- **Celular antigo:** o site é feito para funcionar a partir do Safari 14 e do Chrome 87. O build adapta a sintaxe (`build.target`, no `vite.config.js`), e `src/utils/oldBrowsers.js` completa as funções que faltam.
- **Duas dependências esperam:** o Sass fica na versão 1 até o Vite aceitar a 2, e o Playwright, na 1.63, a que funciona no Claude Code na web.

As sugestões de dependências de outubro de 2026 estão na seção 15 da [auditoria](docs/ux-audit/AUDIT.md). Os 19 defeitos da seção 14 estão sendo corrigidos no [plano da evolução](docs/evolucao/PLAN.md).

## Próximos passos

O que vem a seguir, e em que ponto está, fica em [`docs/evolucao/PROGRESSO.md`](docs/evolucao/PROGRESSO.md).

## Documentação

- [`docs/evolucao/PLAN.md`](docs/evolucao/PLAN.md): plano do agendamento com Supabase, com as decisões de cada fase
- [`docs/evolucao/PROGRESSO.md`](docs/evolucao/PROGRESSO.md): o que já foi feito e as provas
- [`docs/ux-audit/AUDIT.md`](docs/ux-audit/AUDIT.md): auditoria de UI/UX, com 93 achados, 19 bugs e o fechamento da execução
- [`docs/ux-audit/PLAN.md`](docs/ux-audit/PLAN.md): plano de correções, decisões e resultado de cada item
- `docs/ux-audit/screenshots/`: capturas antes e depois a 1440, 768 e 390px, com `metrics.json`

## Contribuição

Issues e pull requests são bem-vindos. Siga o [fluxo de trabalho](#fluxo-de-trabalho) e as [convenções de estilo](#estilos-e-tokens-de-design).

## Licença

Distribuído sob a licença MIT. Veja [`LICENSE.txt`](LICENSE.txt).

---

Desenvolvido por [Lucas E. Dickmann](https://www.linkedin.com/in/lucasdickmann/).
