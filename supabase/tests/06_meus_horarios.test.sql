-- Cancelar e remarcar. A hora vai sempre por parâmetro e tudo acontece em 2025:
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

insert into auth.users (id, is_anonymous, created_at)
select pg_temp.visitante(v), true, pg_temp.sp('2025-01-06 08:00') from unnest(array['a', 'b', 'c']) v;

-- 06/01/2025 é segunda-feira, e "agora" é sempre 10:00 dela, salvo onde se diz outra.
-- Os de 60 minutos são Corte + Barba.
insert into public.bookings
  (id, visitor_id, is_example, customer_name, service_id, professional_id, starts_at, ends_at, created_at)
select pg_temp.agendamento(numero), pg_temp.visitante(dono), dono is null, nome, servico, barbeiro,
  pg_temp.sp(quando), pg_temp.sp(quando) + minutos * interval '1 minute', pg_temp.sp('2025-01-06 09:00')
from (values
  (1, 'a', 'Ana', 1, '2025-01-08 10:00', 3, 60),
  (2, 'a', 'Ana', 1, '2025-01-09 11:00', 1, 30),
  (3, 'b', 'Bia', 1, '2025-01-08 14:00', 3, 60),
  (4, null, 'Rafael', 1, '2025-01-08 16:00', 3, 60),
  (5, 'c', 'Caio', 3, '2025-01-08 10:00', 2, 30)
) as t (numero, dono, nome, barbeiro, quando, servico, minutos);

insert into public.visitor_blocks (visitor_id, professional_id, starts_at, ends_at)
select pg_temp.visitante(dono), 1, pg_temp.sp(quando), pg_temp.sp(quando) + interval '30 minutes'
from (values ('a', '2025-01-08 12:00'), ('b', '2025-01-08 09:00')) as t (dono, quando);

create function pg_temp.cancelar(
  p_visitante text, p_numero integer, p_agora text default '2025-01-06 10:00'
) returns void language sql as
$$ select private.do_cancel(pg_temp.visitante(p_visitante), pg_temp.agendamento(p_numero), pg_temp.sp(p_agora)) $$;

create function pg_temp.opcoes(
  p_visitante text, p_numero integer, p_agora text default '2025-01-06 10:00'
) returns setof timestamptz language sql as
$$
  select private.reschedule_slots(
    pg_temp.visitante(p_visitante), pg_temp.agendamento(p_numero), pg_temp.sp(p_agora))
$$;

create function pg_temp.remarcar(
  p_visitante text, p_numero integer, p_quando text, p_agora text default '2025-01-06 10:00'
) returns jsonb language sql as
$$
  select private.do_reschedule(
    pg_temp.visitante(p_visitante), pg_temp.agendamento(p_numero), pg_temp.sp(p_quando), pg_temp.sp(p_agora))
$$;

-- Roda o comando, desfaz e devolve 'OK' ou o erro: um caso não atrapalha o outro
create function pg_temp.resultado(p_comando text) returns text language plpgsql as
$$
begin
  execute p_comando;
  raise exception 'OK';
exception when others then
  return sqlerrm;
end
$$;

create function pg_temp.agenda(p_visitante text, p_dia text, p_barbeiro integer default 1)
returns table (tipo text, inicio text, fim text, marca text) language sql as
$$
  select l.kind, pg_temp.hora(l.starts_at), pg_temp.hora(l.ends_at), l.mark
  from rows from (jsonb_to_recordset(
    private.day_agenda(
      pg_temp.visitante(p_visitante), p_barbeiro, p_dia::date, pg_temp.sp('2025-01-06 10:00')) -> 'rows'
  ) as (kind text, starts_at timestamptz, ends_at timestamptz, mark text)) with ordinality as l
  order by l.ordinality
$$;

-- Está livre para quem chega agora, num serviço de 30 minutos?
create function pg_temp.livre(p_quando text, p_barbeiro integer default 1) returns boolean language sql as
$$
  select pg_temp.sp(p_quando) in (select private.free_slots(1, p_barbeiro, pg_temp.sp('2025-01-06 10:00')))
$$;

-- ---------------------------------------------------------------------------
-- Quem pode mudar o quê, e até quando: igual nas três funções
-- ---------------------------------------------------------------------------

create temp table funcoes (nome text, comando text);
insert into funcoes values
  ('cancelar', 'select pg_temp.cancelar(%L, %L, %L)'),
  ('ver opções', 'select pg_temp.opcoes(%L, %L, %L)'),
  ('remarcar', 'select pg_temp.remarcar(%L, %L, ''2025-01-10 18:00'', %L)'),
  ('remarcar para o mesmo horário', 'select pg_temp.remarcar(%L, %L, ''2025-01-08 10:00'', %L)');

-- O 1 é quarta às 10:00
select is(
  pg_temp.resultado(format(f.comando, 'a', 1, l.agora)), l.esperado, format('%s %s', f.nome, l.caso)
)
from funcoes f
cross join (values
  ('2025-01-08 07:59:59', 'OK', 'com 2h00min01s'),
  ('2025-01-08 08:00:00', 'OK', 'com 2h00 exatas'),
  ('2025-01-08 08:00:00.000001', 'TOO_LATE', 'com um microssegundo a menos que 2h00'),
  ('2025-01-08 08:00:01', 'TOO_LATE', 'com 1h59min59s'),
  ('2025-01-08 08:01:00', 'TOO_LATE', 'com 1h59'),
  ('2025-01-08 10:00:00', 'TOO_LATE', 'na hora de começar'),
  ('2025-01-08 10:30:00', 'TOO_LATE', 'no meio do atendimento'),
  ('2025-01-08 12:00:00', 'TOO_LATE', 'depois de terminar')
) as l (agora, esperado, caso);

-- O alheio responde igual ao inexistente também depois de passar: TOO_LATE
-- contaria que ele existe
select is(
  pg_temp.resultado(format(f.comando, n.visitante, n.numero, m.agora)), n.erro,
  format('%s %s, %s: %s', f.nome, n.caso, m.caso, n.erro)
)
from funcoes f
cross join (values
  ('a', 3, 'NOT_FOUND', 'o de outro visitante'), ('a', 4, 'NOT_FOUND', 'o de exemplo'),
  ('a', 9, 'NOT_FOUND', 'o que não existe'), ('a', null, 'NOT_FOUND', 'sem dizer qual'),
  ('f', 1, 'NOT_FOUND', 'com visitante que não existe'),
  (null, 1, 'NO_SESSION', 'sem visitante'), (null, 4, 'NO_SESSION', 'sem visitante, o de exemplo'),
  (null, null, 'NO_SESSION', 'sem visitante nem agendamento')
) as n (visitante, numero, erro, caso)
cross join (values
  ('2025-01-06 10:00', 'antes'), ('2025-01-08 20:00', 'depois de passar')
) as m (agora, caso);

-- ---------------------------------------------------------------------------
-- Para onde dá para remarcar. O 1, de A, tem 60 minutos
-- ---------------------------------------------------------------------------

select is(
  pg_temp.resultado(format('select pg_temp.remarcar(%L, 1, %L, %L)', 'a', r.quando, r.agora)),
  r.esperado, format('remarcar %s: %s', r.caso, r.esperado)
)
from (values
  ('2025-01-10 15:00', '2025-01-06 10:00', 'OK', 'para outro dia e outra hora'),
  ('2025-01-07 09:00', '2025-01-06 10:00', 'OK', 'para um dia antes, na abertura'),
  ('2025-01-08 10:30', '2025-01-06 10:00', 'OK', 'meia hora para a frente, em cima de si mesmo'),
  ('2025-01-08 09:30', '2025-01-06 10:00', 'OK', 'meia hora para trás, em cima de si mesmo'),
  ('2025-01-08 10:00', '2025-01-06 10:00', 'OK', 'para o mesmo horário'),
  ('2025-01-08 09:00', '2025-01-06 10:00', 'OK', 'para onde só outro bloqueou'),
  ('2025-01-08 11:00', '2025-01-06 10:00', 'OK', 'para terminar onde o próprio bloqueio começa'),
  ('2025-01-08 12:30', '2025-01-06 10:00', 'OK', 'para onde o próprio bloqueio termina'),
  ('2025-01-08 13:00', '2025-01-06 10:00', 'OK', 'para terminar onde o de outro começa'),
  ('2025-01-08 15:00', '2025-01-06 10:00', 'OK', 'para entre o de outro e o de exemplo'),
  ('2025-01-08 18:00', '2025-01-06 10:00', 'OK', 'para terminar no fechamento'),
  ('2025-01-11 08:00', '2025-01-06 10:00', 'OK', 'para sábado na abertura'),
  ('2025-01-11 16:00', '2025-01-06 10:00', 'OK', 'para sábado, terminando no fechamento'),

  -- As 2 horas valem para o horário que sai; o que entra segue a regra de marcar
  ('2025-01-06 10:30', '2025-01-06 10:00', 'OK', 'para daqui a 30 minutos'),
  ('2025-01-06 10:30', '2025-01-06 10:01', 'INVALID_SLOT', 'para daqui a 29 minutos'),
  ('2025-01-06 10:00', '2025-01-06 10:00', 'INVALID_SLOT', 'para agora'),
  ('2025-01-06 09:30', '2025-01-06 10:00', 'INVALID_SLOT', 'para hoje, no passado'),
  ('2025-01-03 10:00', '2025-01-06 10:00', 'INVALID_SLOT', 'para um dia passado'),

  ('2025-01-07 09:15', '2025-01-06 10:00', 'INVALID_SLOT', 'para fora da grade'),
  ('2025-01-07 09:00:01', '2025-01-06 10:00', 'INVALID_SLOT', 'para um segundo fora da grade'),
  ('2025-01-08 10:15', '2025-01-06 10:00', 'INVALID_SLOT', 'em cima de si mesmo, fora da grade'),
  ('2025-01-07 08:30', '2025-01-06 10:00', 'INVALID_SLOT', 'para antes de abrir'),
  ('2025-01-07 18:30', '2025-01-06 10:00', 'INVALID_SLOT', 'passando do fechamento'),
  ('2025-01-07 19:00', '2025-01-06 10:00', 'INVALID_SLOT', 'para o fechamento'),
  ('2025-01-11 16:30', '2025-01-06 10:00', 'INVALID_SLOT', 'passando do fechamento de sábado'),
  ('2025-01-12 10:00', '2025-01-06 10:00', 'INVALID_SLOT', 'para domingo'),
  ('2025-01-08 12:00', '2025-01-06 10:00', 'INVALID_SLOT', 'para o próprio bloqueio'),
  ('2025-01-08 11:30', '2025-01-06 10:00', 'INVALID_SLOT', 'alcançando o próprio bloqueio'),
  (null, '2025-01-06 10:00', 'INVALID_SLOT', 'sem horário'),
  ('infinity', '2025-01-06 10:00', 'INVALID_SLOT', 'para o infinito'),
  ('-infinity', '2025-01-06 10:00', 'INVALID_SLOT', 'para o infinito no passado'),

  ('2025-01-08 14:00', '2025-01-06 10:00', 'SLOT_TAKEN', 'para o de outro'),
  ('2025-01-08 13:30', '2025-01-06 10:00', 'SLOT_TAKEN', 'alcançando o de outro'),
  ('2025-01-08 14:30', '2025-01-06 10:00', 'SLOT_TAKEN', 'para a segunda metade do de outro'),
  ('2025-01-08 16:00', '2025-01-06 10:00', 'SLOT_TAKEN', 'para o de exemplo'),
  ('2025-01-08 15:30', '2025-01-06 10:00', 'SLOT_TAKEN', 'alcançando o de exemplo'),
  ('2025-01-09 11:00', '2025-01-06 10:00', 'SLOT_TAKEN', 'para o outro da mesma pessoa'),
  ('2025-01-09 10:30', '2025-01-06 10:00', 'SLOT_TAKEN', 'alcançando o outro da mesma pessoa')
) as r (quando, agora, esperado, caso);

select is(
  pg_temp.resultado($$ select pg_temp.remarcar('a', 2, '2025-01-10 18:30') $$), 'OK',
  'serviço de 30 minutos vai até o último bloco do dia'
);
select is(
  pg_temp.resultado($$ select pg_temp.remarcar('c', 5, '2025-01-08 14:00') $$), 'OK',
  'o que está ocupado com um barbeiro não atrapalha outro'
);

-- Até o 6º dia depois da criação, contado em São Paulo
create function pg_temp.remarcar_criado(p_criado text, p_agora text, p_quando text) returns jsonb language sql as
$$
  update public.bookings set created_at = pg_temp.sp(p_criado) where id = pg_temp.agendamento(1);
  select pg_temp.remarcar('a', 1, p_quando, p_agora)
$$;

select is(
  pg_temp.resultado(format('select pg_temp.remarcar_criado(%L, %L, %L)', c.criado, c.agora, c.quando)),
  c.esperado, format('criado %s, agora %s, para %s: %s', c.criado, c.agora, c.quando, c.esperado)
)
from (values
  -- Criado na segunda: o 6º dia é domingo
  ('2025-01-06 09:00', '2025-01-07 10:00', '2025-01-11 16:00', 'OK'),
  ('2025-01-06 09:00', '2025-01-07 10:00', '2025-01-13 09:00', 'INVALID_SLOT'),
  -- Criado na terça: o 6º dia é segunda
  ('2025-01-07 09:00', '2025-01-07 10:00', '2025-01-13 18:00', 'OK'),
  ('2025-01-07 09:00', '2025-01-08 07:00', '2025-01-13 18:00', 'OK'),
  ('2025-01-07 09:00', '2025-01-08 07:00', '2025-01-14 09:00', 'INVALID_SLOT'),
  -- 21h30 em São Paulo já é o dia seguinte em UTC
  ('2025-01-06 21:30', '2025-01-07 10:00', '2025-01-13 09:00', 'INVALID_SLOT'),
  ('2025-01-07 00:00', '2025-01-07 10:00', '2025-01-13 18:00', 'OK'),
  -- Criado na sexta anterior: até quinta, com a janela de hoje indo a segunda
  ('2025-01-03 18:00', '2025-01-07 10:00', '2025-01-09 18:00', 'OK'),
  ('2025-01-03 18:00', '2025-01-07 10:00', '2025-01-10 09:00', 'INVALID_SLOT')
) as c (criado, agora, quando, esperado);

-- ---------------------------------------------------------------------------
-- As opções são exatamente o que remarcar aceita
-- ---------------------------------------------------------------------------

select results_eq(
  $$ select pg_temp.hora(o) from pg_temp.opcoes('a', 1) o where private.local_day(o) = '2025-01-08' $$,
  array['09:00', '09:30', '10:00', '10:30', '11:00', '12:30', '13:00', '15:00', '17:00', '17:30', '18:00'],
  'opções de 60 minutos na quarta, com o horário atual e em ordem'
);
select results_eq(
  $$ select pg_temp.hora(o) from pg_temp.opcoes('a', 2) o where private.local_day(o) = '2025-01-08' $$,
  array['09:00', '09:30', '11:00', '11:30', '12:30', '13:00', '13:30', '15:00', '15:30', '17:00', '17:30',
        '18:00', '18:30'],
  'opções de 30 minutos na quarta: o outro horário da mesma pessoa conta como ocupado'
);
select results_eq(
  $$ select distinct private.local_day(o) from pg_temp.opcoes('a', 1, '2025-01-07 10:00') o order by 1 $$,
  array['2025-01-07', '2025-01-08', '2025-01-09', '2025-01-10', '2025-01-11']::date[],
  'as opções param no 6º dia depois da criação, sem ir até +6 de hoje'
);

-- Todos os quartos de hora, das 7:00 às 19:45, de ontem até o 9º dia
create function pg_temp.aceitos(p_visitante text, p_numero integer, p_agora text)
returns setof timestamptz language sql as
$$
  select q from generate_series(
    pg_temp.sp(left(p_agora, 10)) - interval '1 day',
    pg_temp.sp(left(p_agora, 10)) + interval '10 days', interval '15 minutes'
  ) q
  where pg_temp.hora(q) between '07:00' and '19:45' and pg_temp.resultado(format(
    'select private.do_reschedule(%L, %L, %L, %L)',
    pg_temp.visitante(p_visitante), pg_temp.agendamento(p_numero), q, pg_temp.sp(p_agora))) = 'OK'
$$;

select results_eq(
  format('select pg_temp.opcoes(%L, %s, %L)', c.visitante, c.numero, c.agora),
  format('select pg_temp.aceitos(%L, %s, %L)', c.visitante, c.numero, c.agora),
  format('%s, em %s: as opções são os horários que remarcar aceita', c.caso, c.agora)
)
from (values
  ('a', 1, '2025-01-06 10:00', 'Corte + Barba'), ('a', 1, '2025-01-07 21:30', 'Corte + Barba'),
  ('a', 1, '2025-01-08 08:00', 'Corte + Barba'), ('a', 2, '2025-01-06 10:00', 'Corte'),
  ('a', 2, '2025-01-08 14:10', 'Corte'), ('b', 3, '2025-01-06 10:00', 'Corte + Barba de quem bloqueou'),
  ('c', 5, '2025-01-06 10:00', 'Barba com outro barbeiro')
) as c (visitante, numero, agora, caso);

-- ---------------------------------------------------------------------------
-- O que muda e o que fica depois de remarcar
-- ---------------------------------------------------------------------------

insert into public.visitor_marks (visitor_id, booking_id, status)
select pg_temp.visitante(dono), pg_temp.agendamento(numero), 'attended'
from (values ('a', 1), ('a', 2), ('a', 4), ('b', 4), ('b', 3)) as t (dono, numero);

create function pg_temp.marcas() returns setof text language sql as
$$
  select left(visitor_id::text, 1) || right(booking_id::text, 1)
  from public.visitor_marks where booking_id in (select pg_temp.agendamento(n) from generate_series(1, 5) n)
$$;

create temp table antes as select b as linha from public.bookings b where b.id = pg_temp.agendamento(1);

select is(
  pg_temp.remarcar('a', 1, '2025-01-08 10:00'), (select private.booking_json(linha) from antes),
  'para o mesmo horário, devolve o agendamento como está'
);
select set_eq('select pg_temp.marcas()', array['a1', 'a2', 'a4', 'b3', 'b4'], 'e a marca dele continua');

select is(
  pg_temp.remarcar('a', 1, '2025-01-10 15:00'),
  (select private.booking_json(linha) from antes) || jsonb_build_object(
    'starts_at', pg_temp.sp('2025-01-10 15:00'), 'ends_at', pg_temp.sp('2025-01-10 16:00')),
  'remarcar devolve o mesmo agendamento, só com início e fim novos'
);
select results_eq(
  $$ select to_jsonb(b) from public.bookings b where id = pg_temp.agendamento(1) $$,
  $$ select to_jsonb(linha) || jsonb_build_object(
       'starts_at', pg_temp.sp('2025-01-10 15:00'), 'ends_at', pg_temp.sp('2025-01-10 16:00')) from antes $$,
  'gravado: mesmo id, dono, nome, serviço, barbeiro e criação'
);
select set_eq(
  'select pg_temp.marcas()', array['a2', 'a4', 'b3', 'b4'],
  'some só a marca do horário antigo: a do outro horário, a do exemplo e as de B ficam'
);
select results_eq(
  $$ select * from pg_temp.agenda('a', '2025-01-10') $$,
  $$ values ('own', '15:00', '16:00', null) $$,
  'a agenda do dia novo mostra o horário, sem marca'
);
select results_eq(
  $$ select tipo, inicio from pg_temp.agenda('a', '2025-01-08') $$,
  $$ values ('blocked', '12:00'), ('reserved', '14:00'), ('example', '16:00') $$,
  'a do dia antigo não mostra mais'
);
select results_eq(
  $$ select tipo, inicio, fim from pg_temp.agenda('b', '2025-01-10') $$,
  $$ values ('reserved', '15:00', '16:00') $$,
  'para B, o horário novo aparece como reservado'
);
select results_eq(
  $$ select h, pg_temp.livre(h) from unnest(array[
       '2025-01-08 10:00', '2025-01-08 10:30', '2025-01-10 15:00', '2025-01-10 15:30', '2025-01-10 16:00']) h $$,
  $$ values ('2025-01-08 10:00', true), ('2025-01-08 10:30', true), ('2025-01-10 15:00', false),
            ('2025-01-10 15:30', false), ('2025-01-10 16:00', true) $$,
  'o horário antigo fica livre para os outros, e o novo, ocupado'
);

select pg_temp.remarcar('a', 1, '2025-01-10 15:30');
select results_eq(
  $$ select inicio, fim from pg_temp.agenda('a', '2025-01-10') $$, $$ values ('15:30', '16:30') $$,
  'meia hora para a frente: continua um só, de 60 minutos'
);
select pg_temp.remarcar('a', 1, '2025-01-10 15:00');
select results_eq(
  $$ select inicio, fim from pg_temp.agenda('a', '2025-01-10') $$, $$ values ('15:00', '16:00') $$,
  'meia hora para trás: volta ao que era'
);
select is(
  pg_temp.remarcar('b', 3, '2025-01-08 10:00') ->> 'id', pg_temp.agendamento(3)::text,
  'outro visitante pode ir para o horário que ficou livre'
);
select throws_ok(
  $$ select pg_temp.remarcar('a', 1, '2025-01-08 10:00') $$, 'P0001', 'SLOT_TAKEN',
  'e quem saiu não consegue mais voltar'
);

-- ---------------------------------------------------------------------------
-- Limite de 2 horários futuros. A já tem os dois
-- ---------------------------------------------------------------------------

create function pg_temp.agendar(p_visitante text, p_numero integer, p_quando text, p_servico integer default 1)
returns jsonb language sql as
$$
  select private.do_book(pg_temp.visitante(p_visitante), pg_temp.agendamento(p_numero), p_servico, 1,
    pg_temp.sp(p_quando), 'Teste', pg_temp.sp('2025-01-06 10:00'))
$$;

select throws_ok(
  $$ select pg_temp.agendar('a', 6, '2025-01-07 09:00') $$, 'P0001', 'LIMIT_REACHED',
  'depois de remarcar, o limite de 2 continua valendo'
);

-- Daqui a 30 minutos: aceito como em book, e já não dá para mexer de novo
select lives_ok(
  $$ select pg_temp.remarcar('a', 2, '2025-01-06 10:30') $$, 'com os 2 marcados, remarcar para daqui a 30 minutos'
);
select throws_ok(
  format(f.comando, 'a', 2, '2025-01-06 10:00'), 'P0001', 'TOO_LATE', f.nome || ': o que ficou a menos de 2 horas'
)
from funcoes f;
select throws_ok(
  $$ select pg_temp.agendar('a', 6, '2025-01-07 09:00') $$, 'P0001', 'LIMIT_REACHED',
  'e ele ainda conta no limite'
);

-- ---------------------------------------------------------------------------
-- Cancelar
-- ---------------------------------------------------------------------------

insert into public.visitor_marks (visitor_id, booking_id, status) values
  (pg_temp.visitante('a'), pg_temp.agendamento(1), 'no_show');

select lives_ok($$ select pg_temp.cancelar('a', 1) $$, 'cancelar o próprio');
select set_eq(
  $$ select id from public.bookings where id in (select pg_temp.agendamento(n) from generate_series(1, 5) n) $$,
  $$ select pg_temp.agendamento(n) from unnest(array[2, 3, 4, 5]) n $$,
  'cancelar apaga a linha, e só ela'
);
-- As marcas do 2 e do 3 já tinham sumido ao remarcar
select set_eq(
  'select pg_temp.marcas()', array['a4', 'b4'], 'a marca do cancelado some; as do exemplo ficam'
);
select is_empty($$ select * from pg_temp.agenda('a', '2025-01-10') $$, 'some da agenda');
select results_eq(
  $$ select pg_temp.livre('2025-01-10 15:00'), pg_temp.livre('2025-01-10 15:30') $$,
  $$ values (true, true) $$, 'o horário inteiro fica livre para os outros'
);
select throws_ok(
  format(f.comando, 'a', 1, '2025-01-06 10:00'), 'P0001', 'NOT_FOUND', f.nome || ': depois de cancelado, NOT_FOUND'
)
from funcoes f;
select lives_ok(
  $$ select pg_temp.agendar('a', 6, '2025-01-10 15:00', 3) $$, 'cancelar abre lugar no limite, e no mesmo horário'
);
select throws_ok(
  $$ select pg_temp.agendar('a', 7, '2025-01-07 09:00') $$, 'P0001', 'LIMIT_REACHED', 'e só para um'
);

-- ---------------------------------------------------------------------------
-- A limpeza nunca apaga um horário remarcado antes da data
-- ---------------------------------------------------------------------------

-- Criado em cada dia da semana, a cada 3 horas e no último minuto do dia; remarcado
-- em qualquer momento depois
select is_empty(
  $$
    with criados as (
      select b, c.em from public.bookings b
      cross join (
        select h as em from generate_series(
          pg_temp.sp('2025-01-06 00:00'), pg_temp.sp('2025-01-13 00:00'), interval '3 hours') h
        union all
        select h from generate_series(
          pg_temp.sp('2025-01-06 23:59'), pg_temp.sp('2025-01-12 23:59'), interval '1 day') h
      ) c
      where b.id = pg_temp.agendamento(6)
    )
    select c.em, g.ends_at
    from criados c
    cross join generate_series(0, 6) d
    cross join lateral private.reschedule_grid(
      jsonb_populate_record(c.b, jsonb_build_object('created_at', c.em)), c.em + d * interval '1 day') g
    where g.ends_at > c.em + interval '7 days'
  $$,
  'todo destino termina antes de o agendamento completar 7 dias'
);

-- O caso mais apertado: criado no começo do dia e levado para o fim do 6º
update public.bookings set created_at = pg_temp.sp('2025-01-07 00:00') where id = pg_temp.agendamento(6);
select pg_temp.remarcar('a', 6, '2025-01-13 18:00', '2025-01-08 10:00');
select private.cleanup(pg_temp.sp('2025-01-13 19:00'));
select isnt_empty(
  $$ select 1 from public.bookings where id = pg_temp.agendamento(6) $$,
  'criado à 0h de terça e remarcado para segunda às 18:00: no fim do atendimento ainda existe'
);
select private.cleanup(pg_temp.sp('2025-01-14 00:01'));
select is_empty(
  $$ select 1 from public.bookings where id = pg_temp.agendamento(6) $$,
  'remarcar não adia a limpeza: some 7 dias depois da criação'
);

-- ---------------------------------------------------------------------------
-- As funções do site usam o visitante da sessão e a hora de verdade. now() não
-- anda dentro da transação, então o limite de 2 horas também é exato aqui. Os
-- barbeiros são só deste teste, para não esbarrar em agendamento de verdade.
-- ---------------------------------------------------------------------------

insert into auth.users (id, is_anonymous) values (pg_temp.visitante('e'), true);
insert into public.professionals (id, name) values (91, 'Teste'), (92, 'Teste');
insert into public.professional_services (professional_id, service_id) values (91, 1), (92, 1);
insert into public.bookings (id, visitor_id, customer_name, service_id, professional_id, starts_at, ends_at)
select pg_temp.agendamento(numero), pg_temp.visitante('e'), 'Edu', 1, barbeiro, inicio, inicio + interval '30 minutes'
from (values
  (7, 91, now() + interval '2 hours'), (8, 92, now() + interval '1 hour 59 minutes 59 seconds')
) as t (numero, barbeiro, inicio);

create temp table chamadas (nome text, comando text);
insert into chamadas values
  ('get_reschedule_slots', 'select public.get_reschedule_slots(%L)'),
  ('reschedule', 'select public.reschedule(%L, now())'),
  ('cancel_booking', 'select public.cancel_booking(%L)');
grant select on chamadas to authenticated;

create function pg_temp.entrar(p_letra text) returns void language sql as
$$
  select set_config('role', 'authenticated', true), set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.visitante(p_letra), 'role', 'authenticated')::text, true);
$$;

select pg_temp.entrar('a');
select throws_ok(
  format(comando, 'd0000000-0000-4000-8000-000000000007'), 'P0001', 'NOT_FOUND', nome || ' com o de outra sessão'
)
from chamadas;
reset role;

select pg_temp.entrar('e');
select throws_ok(
  format(comando, 'd0000000-0000-4000-8000-000000000008'), 'P0001', 'TOO_LATE', nome || ' com 1h59min59s de verdade'
)
from chamadas;
select throws_ok(
  $$ select public.reschedule('d0000000-0000-4000-8000-000000000007', 'infinity') $$,
  'P0001', 'INVALID_SLOT', 'reschedule também recusa o que está fora da grade'
);
create temp table destino as
  select max(o) as em from public.get_reschedule_slots('d0000000-0000-4000-8000-000000000007') o;
select is(
  (public.reschedule('d0000000-0000-4000-8000-000000000007', em) ->> 'starts_at')::timestamptz, em,
  'com 2h00 exatas, reschedule leva para a última das opções'
)
from destino;
select lives_ok(
  $$ select public.cancel_booking('d0000000-0000-4000-8000-000000000007') $$, 'e cancel_booking apaga'
);
select results_eq(
  'select id from public.bookings', array['d0000000-0000-4000-8000-000000000008'::uuid],
  'sobra só o que não dava mais para mudar'
);
reset role;

select * from finish();
rollback;
