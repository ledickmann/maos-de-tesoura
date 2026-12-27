-- Marcas e bloqueios. A hora vai sempre por parâmetro e tudo acontece em 2025:
-- o resultado não depende do dia nem da hora em que o teste roda.
begin;
select no_plan();

-- Data e hora de São Paulo
create function pg_temp.sp(p_local text) returns timestamptz language sql as
$$ select p_local::timestamp at time zone 'America/Sao_Paulo' $$;

create function pg_temp.hora(p_quando timestamptz) returns text language sql as
$$ select to_char(p_quando at time zone 'America/Sao_Paulo', 'HH24:MI') $$;

create function pg_temp.visitante(p_letra text) returns uuid language sql as
$$ select (p_letra || '0000000-0000-4000-8000-000000000001')::uuid $$;

create function pg_temp.agendamento(p_numero integer) returns uuid language sql as
$$ select ('d0000000-0000-4000-8000-00000000000' || p_numero)::uuid $$;

insert into auth.users (id, is_anonymous)
select pg_temp.visitante(v), true from unnest(array['a', 'b', 'c', 'e', 'f']) v;

-- 06/01/2025 é segunda-feira, e "agora" é sempre 10:00 dela, salvo onde se diz outra.
-- Tudo com João. Os de 60 minutos são Corte + Barba.
insert into public.bookings
  (id, visitor_id, is_example, customer_name, service_id, professional_id, starts_at, ends_at)
select pg_temp.agendamento(numero), pg_temp.visitante(dono), dono is null, 'Teste', servico, 1,
  pg_temp.sp(quando), pg_temp.sp(quando) + minutos * interval '1 minute'
from (values
  (1, 'a', '2025-01-06 09:00', 1, 30),
  (2, null, '2025-01-06 09:30', 1, 30),
  (3, 'a', '2025-01-07 10:00', 3, 60),
  (4, null, '2025-01-07 13:00', 3, 60),
  (5, 'b', '2025-01-07 15:00', 3, 60)
) as t (numero, dono, quando, servico, minutos);

create function pg_temp.agenda(
  p_visitante text, p_dia text, p_barbeiro integer default 1, p_agora text default '2025-01-06 10:00'
) returns table (tipo text, inicio text, fim text, marca text) language sql as
$$
  select l.kind, pg_temp.hora(l.starts_at), pg_temp.hora(l.ends_at), l.mark
  from rows from (jsonb_to_recordset(
    private.day_agenda(pg_temp.visitante(p_visitante), p_barbeiro, p_dia::date, pg_temp.sp(p_agora)) -> 'rows'
  ) as (kind text, starts_at timestamptz, ends_at timestamptz, mark text)) with ordinality as l
  order by l.ordinality
$$;

-- ---------------------------------------------------------------------------
-- Marcas
-- ---------------------------------------------------------------------------

create function pg_temp.marcar(
  p_visitante text, p_numero integer, p_status text, p_agora text default '2025-01-06 10:00'
) returns void language sql as
$$
  select private.do_mark(
    pg_temp.visitante(p_visitante), pg_temp.agendamento(p_numero), p_status, pg_temp.sp(p_agora))
$$;

create function pg_temp.marcas(p_visitante text) returns table (numero integer, status text) language sql as
$$
  select right(booking_id::text, 1)::integer, status
  from public.visitor_marks where visitor_id = pg_temp.visitante(p_visitante) order by 1
$$;

select lives_ok(
  format('select pg_temp.marcar(%L, %s, %L)', 'a', m.numero, m.status), 'marcar ' || m.caso
)
from (values
  (1, 'attended', 'o próprio que já passou'), (2, 'no_show', 'o exemplo que já passou'),
  (3, 'no_show', 'o próprio de amanhã'), (4, 'attended', 'o exemplo de amanhã')
) as m (numero, status, caso);
select results_eq(
  $$ select * from pg_temp.marcas('a') $$,
  $$ values (1, 'attended'), (2, 'no_show'), (3, 'no_show'), (4, 'attended') $$,
  'as quatro marcas ficam gravadas'
);

select results_eq(
  $$ select tipo, inicio, marca from pg_temp.agenda('a', '2025-01-07') $$,
  $$ values ('own', '10:00', 'no_show'), ('example', '13:00', 'attended'), ('reserved', '15:00', null) $$,
  'a agenda traz a marca no próprio e no exemplo'
);
select results_eq(
  $$ select tipo, inicio, marca from pg_temp.agenda('b', '2025-01-07') $$,
  $$ values ('reserved', '10:00', null), ('example', '13:00', null), ('own', '15:00', null) $$,
  'as marcas de A não aparecem para B, nem no exemplo que os dois veem'
);
select is_empty(
  $$ select l from jsonb_array_elements(
       private.day_agenda(pg_temp.visitante('b'), 1, '2025-01-07', pg_temp.sp('2025-01-06 10:00')) -> 'rows') l
     where (l ->> 'kind' = 'reserved') = (l ? 'mark') $$,
  'sem marca, a chave vem nula no próprio e no exemplo; em reservado nem existe'
);

select pg_temp.marcar('a', 3, 'attended', '2025-01-08 10:00');
select results_eq(
  $$ select status, created_at from public.visitor_marks
     where visitor_id = pg_temp.visitante('a') and booking_id = pg_temp.agendamento(3) $$,
  $$ values ('attended', pg_temp.sp('2025-01-06 10:00')) $$,
  'trocar muda a marca que existe, sem criar outra nem adiar os 7 dias da limpeza'
);
select lives_ok($$ select pg_temp.marcar('a', 3, 'attended') $$, 'repetir a mesma marca não dá erro');

select pg_temp.marcar('b', 4, 'no_show');
select lives_ok($$ select pg_temp.marcar('a', 4, null) $$, 'desfazer');
select lives_ok($$ select pg_temp.marcar('a', 4, null) $$, 'desfazer o que não tem marca não dá erro');
select results_eq(
  $$ select * from pg_temp.marcas('a') $$,
  $$ values (1, 'attended'), (2, 'no_show'), (3, 'attended') $$,
  'desfazer apaga só aquela marca'
);
select results_eq(
  $$ select * from pg_temp.marcas('b') $$, $$ values (4, 'no_show') $$,
  'cada um tem a sua marca no mesmo exemplo'
);

-- O de outro visitante e o que não existe: mesma resposta
select throws_ok(
  format('select pg_temp.marcar(%L, %s, %L)', 'a', n.numero, s.status), 'P0001', 'NOT_FOUND',
  format('%s, status %s: NOT_FOUND', n.caso, coalesce(s.status, 'nulo'))
)
from (values ('5', 'agendamento de B'), ('9', 'agendamento inexistente'), ('null', 'sem agendamento'))
  as n (numero, caso)
cross join (values ('attended'), ('no_show'), (null), ('outro')) as s (status);

select throws_ok(
  format('select pg_temp.marcar(%L, 3, %L)', 'a', s), '23514', null, format('status "%s" é recusado', s)
)
from unnest(array['', 'ATTENDED', 'cancelled']) s;
select results_eq(
  $$ select * from pg_temp.marcas('a') $$,
  $$ values (1, 'attended'), (2, 'no_show'), (3, 'attended') $$,
  'as recusas não gravam nem trocam nada'
);

delete from public.bookings where id = pg_temp.agendamento(2);
select results_eq(
  $$ select numero from pg_temp.marcas('a') $$, array[1, 3], 'a marca some junto com o agendamento'
);

-- ---------------------------------------------------------------------------
-- Bloqueios: gravar, repetir e liberar
-- ---------------------------------------------------------------------------

create function pg_temp.bloquear(
  p_visitante text, p_quando text, p_bloquear boolean default true, p_barbeiro integer default 1,
  p_agora text default '2025-01-06 10:00'
) returns void language sql as
$$
  select private.do_block(
    pg_temp.visitante(p_visitante), p_barbeiro, pg_temp.sp(p_quando), p_bloquear, pg_temp.sp(p_agora))
$$;

create function pg_temp.bloqueios(p_visitante text) returns setof text language sql as
$$
  select professional_id || ' ' || to_char(starts_at at time zone 'America/Sao_Paulo', 'DD HH24:MI')
  from public.visitor_blocks where visitor_id = pg_temp.visitante(p_visitante) order by 1
$$;

select lives_ok(format('select pg_temp.bloquear(%L, %L)', 'c', b.quando), 'bloquear ' || b.caso)
from (values
  ('2025-01-06 10:30', 'hoje, daqui a 30 minutos'),
  ('2025-01-07 09:00', 'dia útil na abertura'), ('2025-01-07 18:30', 'dia útil no último bloco'),
  ('2025-01-11 08:00', 'sábado na abertura'), ('2025-01-11 16:30', 'sábado no último bloco'),
  ('2025-01-07 09:30', 'até onde começa o de outro'), ('2025-01-07 11:00', 'de onde termina o de outro')
) as b (quando, caso);
select lives_ok(
  $$ select pg_temp.bloquear('c', '2025-01-07 09:30', p_agora => '2025-01-07 09:29') $$,
  'bloquear de novo, 1 minuto antes de começar, não dá erro'
);
select lives_ok(
  $$ select pg_temp.bloquear('c', '2025-01-07 09:30', p_barbeiro => 2, p_agora => '2025-01-07 09:29') $$,
  'bloquear não exige antecedência: basta não ter começado'
);
select lives_ok(
  $$ select pg_temp.bloquear('c', '2025-01-13 18:30', p_agora => '2025-01-07 10:00') $$,
  'bloquear 6 dias à frente'
);
select results_eq(
  $$ select pg_temp.bloqueios('c') $$,
  array['1 06 10:30', '1 07 09:00', '1 07 09:30', '1 07 11:00', '1 07 18:30', '1 11 08:00', '1 11 16:30',
        '1 13 18:30', '2 07 09:30'],
  'cada bloqueio entra uma vez só, no horário e no barbeiro pedidos'
);
select results_eq(
  $$ select * from pg_temp.agenda('c', '2025-01-07') $$,
  $$ values ('blocked', '09:00', '09:30', null), ('blocked', '09:30', '10:00', null),
            ('reserved', '10:00', '11:00', null), ('blocked', '11:00', '11:30', null),
            ('example', '13:00', '14:00', null), ('reserved', '15:00', '16:00', null),
            ('blocked', '18:30', '19:00', null) $$,
  'a agenda de quem bloqueou mostra os bloqueios em ordem de horário'
);
select set_eq(
  $$ select array(select jsonb_object_keys(l) order by 1) from jsonb_array_elements(
       private.day_agenda(pg_temp.visitante('c'), 1, '2025-01-07', pg_temp.sp('2025-01-06 10:00')) -> 'rows') l
     where l ->> 'kind' = 'blocked' $$,
  $$ values (array['ends_at', 'kind', 'starts_at']) $$,
  'a linha de bloqueio tem só tipo, início e fim'
);
select is_empty(
  $$ select 1 from pg_temp.agenda('b', '2025-01-07') where tipo = 'blocked' $$,
  'os bloqueios de um não aparecem para outro'
);

select lives_ok($$ select pg_temp.bloquear('b', '2025-01-07 09:00') $$, 'dois visitantes bloqueiam o mesmo horário');
select lives_ok($$ select pg_temp.bloquear('c', '2025-01-07 09:00', false) $$, 'liberar');
select lives_ok($$ select pg_temp.bloquear('c', '2025-01-07 09:00', false) $$, 'liberar de novo não dá erro');
select lives_ok(
  $$ select pg_temp.bloquear('c', '2025-01-07 09:30', false, p_agora => '2025-01-07 12:00') $$,
  'liberar um que já passou não dá erro'
);
select results_eq(
  $$ select pg_temp.bloqueios('c') $$,
  array['1 06 10:30', '1 07 11:00', '1 07 18:30', '1 11 08:00', '1 11 16:30', '1 13 18:30', '2 07 09:30'],
  'liberar tira só aquele horário daquele barbeiro'
);
select results_eq(
  $$ select pg_temp.bloqueios('b') $$, array['1 07 09:00'], 'o de B continua depois que o outro liberou'
);

-- ---------------------------------------------------------------------------
-- Bloqueios: recusas. A tem o próprio às 10:00; o exemplo é às 13:00 e o de B, às 15:00
-- ---------------------------------------------------------------------------

select throws_ok(
  format('select pg_temp.bloquear(%L, %L, p_barbeiro => %L)', 'a', r.quando, r.barbeiro),
  'P0001', r.erro, 'bloquear ' || r.caso
)
from (values
  ('2025-01-06 09:30', 1, 'INVALID_SLOT', 'horário passado'),
  ('2025-01-06 10:00', 1, 'INVALID_SLOT', 'horário que começa agora'),
  ('2025-01-07 09:15', 1, 'INVALID_SLOT', 'fora da grade'),
  ('2025-01-07 09:00:01', 1, 'INVALID_SLOT', 'um segundo fora da grade'),
  ('2025-01-07 08:30', 1, 'INVALID_SLOT', 'dia útil antes de abrir'),
  ('2025-01-07 19:00', 1, 'INVALID_SLOT', 'dia útil no fechamento'),
  ('2025-01-11 07:30', 1, 'INVALID_SLOT', 'sábado antes de abrir'),
  ('2025-01-11 17:00', 1, 'INVALID_SLOT', 'sábado no fechamento'),
  ('2025-01-12 10:00', 1, 'INVALID_SLOT', 'domingo'),
  ('2025-01-13 09:00', 1, 'INVALID_SLOT', '7 dias à frente'),
  ('2025-01-07 12:00', 99, 'INVALID_SLOT', 'barbeiro inexistente'),
  ('2025-01-07 12:00', 0, 'INVALID_SLOT', 'barbeiro zero'),
  ('2025-01-07 12:00', null, 'INVALID_SLOT', 'sem barbeiro'),
  (null, 1, 'INVALID_SLOT', 'sem horário'),
  ('infinity', 1, 'INVALID_SLOT', 'horário infinito'),
  ('-infinity', 1, 'INVALID_SLOT', 'horário infinito no passado'),
  ('2025-01-07 10:00', 1, 'SLOT_TAKEN', 'em cima do próprio'),
  ('2025-01-07 10:30', 1, 'SLOT_TAKEN', 'na segunda metade do próprio de 60 minutos'),
  ('2025-01-07 13:00', 1, 'SLOT_TAKEN', 'em cima do exemplo'),
  ('2025-01-07 13:30', 1, 'SLOT_TAKEN', 'na segunda metade do exemplo'),
  ('2025-01-07 15:00', 1, 'SLOT_TAKEN', 'em cima do reservado'),
  ('2025-01-07 15:30', 1, 'SLOT_TAKEN', 'na segunda metade do reservado')
) as r (quando, barbeiro, erro, caso);
-- 21h30 de segunda em São Paulo já é terça em UTC
select throws_ok(
  $$ select pg_temp.bloquear('a', '2025-01-13 09:00', p_agora => '2025-01-06 21:30') $$,
  'P0001', 'INVALID_SLOT', '21h30: +7 em São Paulo é recusado, mesmo sendo +6 em UTC'
);
select lives_ok(
  $$ select pg_temp.bloquear('a', '2025-01-07 12:00', null) $$, 'sem dizer se bloqueia ou libera não dá erro'
);
select is_empty($$ select pg_temp.bloqueios('a') $$, 'nenhuma das recusas gravou bloqueio');

-- ---------------------------------------------------------------------------
-- Limite de 40 bloqueios futuros
-- ---------------------------------------------------------------------------

-- Quarta e quinta têm 20 blocos cada
select is(
  (select count(pg_temp.bloquear('e', to_char(h, 'YYYY-MM-DD HH24:MI')) is null)
   from generate_series(timestamp '2025-01-08 09:00', timestamp '2025-01-09 18:30', interval '30 minutes') h
   where h::time between '09:00' and '18:30'),
  40::bigint, 'bloquear 40 horários'
);
select throws_ok(
  $$ select pg_temp.bloquear('e', '2025-01-10 09:00') $$, 'P0001', 'BLOCK_LIMIT', 'o 41º é recusado'
);
select throws_ok(
  $$ select pg_temp.bloquear('e', '2025-01-08 09:00', p_barbeiro => 2) $$, 'P0001', 'BLOCK_LIMIT',
  'o limite soma todos os barbeiros'
);
select lives_ok($$ select pg_temp.bloquear('e', '2025-01-08 09:00') $$, 'com 40, repetir um deles não dá erro');
select is((select count(*) from pg_temp.bloqueios('e')), 40::bigint, 'continuam 40');
select lives_ok($$ select pg_temp.bloquear('c', '2025-01-08 09:00') $$, 'o limite de um não vale para outro');

select pg_temp.bloquear('e', '2025-01-08 09:00', false);
select lives_ok($$ select pg_temp.bloquear('e', '2025-01-10 09:00') $$, 'liberar um abre lugar para outro');
select throws_ok(
  $$ select pg_temp.bloquear('e', '2025-01-10 09:30') $$, 'P0001', 'BLOCK_LIMIT', 'e só para um'
);
select lives_ok(
  $$ select pg_temp.bloquear('e', '2025-01-10 09:30', p_agora => '2025-01-08 09:30') $$,
  'bloqueio que já começou não conta no limite'
);

-- ---------------------------------------------------------------------------
-- Horários livres e agendamento. Carlos, sexta, 10/01: F bloqueia as 14:00
-- ---------------------------------------------------------------------------

select pg_temp.bloquear('f', '2025-01-10 14:00', p_barbeiro => 3);

create function pg_temp.livres(p_visitante text, p_servico integer, p_barbeiro integer default 3)
returns setof text language sql as
$$
  select pg_temp.hora(l) from private.free_slots_for(
    pg_temp.visitante(p_visitante), p_servico, p_barbeiro, pg_temp.sp('2025-01-06 10:00')) l
  where private.local_day(l) = '2025-01-10' and pg_temp.hora(l) between '13:00' and '15:00'
$$;

select results_eq(
  $$ select pg_temp.livres('f', 1) $$, array['13:00', '13:30', '14:30', '15:00'],
  '30 minutos: só o horário bloqueado some'
);
select results_eq(
  $$ select pg_temp.livres('f', 3) $$, array['13:00', '14:30', '15:00'],
  '60 minutos: some também o que alcança o bloqueio'
);
select results_eq(
  $$ select pg_temp.livres('f', 3, 1) $$, array['13:00', '13:30', '14:00', '14:30', '15:00'],
  'com outro barbeiro nada some'
);
select results_eq(
  format('select private.free_slots_for(%L, %s, 3, pg_temp.sp(%L))', v.id, s, '2025-01-06 10:00'),
  format('select private.free_slots(%s, 3, pg_temp.sp(%L))', s, '2025-01-06 10:00'),
  format('%s: o bloqueio de outro não muda nada no serviço %s', v.caso, s)
)
from (values (pg_temp.visitante('b'), 'visitante B'), (null, 'sem sessão')) as v (id, caso)
cross join unnest(array[1, 3]) s;

create function pg_temp.agendar(
  p_visitante text, p_numero integer, p_quando text, p_servico integer default 1, p_barbeiro integer default 3
) returns jsonb language sql as
$$
  select private.do_book(pg_temp.visitante(p_visitante), pg_temp.agendamento(p_numero), p_servico, p_barbeiro,
    pg_temp.sp(p_quando), 'Teste', pg_temp.sp('2025-01-06 10:00'))
$$;

select throws_ok(
  $$ select pg_temp.agendar('f', 6, '2025-01-10 14:00') $$, 'P0001', 'INVALID_SLOT',
  'agendar no horário que a própria pessoa bloqueou é recusado'
);
select throws_ok(
  $$ select pg_temp.agendar('f', 6, '2025-01-10 13:30', 3) $$, 'P0001', 'INVALID_SLOT',
  'serviço de 60 minutos que alcança o bloqueio é recusado'
);
select lives_ok(
  $$ select pg_temp.agendar('f', 6, '2025-01-10 13:00', 3) $$, 'serviço que termina onde o bloqueio começa é aceito'
);
select lives_ok(
  $$ select pg_temp.agendar('f', 7, '2025-01-10 14:00', 1, 1) $$, 'mesmo horário com outro barbeiro é aceito'
);

-- Pela função não se chega a isto; gravado à mão, prova que repetir o pedido vem antes
insert into public.visitor_blocks (visitor_id, professional_id, starts_at, ends_at) values
  (pg_temp.visitante('f'), 3, pg_temp.sp('2025-01-10 13:00'), pg_temp.sp('2025-01-10 13:30'));
select is(
  pg_temp.agendar('f', 6, '2025-01-10 13:00', 3) ->> 'id', pg_temp.agendamento(6)::text,
  'repetir um pedido já gravado devolve o agendamento, mesmo com bloqueio em cima'
);
select results_eq(
  $$ select tipo, inicio, fim from pg_temp.agenda('f', '2025-01-10', 3) $$,
  $$ values ('own', '13:00', '14:00'), ('blocked', '14:00', '14:30') $$,
  'o próprio agendamento esconde o bloqueio embaixo dele'
);

-- B marca 60 minutos em cima de um bloqueio inteiro e do seguinte
select pg_temp.bloquear('f', '2025-01-10 14:30', p_barbeiro => 3);
select lives_ok(
  $$ select pg_temp.agendar('b', 8, '2025-01-10 14:00', 3) $$, 'o bloqueio de um não impede outro de agendar'
);
select results_eq(
  $$ select tipo, inicio, fim from pg_temp.agenda('f', '2025-01-10', 3) $$,
  $$ values ('own', '13:00', '14:00'), ('reserved', '14:00', '15:00') $$,
  'reservado em cima de dois bloqueios: aparece só ele'
);
select lives_ok(
  $$ select pg_temp.bloquear('f', '2025-01-10 14:00', false, 3) $$, 'liberar o que está embaixo do reservado não dá erro'
);
delete from public.bookings where id = pg_temp.agendamento(8);
select results_eq(
  $$ select tipo, inicio, fim from pg_temp.agenda('f', '2025-01-10', 3) $$,
  $$ values ('own', '13:00', '14:00'), ('blocked', '14:30', '15:00') $$,
  'sem o reservado, o bloqueio que ficou volta a aparecer'
);

-- ---------------------------------------------------------------------------
-- Sessão
-- ---------------------------------------------------------------------------

delete from auth.users where id = pg_temp.visitante('c');
select is_empty($$ select pg_temp.bloqueios('c') $$, 'os bloqueios somem junto com o visitante');

select throws_ok(
  format('select pg_temp.marcar(%L, 4, %L)', v.letra, 'attended'), 'P0001', 'NO_SESSION', 'marcar ' || v.caso
)
from (values ('c', 'com o visitante já apagado'), (null, 'sem visitante')) as v (letra, caso);
select throws_ok(
  format('select pg_temp.bloquear(%L, %L)', v.letra, '2025-01-10 17:00'), 'P0001', 'NO_SESSION',
  'bloquear ' || v.caso
)
from (values ('c', 'com o visitante já apagado'), (null, 'sem visitante')) as v (letra, caso);

select * from finish();
rollback;
