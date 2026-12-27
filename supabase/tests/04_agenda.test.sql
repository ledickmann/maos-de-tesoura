-- Horários de exemplo e agenda do dia. A hora vai sempre por parâmetro e tudo
-- acontece entre 2024 e 2025. Os exemplos de verdade, de hoje em diante, ficam
-- fora: a geração com hora de 2025 não os apaga, e as consultas só olham até lá.
begin;
select no_plan();

-- Data e hora de São Paulo
create function pg_temp.sp(p_local text) returns timestamptz language sql as
$$ select p_local::timestamp at time zone 'America/Sao_Paulo' $$;

create function pg_temp.hora(p_quando timestamptz) returns text language sql as
$$ select to_char(p_quando at time zone 'America/Sao_Paulo', 'HH24:MI') $$;

create function pg_temp.dia(p_quando timestamptz) returns text language sql as
$$ select to_char(p_quando at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') $$;

create view pg_temp.exemplos as
select b.id, pg_temp.dia(b.starts_at) as dia, split_part(p.name, ' ', 1) as barbeiro,
  pg_temp.hora(b.starts_at) as inicio, pg_temp.hora(b.ends_at) as fim, s.name as servico,
  b.customer_name as nome, b.customer_phone as telefone
from public.bookings b
join public.professionals p on p.id = b.professional_id
join public.services s on s.id = b.service_id
where b.is_example and b.starts_at < '2026-01-01';

-- ---------------------------------------------------------------------------
-- A tabela da fase 3 do plano, copiada de lá e não da migração
-- ---------------------------------------------------------------------------

create temp table plano as
select t.barbeiro, t.modelo, lpad(split_part(item, ' ', 1), 5, '0') as inicio,
  substr(item, strpos(item, ' ') + 1) as servico
from (values
  ('João', 'A', '9:00 corte, 10:30 corte + barba, 14:00 barba, 16:30 corte, 18:00 sobrancelha'),
  ('João', 'B', '9:30 barba, 11:00 corte, 13:30 corte + barba, 15:30 corte, 17:30 barba'),
  ('João', 'sábado', '8:30 corte, 10:00 corte + barba, 13:00 barba, 15:00 corte'),
  ('Pedro', 'A', '9:30 corte, 11:00 corte + barba, 14:30 corte, 17:00 corte + barba'),
  ('Pedro', 'B', '10:00 corte + barba, 13:00 corte, 15:00 corte, 18:00 corte'),
  ('Pedro', 'sábado', '9:00 corte + barba, 11:00 corte, 14:00 corte'),
  ('Carlos', 'A', '10:00 barba, 11:30 corte, 13:00 sobrancelha, 15:00 corte + barba, 17:30 corte'),
  ('Carlos', 'B', '9:00 corte + barba, 11:30 sobrancelha, 14:00 corte, 16:00 barba, 18:00 corte'),
  ('Carlos', 'sábado', '8:00 barba, 10:30 corte, 12:00 corte + barba, 15:30 corte')
) as t (barbeiro, modelo, lista)
cross join lateral regexp_split_to_table(t.lista, ', ') as item;

-- Nome no catálogo e tempo ocupado, em blocos inteiros de 30 minutos
create temp table servico_do_plano (servico text, nome text, ocupa interval);
insert into servico_do_plano values
  ('corte', 'Corte Masculino', '30 minutes'), ('barba', 'Barba', '30 minutes'),
  ('corte + barba', 'Corte + Barba', '1 hour'), ('sobrancelha', 'Sobrancelha', '30 minutes');

create function pg_temp.do_plano(p_modelo text)
returns table (barbeiro text, inicio text, fim text, servico text) language sql as
$$
  select barbeiro, inicio, to_char(inicio::time + ocupa, 'HH24:MI'), nome
  from plano join servico_do_plano using (servico) where modelo = p_modelo
$$;

create function pg_temp.no_banco(p_dia text)
returns table (barbeiro text, inicio text, fim text, servico text) language sql as
$$ select barbeiro, inicio, fim, servico from pg_temp.exemplos where dia = p_dia $$;

-- ---------------------------------------------------------------------------
-- Geração: de hoje até +7. 06/01/2025 é segunda e o 6º dia do ano
-- ---------------------------------------------------------------------------

select lives_ok($$ select private.seed_examples(pg_temp.sp('2025-01-06 10:00')) $$, 'a geração roda');

select bag_eq(
  $$ select * from pg_temp.no_banco('2025-01-06') $$, $$ select * from pg_temp.do_plano('A') $$,
  'dia par do ano: exatamente o modelo A do plano'
);
select bag_eq(
  $$ select * from pg_temp.no_banco('2025-01-07') $$, $$ select * from pg_temp.do_plano('B') $$,
  'dia ímpar do ano: exatamente o modelo B do plano'
);
select bag_eq(
  $$ select * from pg_temp.no_banco('2025-01-11') $$, $$ select * from pg_temp.do_plano('sábado') $$,
  'sábado: exatamente o modelo de sábado do plano'
);
select set_eq(
  'select dia from pg_temp.exemplos',
  array['2025-01-06', '2025-01-07', '2025-01-08', '2025-01-09', '2025-01-10', '2025-01-11', '2025-01-13'],
  'gera de hoje até +7, inclusive as horas de hoje que já passaram, e nada no domingo'
);

select is_empty(
  $$ select nome, telefone from pg_temp.exemplos
     where nome !~ '^[[:alpha:]]+$' or telefone is null or telefone !~ '^\(00\) 90000-00[0-9]{2}$' $$,
  'nome de uma palavra só e telefone (00) 90000-00NN'
);
select is_empty(
  $$ select telefone from pg_temp.exemplos group by telefone having count(distinct nome) > 1 $$,
  'cada telefone é de um nome só'
);
select is_empty(
  $$ select dia from pg_temp.exemplos group by dia
     having count(distinct telefone) <> count(*) or count(distinct nome) <> count(*) $$,
  'no mesmo dia, nenhum telefone nem nome se repete'
);

create temp table antes as select * from pg_temp.exemplos;

select lives_ok($$ select private.seed_examples(pg_temp.sp('2025-01-06 10:00')) $$, 'a geração roda de novo');
select bag_eq(
  'select * from pg_temp.exemplos', 'select * from antes', 'rodar duas vezes não duplica nem troca nada'
);

-- 23:30 de segunda em São Paulo já é terça em UTC
select private.seed_examples(pg_temp.sp('2025-01-06 23:30'));
select bag_eq(
  'select * from pg_temp.exemplos', 'select * from antes', '23:30: os exemplos de hoje ficam e +7 não avança'
);

select private.seed_examples(pg_temp.sp('2025-01-07 00:30'));
select bag_eq(
  $$ select * from pg_temp.exemplos where dia <= '2025-01-13' $$,
  $$ select * from antes where dia > '2025-01-06' $$,
  'na virada do dia, somem só os de ontem, e os outros continuam os mesmos'
);
select bag_eq(
  $$ select * from pg_temp.no_banco('2025-01-14') $$, $$ select * from pg_temp.do_plano('A') $$,
  'na virada do dia, entra o novo +7'
);

-- Par ou ímpar é o dia do ano, não o do mês: 03/02 é o 34º
select private.seed_examples(pg_temp.sp('2025-02-03 10:00'));
select bag_eq(
  $$ select * from pg_temp.no_banco('2025-02-03') $$, $$ select * from pg_temp.do_plano('A') $$,
  'dia ímpar do mês e par do ano: modelo A'
);

-- Virada de ano. 31/12/2024 é o 366º dia; 01/01/2025, o 1º
delete from public.bookings where is_example and starts_at < '2026-01-01';
select private.seed_examples(pg_temp.sp('2024-12-31 10:00'));
select bag_eq(
  $$ select * from pg_temp.no_banco('2024-12-31') $$, $$ select * from pg_temp.do_plano('A') $$,
  'último dia do ano, par: modelo A'
);
select bag_eq(
  $$ select * from pg_temp.no_banco('2025-01-01') $$, $$ select * from pg_temp.do_plano('B') $$,
  'primeiro dia do ano, ímpar: modelo B'
);
select is((select max(dia) from pg_temp.exemplos), '2025-01-07', 'a geração atravessa a virada de ano');

-- ---------------------------------------------------------------------------
-- Horário de visitante no lugar de um exemplo. 03/03/2025 é segunda, dia par
-- ---------------------------------------------------------------------------

insert into auth.users (id, is_anonymous) values
  ('a0000000-0000-4000-8000-000000000001', true),
  ('b0000000-0000-4000-8000-000000000001', true),
  ('c0000000-0000-4000-8000-000000000001', true);

create function pg_temp.agendar(
  p_visitante text, p_id text, p_servico integer, p_quando text, p_nome text, p_agora text default '2025-03-03 08:00'
) returns jsonb language sql as
$$
  select private.do_book((p_visitante || '0000000-0000-4000-8000-000000000001')::uuid,
    ('d0000000-0000-4000-8000-00000000000' || p_id)::uuid,
    p_servico, 1, pg_temp.sp(p_quando), p_nome, pg_temp.sp(p_agora))
$$;

-- O primeiro toma o exemplo das 9:00; o segundo cruza metade do das 10:30
select pg_temp.agendar('a', '1', 1, '2025-03-03 09:00', 'Ana');
select pg_temp.agendar('b', '2', 3, '2025-03-03 11:00', 'Beatriz Alves');

select lives_ok(
  $$ select private.seed_examples(pg_temp.sp('2025-03-03 08:00')) $$, 'horário já tomado não dá erro na geração'
);
select bag_eq(
  $$ select * from pg_temp.no_banco('2025-03-03') $$,
  $$ select * from pg_temp.do_plano('A') where (barbeiro, inicio) not in (('João', '09:00'), ('João', '10:30')) $$,
  'só os exemplos que cruzam com visitante são pulados; o resto do dia entra'
);
select bag_eq(
  $$ select * from pg_temp.no_banco('2025-03-04') $$, $$ select * from pg_temp.do_plano('B') $$,
  'os outros dias entram inteiros'
);
select is(
  (select count(*) from public.bookings where visitor_id::text ~ '^[ab]0000000-0000-4000-8000-000000000001$'),
  2::bigint, 'a geração não mexe nos horários dos visitantes'
);
select throws_ok(
  $$ select pg_temp.agendar('c', '3', 1, '2025-03-03 14:00', 'Caio') $$, 'P0001', 'SLOT_TAKEN',
  'exemplo ocupa o horário de verdade'
);

-- ---------------------------------------------------------------------------
-- Agenda do dia
-- ---------------------------------------------------------------------------

create function pg_temp.agenda(
  p_visitante text, p_dia text, p_agora text default '2025-03-03 08:00', p_barbeiro integer default 1
) returns jsonb language sql as
$$
  select private.day_agenda(
    (p_visitante || '0000000-0000-4000-8000-000000000001')::uuid, p_barbeiro, p_dia::date, pg_temp.sp(p_agora))
$$;

create function pg_temp.linhas(p_agenda jsonb)
returns table (tipo text, inicio text, fim text, nome text, servico integer, telefone text) language sql as
$$
  select l.kind, pg_temp.hora(l.starts_at), pg_temp.hora(l.ends_at), l.customer_name, l.service_id, l.customer_phone
  from rows from (jsonb_to_recordset(p_agenda -> 'rows') as (
    kind text, starts_at timestamptz, ends_at timestamptz, customer_name text, service_id integer, customer_phone text
  )) with ordinality as l
  order by l.ordinality
$$;

select results_eq(
  $$ select * from pg_temp.linhas(pg_temp.agenda('a', '2025-03-03')) $$,
  $$ values
    ('own', '09:00', '09:30', 'Ana', 1, null),
    ('reserved', '11:00', '12:00', null, null, null),
    ('example', '14:00', '14:30', 'Marcelo', 2, '(00) 90000-0003'),
    ('example', '16:30', '17:00', 'Tiago', 1, '(00) 90000-0004'),
    ('example', '18:00', '18:30', 'Diego', 4, '(00) 90000-0005') $$,
  'visitante A: o próprio, o de B como reservado e os exemplos, em ordem de horário'
);
select results_eq(
  $$ select tipo, inicio, nome, servico from pg_temp.linhas(pg_temp.agenda('b', '2025-03-03')) limit 2 $$,
  $$ values ('reserved', '09:00', null, null), ('own', '11:00', 'Beatriz Alves', 3) $$,
  'visitante B: vê o contrário'
);
select results_eq(
  $$ select tipo from pg_temp.linhas(pg_temp.agenda('c', '2025-03-03')) $$,
  array['reserved', 'reserved', 'example', 'example', 'example'],
  'quem não agendou nada: os dois visitantes aparecem só como reservado'
);

select set_eq(
  $$
    select l ->> 'kind', array(select jsonb_object_keys(l) order by 1)
    from jsonb_array_elements(pg_temp.agenda('a', '2025-03-03') -> 'rows') l
  $$,
  $$ values
    ('own', array['customer_name', 'ends_at', 'id', 'kind', 'mark', 'service_id', 'starts_at']),
    ('example', array['customer_name', 'customer_phone', 'ends_at', 'id', 'kind', 'mark', 'service_id', 'starts_at']),
    ('reserved', array['ends_at', 'kind', 'starts_at']) $$,
  'cada tipo de linha tem só as chaves previstas; reservado, só tipo, início e fim'
);
select set_eq(
  $$ select jsonb_object_keys(pg_temp.agenda('a', '2025-03-03')) $$, array['opens_at', 'closes_at', 'rows'],
  'a resposta tem só abertura, fechamento e linhas'
);
select is(
  pg_temp.agenda('a', '2025-03-03') -> 'rows' -> 0 ->> 'id', 'd0000000-0000-4000-8000-000000000001',
  'a linha própria traz o id do agendamento'
);
select doesnt_match(
  pg_temp.agenda('a', '2025-03-03')::text, 'Beatriz|d0000000-0000-4000-8000-000000000002|b0000000',
  'o texto inteiro da resposta não traz nome nem ids do outro visitante'
);

-- Barbeiro sem nenhum visitante: nada do João vaza para a agenda dele
select results_eq(
  $$ select inicio, tipo from pg_temp.linhas(pg_temp.agenda('a', '2025-03-03', p_barbeiro => 2)) $$,
  $$ values ('09:30', 'example'), ('11:00', 'example'), ('14:30', 'example'), ('17:00', 'example') $$,
  'cada barbeiro tem só as próprias linhas'
);

select is(
  pg_temp.agenda('a', d.dia) - 'rows',
  jsonb_build_object('opens_at', pg_temp.sp(d.dia || d.abre), 'closes_at', pg_temp.sp(d.dia || d.fecha)),
  d.caso
)
from (values
  ('2025-03-03', ' 09:00', ' 19:00', 'dia útil: abre 9h e fecha 19h'),
  ('2025-03-08', ' 08:00', ' 17:00', 'sábado: abre 8h e fecha 17h')
) as d (dia, abre, fecha, caso);
select is(
  pg_temp.agenda('a', '2025-03-09'), '{"opens_at": null, "closes_at": null, "rows": []}'::jsonb,
  'domingo: sem abertura, sem fechamento e sem linhas'
);

-- Janela de hoje até +6
select throws_ok(
  format('select pg_temp.agenda(%L, %L)', 'a', d.dia), 'P0001', 'INVALID_SLOT', d.caso
)
from (values
  ('2025-03-02', 'ontem é recusado'), ('2025-03-10', '7 dias à frente é recusado'),
  ('infinity', 'dia infinito é recusado'), (null, 'sem dia é recusado')
) as d (dia, caso);
select throws_ok(
  $$ select private.day_agenda(null, 1, '2025-03-03', pg_temp.sp('2025-03-03 08:00')) $$,
  'P0001', 'NO_SESSION', 'sem visitante'
);

-- 21h de segunda em São Paulo já é terça em UTC
select is(
  (select count(*) from pg_temp.linhas(pg_temp.agenda('a', '2025-03-03', '2025-03-03 21:00'))), 5::bigint,
  '21h de segunda: a agenda de hoje continua com conteúdo'
);
select is(
  (select count(*) from pg_temp.linhas(pg_temp.agenda('a', '2025-03-04', '2025-03-03 21:00'))), 5::bigint,
  '21h de segunda: a de amanhã também'
);
select throws_ok(
  $$ select pg_temp.agenda('a', '2025-03-10', '2025-03-03 21:00') $$, 'P0001', 'INVALID_SLOT',
  '21h de segunda: +7 em São Paulo é recusado, mesmo sendo +6 em UTC'
);

-- Domingo, 09/03: hoje está fechado, e segunda já tem movimento
select private.seed_examples(pg_temp.sp('2025-03-09 15:00'));
select is(
  pg_temp.agenda('a', '2025-03-09', '2025-03-09 15:00') -> 'rows', '[]'::jsonb, 'no domingo, hoje abre vazio'
);
select results_eq(
  $$ select inicio, tipo from pg_temp.linhas(pg_temp.agenda('a', '2025-03-10', '2025-03-09 15:00')) $$,
  $$ values ('09:30', 'example'), ('11:00', 'example'), ('13:30', 'example'),
            ('15:30', 'example'), ('17:30', 'example') $$,
  'no domingo, a agenda de segunda abre com conteúdo'
);

-- Quem saiu devolve o lugar ao exemplo na geração seguinte
select pg_temp.agendar('c', '4', 1, '2025-03-17 09:00', 'Caio', '2025-03-11 08:00');
select private.seed_examples(pg_temp.sp('2025-03-11 08:00'));
select is_empty(
  $$ select 1 from pg_temp.no_banco('2025-03-17') where barbeiro = 'João' and inicio = '09:00' $$,
  'enquanto o visitante está lá, o exemplo não entra'
);
delete from public.bookings where id = 'd0000000-0000-4000-8000-000000000004';
select private.seed_examples(pg_temp.sp('2025-03-11 09:00'));
select bag_eq(
  $$ select * from pg_temp.no_banco('2025-03-17') $$, $$ select * from pg_temp.do_plano('A') $$,
  'horário liberado: a agenda se recompõe sozinha'
);

-- ---------------------------------------------------------------------------
-- ping() e a tarefa
-- ---------------------------------------------------------------------------

-- Só a segunda, 02/06/2025, com exemplo; na terça, só um visitante
delete from public.bookings where is_example and starts_at < '2026-01-01';
insert into public.bookings
  (id, visitor_id, is_example, customer_name, service_id, professional_id, starts_at, ends_at)
values
  (gen_random_uuid(), null, true, 'Rafael', 1, 1, pg_temp.sp('2025-06-02 09:00'), pg_temp.sp('2025-06-02 09:30')),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', false, 'Caio', 1, 1,
   pg_temp.sp('2025-06-03 09:00'), pg_temp.sp('2025-06-03 09:30'));

select is(private.has_examples_ahead(pg_temp.sp(c.agora)), c.esperado, c.caso)
from (values
  ('2025-06-02 18:59', true, 'aberto hoje, com exemplo hoje'),
  ('2025-06-02 19:00', false, 'hoje já fechou e amanhã só tem visitante'),
  ('2025-06-01 15:00', true, 'domingo: vale a segunda'),
  ('2025-05-31 16:59', false, 'sábado ainda aberto e sem exemplo'),
  ('2025-05-31 17:00', true, 'sábado já fechado: vale a segunda')
) as c (agora, esperado, caso);

select set_eq(
  $$ select jsonb_object_keys(public.ping()) $$,
  array['free_slots', 'total_slots', 'has_examples', 'last_cleanup'],
  'ping ganhou has_examples e manteve o resto'
);
select is(
  public.ping() -> 'has_examples', to_jsonb(private.has_examples_ahead(now())), 'ping responde pela hora de agora'
);

select results_eq(
  $$ select jobname::text, command, active from cron.job
     where jobname in ('exemplos', 'limpeza') and schedule ~ '^[0-5]?[0-9] \* \* \* \*$' order by 1 $$,
  $$ values ('exemplos', 'select private.seed_examples()', true), ('limpeza', 'select private.cleanup()', true) $$,
  'exemplos e limpeza são duas tarefas separadas e ativas, de hora em hora'
);

select * from finish();
rollback;
