-- Regras de horário e de gravação. A hora é sempre passada por parâmetro e as
-- datas ficam em 2025: o resultado não depende do dia em que o teste roda, e
-- nenhum agendamento de verdade cai nelas.
begin;
select no_plan();

-- Data e hora de São Paulo
create function pg_temp.sp(p_local text) returns timestamptz language sql as
$$ select p_local::timestamp at time zone 'America/Sao_Paulo' $$;

create function pg_temp.visitante() returns uuid language sql as
$$ insert into auth.users (id, is_anonymous) values (gen_random_uuid(), true) returning id $$;

-- 06/01/2025 é segunda-feira
create function pg_temp.agendar(
  p_quando text, p_servico integer default 1, p_barbeiro integer default 1,
  p_agora text default '2025-01-06 10:00', p_nome text default 'Ana',
  p_visitante uuid default pg_temp.visitante(), p_id uuid default gen_random_uuid()
) returns jsonb language sql as
$$
  select private.do_book(
    p_visitante, p_id, p_servico, p_barbeiro, pg_temp.sp(p_quando), p_nome, pg_temp.sp(p_agora)
  )
$$;

-- ---------------------------------------------------------------------------
-- Dia e hora
-- ---------------------------------------------------------------------------

select throws_ok($$ select pg_temp.agendar('2025-01-12 10:00') $$, 'P0001', 'INVALID_SLOT', 'domingo é recusado');
select throws_ok($$ select pg_temp.agendar('2025-01-06 09:30') $$, 'P0001', 'INVALID_SLOT', 'horário passado é recusado');
select throws_ok($$ select pg_temp.agendar('2025-01-06 10:00') $$, 'P0001', 'INVALID_SLOT', 'horário de agora é recusado');
select throws_ok(
  $$ select pg_temp.agendar('2025-01-06 10:30', p_agora => '2025-01-06 10:01') $$,
  'P0001', 'INVALID_SLOT', '29 minutos de antecedência é recusado'
);
select lives_ok($$ select pg_temp.agendar('2025-01-06 10:30') $$, '30 minutos de antecedência é aceito');

select throws_ok($$ select pg_temp.agendar('2025-01-07 09:15') $$, 'P0001', 'INVALID_SLOT', 'fora da grade (09:15) é recusado');
select throws_ok($$ select pg_temp.agendar('2025-01-07 09:00:01') $$, 'P0001', 'INVALID_SLOT', 'um segundo fora da grade é recusado');
select throws_ok($$ select pg_temp.agendar('2025-01-07 08:30') $$, 'P0001', 'INVALID_SLOT', 'dia útil antes de abrir é recusado');
select lives_ok($$ select pg_temp.agendar('2025-01-07 09:00') $$, 'dia útil na abertura é aceito');
select throws_ok($$ select pg_temp.agendar('2025-01-07 19:00') $$, 'P0001', 'INVALID_SLOT', 'dia útil no fechamento é recusado');
select lives_ok($$ select pg_temp.agendar('2025-01-07 18:30') $$, '30 minutos às 18:30 em dia útil é aceito');
select throws_ok($$ select pg_temp.agendar('2025-01-08 18:30', 3) $$, 'P0001', 'INVALID_SLOT', '45 minutos às 18:30 em dia útil é recusado');
select lives_ok($$ select pg_temp.agendar('2025-01-08 18:00', 3) $$, '45 minutos às 18:00 em dia útil é aceito');

select throws_ok($$ select pg_temp.agendar('2025-01-11 07:30') $$, 'P0001', 'INVALID_SLOT', 'sábado antes de abrir é recusado');
select lives_ok($$ select pg_temp.agendar('2025-01-11 08:00') $$, 'sábado na abertura é aceito');
select throws_ok($$ select pg_temp.agendar('2025-01-11 16:30', 3) $$, 'P0001', 'INVALID_SLOT', '45 minutos no sábado às 16:30 é recusado');
select lives_ok($$ select pg_temp.agendar('2025-01-11 16:00', 3, 3) $$, '45 minutos no sábado às 16:00 é aceito');
select lives_ok($$ select pg_temp.agendar('2025-01-11 16:30') $$, '30 minutos no sábado às 16:30 é aceito');
select throws_ok($$ select pg_temp.agendar('2025-01-11 17:00') $$, 'P0001', 'INVALID_SLOT', 'sábado no fechamento é recusado');

select lives_ok(
  $$ select pg_temp.agendar('2025-01-13 18:30', p_agora => '2025-01-07 10:00') $$, '6 dias à frente é aceito'
);
select throws_ok(
  $$ select pg_temp.agendar('2025-01-14 09:00', p_agora => '2025-01-07 10:00') $$,
  'P0001', 'INVALID_SLOT', '7 dias à frente é recusado'
);

select throws_ok($$ select pg_temp.agendar(null) $$, 'P0001', 'INVALID_SLOT', 'sem horário é recusado');
select throws_ok($$ select pg_temp.agendar('infinity') $$, 'P0001', 'INVALID_SLOT', 'horário infinito é recusado');
select throws_ok($$ select pg_temp.agendar('2025-01-07 11:00', p_id => null) $$, 'P0001', 'INVALID_SLOT', 'sem id é recusado');

-- ---------------------------------------------------------------------------
-- Grade e horários livres
-- ---------------------------------------------------------------------------

create function pg_temp.dias(p_agora text) returns setof text language sql as
$$
  select distinct to_char(g.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
  from private.grid(pg_temp.sp(p_agora)) g order by 1
$$;

create function pg_temp.livres(p_servico integer, p_barbeiro integer, p_dia text) returns setof text language sql as
$$
  select to_char(f at time zone 'America/Sao_Paulo', 'HH24:MI')
  from private.free_slots(p_servico, p_barbeiro, pg_temp.sp('2025-01-06 10:00')) f
  where to_char(f at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') = p_dia
$$;

select results_eq(
  $$ select pg_temp.dias('2025-01-06 10:00') $$,
  array['2025-01-06', '2025-01-07', '2025-01-08', '2025-01-09', '2025-01-10', '2025-01-11'],
  'a grade vai de hoje a +6, sem o domingo'
);
select results_eq(
  $$ select pg_temp.dias('2025-12-30 10:00') $$,
  array['2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03', '2026-01-05'],
  'a grade atravessa a virada de ano'
);
select lives_ok(
  $$ select pg_temp.agendar('2026-01-05 09:00', p_agora => '2025-12-30 10:00') $$, 'agendar para depois da virada é aceito'
);
select throws_ok(
  $$ select pg_temp.agendar('2026-01-06 09:00', p_agora => '2025-12-30 10:00') $$,
  'P0001', 'INVALID_SLOT', 'virada de ano: 7 dias à frente é recusado'
);

-- 21h30 de segunda em São Paulo já é terça em UTC
select results_eq(
  $$ select pg_temp.dias('2025-01-06 21:30') $$,
  array['2025-01-07', '2025-01-08', '2025-01-09', '2025-01-10', '2025-01-11'],
  '21h30: a janela conta a partir do dia de São Paulo'
);
select is(
  (select min(starts_at) from private.grid(pg_temp.sp('2025-01-06 21:30'))), '2025-01-07 12:00Z'::timestamptz,
  '21h30: o primeiro horário é amanhã às 9h de São Paulo'
);
select throws_ok(
  $$ select pg_temp.agendar('2025-01-13 09:00', p_agora => '2025-01-06 21:30') $$,
  'P0001', 'INVALID_SLOT', '21h30: +7 em São Paulo é recusado, mesmo sendo +6 em UTC'
);
select is(
  (select min(starts_at) from private.grid(pg_temp.sp('2025-01-12 15:00'))), pg_temp.sp('2025-01-13 09:00'),
  'no domingo, o primeiro horário é segunda às 9h'
);
select is(
  (select min(starts_at) from private.grid(pg_temp.sp('2025-01-06 18:01'))), pg_temp.sp('2025-01-07 09:00'),
  'depois do último horário do dia, o primeiro é o de amanhã'
);

select results_eq(
  $$ select pg_temp.livres(3, 3, '2025-01-10') $$,
  $$ select to_char(h, 'HH24:MI') from generate_series(
       timestamp '2025-01-10 09:00', timestamp '2025-01-10 18:00', interval '30 minutes') h $$,
  '45 minutos em dia vazio: de 09:00 a 18:00'
);
select results_eq(
  $$ select pg_temp.livres(1, 2, '2025-01-11') $$,
  $$ select to_char(h, 'HH24:MI') from generate_series(
       timestamp '2025-01-11 08:00', timestamp '2025-01-11 16:30', interval '30 minutes') h $$,
  '30 minutos em sábado vazio: de 08:00 a 16:30'
);

-- ---------------------------------------------------------------------------
-- Quem faz o quê
-- ---------------------------------------------------------------------------

select throws_ok(
  format('select pg_temp.agendar(%L, %s, 2)', '2025-01-10 09:00', s), 'P0001', 'INVALID_SLOT',
  'Pedro não faz o serviço ' || s
) from unnest(array[2, 4]) s;
select is_empty(
  format('select private.free_slots(%s, 2, pg_temp.sp(%L))', s, '2025-01-06 10:00'),
  'Pedro não tem horários para o serviço ' || s
) from unnest(array[2, 4]) s;
select lives_ok($$ select pg_temp.agendar('2025-01-10 09:00', 1, 2) $$, 'Pedro faz o serviço 1');
select lives_ok($$ select pg_temp.agendar('2025-01-10 10:00', 3, 2) $$, 'Pedro faz o serviço 3');
select throws_ok($$ select pg_temp.agendar('2025-01-10 11:00', 99) $$, 'P0001', 'INVALID_SLOT', 'serviço inexistente é recusado');
select throws_ok($$ select pg_temp.agendar('2025-01-10 11:00', 1, 99) $$, 'P0001', 'INVALID_SLOT', 'barbeiro inexistente é recusado');

-- ---------------------------------------------------------------------------
-- Nome
-- ---------------------------------------------------------------------------

select throws_ok(
  format('select pg_temp.agendar(%L, p_nome => %L)', '2025-01-09 09:00', n.nome), 'P0001', 'INVALID_NAME', n.caso
)
from (values
  ('A', 'nome com 1 letra é recusado'),
  (repeat('a', 41), 'nome com 41 letras é recusado'),
  (E'  \t ', 'nome só com espaços é recusado'),
  ('   A   ', 'espaços em volta não completam o mínimo'),
  (null, 'sem nome é recusado')
) as n (nome, caso);
select lives_ok($$ select pg_temp.agendar('2025-01-09 09:00', p_nome => 'Jô') $$, 'nome com 2 letras é aceito');
select lives_ok(
  $$ select pg_temp.agendar('2025-01-09 09:30', p_nome => repeat('ã', 40)) $$, 'nome com 40 letras acentuadas é aceito'
);
select is(
  pg_temp.agendar('2025-01-09 10:00', p_nome => E'  Ana \n  Maria  ') ->> 'customer_name', 'Ana Maria',
  'espaços repetidos viram um só'
);

-- ---------------------------------------------------------------------------
-- Resposta, repetição do pedido e limite de 2
-- ---------------------------------------------------------------------------

insert into auth.users (id, is_anonymous) values
  ('a0000000-0000-4000-8000-000000000001', true),
  ('b0000000-0000-4000-8000-000000000001', true);

create function pg_temp.pedido(
  p_id text, p_quando text, p_servico integer default 3, p_barbeiro integer default 3,
  p_nome text default 'Ana Maria', p_visitante uuid default 'a0000000-0000-4000-8000-000000000001',
  p_agora text default '2025-01-06 10:00'
) returns jsonb language sql as
$$
  select pg_temp.agendar(p_quando, p_servico, p_barbeiro, p_agora, p_nome, p_visitante,
    ('d0000000-0000-4000-8000-00000000000' || p_id)::uuid)
$$;

select is(
  pg_temp.pedido('1', '2025-01-08 10:00'),
  jsonb_build_object(
    'id', 'd0000000-0000-4000-8000-000000000001', 'service_id', 3, 'professional_id', 3,
    'starts_at', pg_temp.sp('2025-01-08 10:00'), 'ends_at', pg_temp.sp('2025-01-08 11:00'),
    'customer_name', 'Ana Maria', 'created_at', pg_temp.sp('2025-01-06 10:00')
  ),
  'a resposta traz o agendamento, com 45 minutos ocupando dois blocos'
);
select is(
  pg_temp.pedido('1', '2025-01-08 10:00', p_agora => '2025-01-06 10:05') ->> 'created_at',
  to_jsonb(pg_temp.sp('2025-01-06 10:00')) #>> '{}',
  'mesmo id e mesmos dados devolve o que já existe'
);
select is(
  pg_temp.pedido('1', '2025-01-08 10:00', p_nome => ' Ana   Maria ') ->> 'customer_name', 'Ana Maria',
  'mesmo id e mesmo nome com espaços a mais devolve o que já existe'
);

select throws_ok($$ select pg_temp.pedido('1', '2025-01-08 10:00', p_nome => 'Bia') $$, 'P0001', 'ID_REUSED', 'mesmo id com outro nome');
select throws_ok($$ select pg_temp.pedido('1', '2025-01-08 12:00') $$, 'P0001', 'ID_REUSED', 'mesmo id com outro horário');
select throws_ok($$ select pg_temp.pedido('1', '2025-01-08 10:00', 1) $$, 'P0001', 'ID_REUSED', 'mesmo id com outro serviço');
select throws_ok($$ select pg_temp.pedido('1', '2025-01-08 10:00', 3, 1) $$, 'P0001', 'ID_REUSED', 'mesmo id com outro barbeiro');
select throws_ok(
  $$ select pg_temp.pedido('1', '2025-01-08 10:00', p_visitante => 'b0000000-0000-4000-8000-000000000001') $$,
  'P0001', 'ID_REUSED', 'mesmo id e mesmos dados, mas outro dono'
);

select lives_ok($$ select pg_temp.pedido('2', '2025-01-08 13:00') $$, 'segundo horário é aceito');
select throws_ok($$ select pg_temp.pedido('3', '2025-01-08 15:00') $$, 'P0001', 'LIMIT_REACHED', 'terceiro horário futuro é recusado');
select lives_ok($$ select pg_temp.pedido('2', '2025-01-08 13:00') $$, 'repetir o segundo pedido não esbarra no limite');
select is(
  (select count(*) from public.bookings where visitor_id = 'a0000000-0000-4000-8000-000000000001'), 2::bigint,
  'repetir pedidos não criou nada a mais'
);
select lives_ok(
  $$ select pg_temp.pedido('3', '2025-01-08 15:00', p_agora => '2025-01-08 10:00') $$,
  'horário que já começou não conta no limite'
);

-- ---------------------------------------------------------------------------
-- Sessão
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select pg_temp.agendar('2025-01-09 15:00', p_visitante => null) $$, 'P0001', 'NO_SESSION', 'sem visitante'
);
select throws_ok(
  $$ select pg_temp.agendar('2025-01-09 15:00', p_visitante => 'c0000000-0000-4000-8000-000000000001') $$,
  'P0001', 'NO_SESSION', 'visitante já apagado'
);

-- ---------------------------------------------------------------------------
-- Horário em dobro
-- ---------------------------------------------------------------------------

select is(
  (pg_temp.agendar('2025-01-10 10:30', 1, 3) ->> 'ends_at')::timestamptz, pg_temp.sp('2025-01-10 11:00'),
  '30 minutos ocupam um bloco'
);
select throws_ok($$ select pg_temp.agendar('2025-01-10 10:30', 1, 3) $$, 'P0001', 'SLOT_TAKEN', 'mesmo horário');
select throws_ok(
  $$ select pg_temp.agendar('2025-01-10 10:00', 3, 3) $$, 'P0001', 'SLOT_TAKEN',
  'sobreposição parcial: 45 minutos às 10:00 contra 30 minutos às 10:30'
);
select results_eq(
  $$ select h from pg_temp.livres(3, 3, '2025-01-10') h where h between '09:00' and '11:30' $$,
  array['09:00', '09:30', '11:00', '11:30'],
  '45 minutos: 10:00 e 10:30 somem da lista'
);
select results_eq(
  $$ select h from pg_temp.livres(1, 3, '2025-01-10') h where h between '09:30' and '11:00' $$,
  array['09:30', '10:00', '11:00'],
  '30 minutos: só 10:30 some da lista'
);
select lives_ok($$ select pg_temp.agendar('2025-01-10 09:30', 3, 3) $$, 'terminar quando o outro começa é aceito');
select lives_ok($$ select pg_temp.agendar('2025-01-10 11:00', 2, 3) $$, 'começar quando o outro termina é aceito');
select throws_ok(
  $$ select pg_temp.agendar('2025-01-10 11:00', 4, 3) $$, 'P0001', 'SLOT_TAKEN', '20 minutos ocupam o bloco inteiro'
);
select lives_ok($$ select pg_temp.agendar('2025-01-10 10:30', 1, 1) $$, 'mesmo horário com outro barbeiro é aceito');

-- A tabela se protege mesmo sem passar pela função
create function pg_temp.direto(
  p_visitante uuid, p_exemplo boolean, p_telefone text, p_servico integer, p_barbeiro integer, p_quando text
) returns void language sql as
$$
  insert into public.bookings
    (id, visitor_id, is_example, customer_name, customer_phone, service_id, professional_id, starts_at, ends_at)
  values (gen_random_uuid(), p_visitante, p_exemplo, 'Direto', p_telefone, p_servico, p_barbeiro,
    pg_temp.sp(p_quando), pg_temp.sp(p_quando) + interval '30 minutes')
$$;

select throws_ok(
  $$ select pg_temp.direto(null, true, null, 1, 3, '2025-01-10 10:45') $$, '23P01', null, 'a tabela recusa sobreposição'
);
select throws_ok(
  $$ select pg_temp.direto(null, true, null, 2, 2, '2025-01-10 15:00') $$, '23503', null,
  'a tabela recusa serviço que o barbeiro não faz'
);
select throws_ok(
  $$ select pg_temp.direto('b0000000-0000-4000-8000-000000000001', false, '(00) 90000-0001', 1, 3, '2025-01-10 15:00') $$,
  '23514', null, 'a tabela recusa telefone de visitante'
);
select throws_ok(
  $$ select pg_temp.direto(null, false, null, 1, 3, '2025-01-10 15:00') $$, '23514', null,
  'a tabela recusa agendamento sem dono que não seja exemplo'
);
select throws_ok(
  $$ select pg_temp.direto('b0000000-0000-4000-8000-000000000001', true, null, 1, 3, '2025-01-10 15:00') $$,
  '23514', null, 'a tabela recusa exemplo com dono'
);

select * from finish();
rollback;
