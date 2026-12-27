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
