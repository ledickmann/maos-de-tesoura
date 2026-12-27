-- Base do projeto: tira os acessos automáticos, liga as extensões e cria o
-- schema que o site não enxerga. As tabelas e funções vêm nas próximas migrações.

-- Nada do que for criado no schema public fica acessível sozinho pela API.
-- Cada acesso é dado à mão, tabela por tabela e função por função.
alter default privileges in schema public
  revoke all on tables from anon, authenticated;
alter default privileges in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges in schema public
  revoke execute on functions from anon, authenticated;

-- O EXECUTE de PUBLIC é um padrão global: só sai sem "in schema".
alter default privileges
  revoke execute on functions from public;

-- btree_gist: impede horário em dobro. pg_cron: limpeza de hora em hora.
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
