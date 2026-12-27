# Progresso da evolução

Acompanha o [PLAN.md](PLAN.md). Cada item só conta como pronto com o comando e a saída, ou a captura.

## Preparação

| Item | Estado | Prova |
|---|---|---|
| `CLAUDE.md` e ajustes do plano | feito | commit `b6cac48` |
| Banco local | feito | `npx supabase@3.8.0 start` sobe e aplica `20261227064500_base.sql` |
| Ensaio no banco local | feito | login anônimo devolveu `is_anonymous=true`; leitura da tabela temporária: 200 com sessão, 401 sem sessão; `DELETE 1` e `DROP TABLE` seguidos |
| Projeto real | **pendente** | em 27/12/2026 o conector listava só `budget-page_db` e `db_AI_alt_text_generated`; nenhum `maos-de-tesoura` |
| Teste no projeto real | não testado | depende do item acima e da autorização por escrito do Lucas |

**Para retomar numa máquina nova:** iniciar o `dockerd` e rodar `npx supabase@3.8.0 start`.
