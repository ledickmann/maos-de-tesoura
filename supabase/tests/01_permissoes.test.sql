-- Quem pode ler, gravar e executar o quê. Três papéis: sem sessão (anon),
-- visitante A e visitante B (authenticated, com o usuário no token).
begin;
select no_plan();

-- ---------------------------------------------------------------------------
-- Testes genéricos: pegam também tabelas e funções de fases futuras
-- ---------------------------------------------------------------------------

select is_empty(
  $$
    select c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace
      and c.relkind in ('r', 'p') and not c.relrowsecurity
  $$,
  'RLS ligado em todas as tabelas do public'
);

-- Visão lê com as permissões do dono e passaria por cima do RLS
select is_empty(
  $$
    select c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm', 'f')
  $$,
  'nenhuma visão nem tabela externa no public'
);

select set_eq(
  $$
    select c.relname::text, r.role, p.privilege
    from pg_class c
    cross join unnest(array['anon', 'authenticated']) as r (role)
    cross join unnest(array[
      'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'
    ]) as p (privilege)
    where c.relnamespace = 'public'::regnamespace
      and c.relkind in ('r', 'p')
      and has_table_privilege(r.role, c.oid, p.privilege)
  $$,
  $$ values ('bookings', 'authenticated', 'SELECT') $$,
  'o único acesso direto a tabela é a leitura de bookings com sessão'
);

select is_empty(
  $$
    select c.relname, r.role, p.privilege
    from pg_class c
    cross join unnest(array['anon', 'authenticated']) as r (role)
    cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) as p (privilege)
    where c.relnamespace = 'public'::regnamespace
      and c.relkind in ('r', 'p')
      and has_any_column_privilege(r.role, c.oid, p.privilege)
      and not has_table_privilege(r.role, c.oid, p.privilege)
  $$,
  'nenhum acesso escondido em coluna'
);

select set_eq(
  $$
    select p.proname::text, r.role
    from pg_proc p
    cross join unnest(array['anon', 'authenticated']) as r (role)
    where p.pronamespace = 'public'::regnamespace
      and has_function_privilege(r.role, p.oid, 'EXECUTE')
  $$,
  $$
    values ('get_free_slots', 'anon'), ('get_free_slots', 'authenticated'),
           ('book', 'authenticated'), ('get_day_agenda', 'authenticated'), ('ping', 'anon')
  $$,
  'só as funções previstas, cada uma só para quem deve chamar'
);

select is_empty(
  $$
    select p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and not (p.prosecdef and coalesce(p.proconfig, '{}') @> array['search_path=""'])
  $$,
  'toda função do public é security definer com search_path vazio'
);

select is_empty(
  $$
    select p.proname, r.role
    from pg_proc p
    cross join unnest(array['anon', 'authenticated']) as r (role)
    where p.pronamespace = 'private'::regnamespace
      and has_function_privilege(r.role, p.oid, 'EXECUTE')
  $$,
  'nenhuma função do private é executável pelo site'
);

select ok(
  not has_schema_privilege(r.role, 'private', 'USAGE')
  and not has_schema_privilege(r.role, 'private', 'CREATE')
  and not has_schema_privilege(r.role, 'public', 'CREATE'),
  r.role || ' não entra no private nem cria nada no public'
)
from unnest(array['anon', 'authenticated']) as r (role);

-- O que for criado amanhã nasce fechado
create table public.tabela_futura (id integer);
create function public.funcao_futura() returns integer language sql as 'select 1';

select ok(
  not has_table_privilege(r.role, 'public.tabela_futura', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
  and not has_function_privilege(r.role, 'public.funcao_futura()', 'EXECUTE'),
  'tabela e função novas nascem fechadas para ' || r.role
)
from unnest(array['anon', 'authenticated']) as r (role);

drop table public.tabela_futura;
drop function public.funcao_futura();

-- ---------------------------------------------------------------------------
-- Tentativas de verdade, em cada papel
-- ---------------------------------------------------------------------------

insert into auth.users (id, is_anonymous) values
  ('a0000000-0000-4000-8000-000000000001', true),
  ('b0000000-0000-4000-8000-000000000001', true);

insert into public.bookings
  (id, visitor_id, is_example, customer_name, customer_phone, service_id, professional_id, starts_at, ends_at)
values
  ('a0000000-0000-4000-8000-0000000000aa', 'a0000000-0000-4000-8000-000000000001', false,
   'Visitante A', null, 1, 1, '2025-01-06 12:00Z', '2025-01-06 12:30Z'),
  ('b0000000-0000-4000-8000-0000000000bb', 'b0000000-0000-4000-8000-000000000001', false,
   'Visitante B', null, 1, 1, '2025-01-06 13:00Z', '2025-01-06 13:30Z'),
  ('e0000000-0000-4000-8000-0000000000ee', null, true,
   'Rafael', '(00) 90000-0001', 1, 1, '2025-01-06 14:00Z', '2025-01-06 14:30Z');

create temp table tentativas (tabela text, acao text, comando text);
insert into tentativas
select t.tabela, a.acao, format(a.comando, t.tabela, t.coluna)
from (values
  ('services', 'name'), ('professionals', 'name'),
  ('professional_services', 'service_id'), ('bookings', 'customer_name')
) as t (tabela, coluna)
cross join (values
  ('ler', 'select * from public.%1$I'),
  ('inserir', 'insert into public.%1$I default values'),
  ('alterar', 'update public.%1$I set %2$I = %2$I'),
  ('apagar', 'delete from public.%1$I'),
  ('truncar', 'truncate public.%1$I cascade')
) as a (acao, comando);
grant select on tentativas to anon, authenticated;

-- Sem sessão
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok(comando, '42501', null, format('sem sessão: não pode %s %s', acao, tabela))
from tentativas;

select throws_ok(
  $$ select public.book(gen_random_uuid(), 1, 1, now(), 'Ana') $$,
  '42501', null, 'sem sessão: não executa book'
);
select lives_ok($$ select public.get_free_slots(1, 1) $$, 'sem sessão: vê os horários livres');
select lives_ok($$ select public.ping() $$, 'sem sessão: executa ping');
select throws_ok(
  $$ select private.cleanup() $$, '42501', null, 'sem sessão: não executa a limpeza'
);
select throws_ok(
  $$ select public.get_day_agenda(1, current_date) $$, '42501', null, 'sem sessão: não vê a agenda'
);
select throws_ok(
  $$ select private.seed_examples() $$, '42501', null, 'sem sessão: não gera exemplos'
);

-- Visitante A
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}', true);

select throws_ok(comando, '42501', null, format('visitante A: não pode %s %s', acao, tabela))
from tentativas where (tabela, acao) <> ('bookings', 'ler');

select results_eq(
  'select customer_name from public.bookings', array['Visitante A'],
  'visitante A: lê só o próprio, sem o de B e sem o exemplo'
);
select throws_ok(
  $$ update public.bookings set customer_name = 'Outro'
     where id = 'a0000000-0000-4000-8000-0000000000aa' $$,
  '42501', null, 'visitante A: não altera direto nem o próprio'
);
select throws_ok(
  $$ delete from public.bookings where id = 'a0000000-0000-4000-8000-0000000000aa' $$,
  '42501', null, 'visitante A: não apaga direto nem o próprio'
);
select throws_ok(
  $$ select private.do_book('b0000000-0000-4000-8000-000000000001', gen_random_uuid(), 1, 1, now(), 'Ana') $$,
  '42501', null, 'visitante A: não chama a função interna em nome de B'
);
select throws_ok(
  $$ select public.ping() $$, '42501', null, 'visitante A: não executa ping'
);
select lives_ok($$ select public.get_free_slots(1, 1) $$, 'visitante A: vê os horários livres');
select lives_ok(
  $$ select public.get_day_agenda(1, (now() at time zone 'America/Sao_Paulo')::date) $$,
  'visitante A: vê a agenda de hoje'
);
select throws_ok(
  $$ select private.day_agenda('b0000000-0000-4000-8000-000000000001', 1, current_date) $$,
  '42501', null, 'visitante A: não vê a agenda como se fosse B'
);

-- Visitante B
select set_config('request.jwt.claims',
  '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}', true);

select throws_ok(comando, '42501', null, format('visitante B: não pode %s %s', acao, tabela))
from tentativas where (tabela, acao) <> ('bookings', 'ler');

select results_eq(
  'select customer_name from public.bookings', array['Visitante B'],
  'visitante B: lê só o próprio, sem o de A e sem o exemplo'
);
select is_empty(
  $$ select 1 from public.bookings where id = 'a0000000-0000-4000-8000-0000000000aa' $$,
  'visitante B: não acha o de A nem sabendo o id'
);
select throws_ok(
  $$ select public.book('a0000000-0000-4000-8000-0000000000aa', 1, 1, '2025-01-06 12:00Z', 'Visitante A') $$,
  'P0001', 'ID_REUSED', 'visitante B: repetir o pedido de A não devolve os dados de A'
);

-- Token sem usuário
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select is_empty('select 1 from public.bookings', 'token sem usuário: não lê nada');
select throws_ok(
  $$ select public.book(gen_random_uuid(), 1, 1, now(), 'Ana') $$,
  'P0001', 'NO_SESSION', 'token sem usuário: book devolve NO_SESSION'
);
select throws_ok(
  $$ select public.get_day_agenda(1, (now() at time zone 'America/Sao_Paulo')::date) $$,
  'P0001', 'NO_SESSION', 'token sem usuário: a agenda devolve NO_SESSION'
);

reset role;
select * from finish();
rollback;
