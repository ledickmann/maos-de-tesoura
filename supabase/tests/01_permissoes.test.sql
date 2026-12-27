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
  $$
    values ('bookings', 'authenticated', 'SELECT'), ('visitor_marks', 'authenticated', 'SELECT'),
           ('visitor_blocks', 'authenticated', 'SELECT')
  $$,
  'o único acesso direto a tabela é a leitura, com sessão, de agendamentos, marcas e bloqueios'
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
           ('book', 'authenticated'), ('get_day_agenda', 'authenticated'), ('ping', 'anon'),
           ('set_mark', 'authenticated'), ('set_block', 'authenticated'),
           ('cancel_booking', 'authenticated'), ('get_reschedule_slots', 'authenticated'),
           ('reschedule', 'authenticated')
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

insert into public.visitor_marks (visitor_id, booking_id, status) values
  ('a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000ee', 'attended'),
  ('b0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000ee', 'no_show'),
  ('b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000bb', 'no_show');

insert into public.visitor_blocks (visitor_id, professional_id, starts_at, ends_at) values
  ('a0000000-0000-4000-8000-000000000001', 1, '2025-01-06 15:00Z', '2025-01-06 15:30Z'),
  ('b0000000-0000-4000-8000-000000000001', 1, '2025-01-06 16:00Z', '2025-01-06 16:30Z');

create temp table tentativas (tabela text, acao text, comando text);
insert into tentativas
select t.tabela, a.acao, format(a.comando, t.tabela, t.coluna)
from (values
  ('services', 'name'), ('professionals', 'name'),
  ('professional_services', 'service_id'), ('bookings', 'customer_name'),
  ('visitor_marks', 'status'), ('visitor_blocks', 'professional_id')
) as t (tabela, coluna)
cross join (values
  ('ler', 'select * from public.%1$I'),
  ('inserir', 'insert into public.%1$I default values'),
  ('alterar', 'update public.%1$I set %2$I = %2$I'),
  ('apagar', 'delete from public.%1$I'),
  ('truncar', 'truncate public.%1$I cascade')
) as a (acao, comando);
grant select on tentativas to anon, authenticated;

-- Cancelar, ver para onde dá para ir e remarcar, em cada agendamento. O de A é
-- a, o de B é b e o exemplo é e.
create temp table mudancas (funcao text, alvo text, comando text);
insert into mudancas
select f.funcao, a.alvo, format(f.comando, a.id)
from (values
  ('cancel_booking', 'select public.cancel_booking(%L)'),
  ('get_reschedule_slots', 'select public.get_reschedule_slots(%L)'),
  ('reschedule', 'select public.reschedule(%L, ''2025-01-06 17:00Z'')')
) as f (funcao, comando)
cross join (values
  ('o de A', 'a0000000-0000-4000-8000-0000000000aa'),
  ('o de B', 'b0000000-0000-4000-8000-0000000000bb'),
  ('o exemplo', 'e0000000-0000-4000-8000-0000000000ee')
) as a (alvo, id);
grant select on mudancas to anon, authenticated;

create temp table antes as select * from public.bookings;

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
select throws_ok(
  $$ select public.set_mark('e0000000-0000-4000-8000-0000000000ee', 'attended') $$,
  '42501', null, 'sem sessão: não marca'
);
select throws_ok(
  $$ select public.set_block(1, now(), true) $$, '42501', null, 'sem sessão: não bloqueia'
);
select throws_ok(comando, '42501', null, format('sem sessão: não executa %s com %s', funcao, alvo))
from mudancas;

-- Visitante A
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}', true);

select throws_ok(comando, '42501', null, format('visitante A: não pode %s %s', acao, tabela))
from tentativas where acao <> 'ler' or tabela not in ('bookings', 'visitor_marks', 'visitor_blocks');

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

select results_eq(
  'select visitor_id, booking_id, status from public.visitor_marks',
  $$ values ('a0000000-0000-4000-8000-000000000001'::uuid,
             'e0000000-0000-4000-8000-0000000000ee'::uuid, 'attended') $$,
  'visitante A: lê só a própria marca, mesmo com a de B no mesmo exemplo'
);
select results_eq(
  'select visitor_id, starts_at from public.visitor_blocks',
  $$ values ('a0000000-0000-4000-8000-000000000001'::uuid, '2025-01-06 15:00Z'::timestamptz) $$,
  'visitante A: lê só o próprio bloqueio'
);
select throws_ok(
  $$ insert into public.visitor_marks (visitor_id, booking_id, status) values
     ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000aa', 'attended') $$,
  '42501', null, 'visitante A: não grava marca direto nem para si'
);
select throws_ok(
  $$ insert into public.visitor_blocks (visitor_id, professional_id, starts_at, ends_at) values
     ('a0000000-0000-4000-8000-000000000001', 1, '2025-01-06 17:00Z', '2025-01-06 17:30Z') $$,
  '42501', null, 'visitante A: não grava bloqueio direto nem para si'
);
select throws_ok(
  $$ select private.do_mark('b0000000-0000-4000-8000-000000000001',
       'e0000000-0000-4000-8000-0000000000ee', null) $$,
  '42501', null, 'visitante A: não desfaz marca em nome de B'
);
select throws_ok(
  $$ select private.do_block('b0000000-0000-4000-8000-000000000001', 1, '2025-01-06 16:00Z', false) $$,
  '42501', null, 'visitante A: não libera em nome de B'
);
select throws_ok(comando, '42501', null, 'visitante A: não ' || acao || ' em nome de B')
from (values
  ('cancela', $$ select private.do_cancel('b0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000bb', '2025-01-06 09:00Z') $$),
  ('vê para onde remarcar', $$ select private.reschedule_slots('b0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000bb', '2025-01-06 09:00Z') $$),
  ('remarca', $$ select private.do_reschedule('b0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000bb', '2025-01-06 17:00Z', '2025-01-06 09:00Z') $$)
) as t (acao, comando);

-- Pelas funções do site, A mexe só no que é dele
select throws_ok(
  $$ select public.set_mark('b0000000-0000-4000-8000-0000000000bb', null) $$,
  'P0001', 'NOT_FOUND', 'visitante A: não mexe na marca do agendamento de B'
);
select lives_ok(
  $$ select public.set_mark('e0000000-0000-4000-8000-0000000000ee', null) $$,
  'visitante A: desfaz a própria marca no exemplo'
);
select lives_ok(
  $$ select public.set_block(1, '2025-01-06 16:00Z', false) $$,
  'visitante A: liberar o horário que só B bloqueou não dá erro'
);
select is_empty('select 1 from public.visitor_marks', 'visitante A: ficou sem marca');

-- Os três agendamentos são de 2025: o próprio responde TOO_LATE, e os outros,
-- como se não existissem
select throws_ok(comando, 'P0001', case alvo when 'o de A' then 'TOO_LATE' else 'NOT_FOUND' end,
  format('visitante A: %s com %s', funcao, alvo))
from mudancas;

-- Visitante B
select set_config('request.jwt.claims',
  '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}', true);

select throws_ok(comando, '42501', null, format('visitante B: não pode %s %s', acao, tabela))
from tentativas where acao <> 'ler' or tabela not in ('bookings', 'visitor_marks', 'visitor_blocks');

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

select results_eq(
  'select visitor_id, booking_id, status from public.visitor_marks order by booking_id',
  $$ values
    ('b0000000-0000-4000-8000-000000000001'::uuid, 'b0000000-0000-4000-8000-0000000000bb'::uuid, 'no_show'),
    ('b0000000-0000-4000-8000-000000000001'::uuid, 'e0000000-0000-4000-8000-0000000000ee'::uuid, 'no_show') $$,
  'visitante B: lê só as próprias marcas, intactas depois do que A fez'
);
select results_eq(
  'select visitor_id, starts_at from public.visitor_blocks',
  $$ values ('b0000000-0000-4000-8000-000000000001'::uuid, '2025-01-06 16:00Z'::timestamptz) $$,
  'visitante B: lê só o próprio bloqueio, intacto depois do que A fez'
);
select throws_ok(comando, 'P0001', case alvo when 'o de B' then 'TOO_LATE' else 'NOT_FOUND' end,
  format('visitante B: %s com %s', funcao, alvo))
from mudancas;

-- Token sem usuário
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select is_empty(format('select 1 from public.%I', t), 'token sem usuário: não lê nada em ' || t)
from unnest(array['bookings', 'visitor_marks', 'visitor_blocks']) t;
select throws_ok(
  $$ select public.book(gen_random_uuid(), 1, 1, now(), 'Ana') $$,
  'P0001', 'NO_SESSION', 'token sem usuário: book devolve NO_SESSION'
);
select throws_ok(
  $$ select public.get_day_agenda(1, (now() at time zone 'America/Sao_Paulo')::date) $$,
  'P0001', 'NO_SESSION', 'token sem usuário: a agenda devolve NO_SESSION'
);
select throws_ok(
  $$ select public.set_mark('e0000000-0000-4000-8000-0000000000ee', 'attended') $$,
  'P0001', 'NO_SESSION', 'token sem usuário: set_mark devolve NO_SESSION'
);
select throws_ok(
  $$ select public.set_block(1, now(), true) $$,
  'P0001', 'NO_SESSION', 'token sem usuário: set_block devolve NO_SESSION'
);
select throws_ok(comando, 'P0001', 'NO_SESSION', format('token sem usuário: %s com %s', funcao, alvo))
from mudancas;

reset role;
select set_eq(
  $$ select b::text from public.bookings b join antes a using (id) $$, $$ select a::text from antes a $$,
  'depois de todas as tentativas, os agendamentos de A, de B e o exemplo estão iguais'
);
select * from finish();
rollback;
