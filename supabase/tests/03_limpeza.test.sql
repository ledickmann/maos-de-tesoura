-- Limpeza de 7 dias, com hora fixa em 2025: não alcança dados de verdade.
begin;
select no_plan();

create temp table usuarios (id uuid default gen_random_uuid(), caso text, anonimo boolean, idade interval);
insert into usuarios (caso, anonimo, idade) values
  ('antigo sem agendamento', true, '7 days 1 minute'),
  ('recente sem agendamento', true, '6 days 23 hours'),
  ('antigo com agendamento vencido', true, '7 days 1 minute'),
  ('antigo com agendamento recente', true, '30 days'),
  ('não anônimo antigo', false, '30 days');

insert into auth.users (id, is_anonymous, created_at)
select id, anonimo, timestamptz '2025-06-02 15:00Z' - idade from usuarios;

create temp table agendamentos (id uuid default gen_random_uuid(), caso text, dono text, idade interval, ordem integer);
insert into agendamentos (caso, dono, idade, ordem) values
  ('7 dias e 1 minuto', 'antigo com agendamento vencido', '7 days 1 minute', 1),
  ('7 dias e 1 minuto, de quem tem outro recente', 'antigo com agendamento recente', '7 days 1 minute', 2),
  ('6 dias e 23 horas', 'antigo com agendamento recente', '6 days 23 hours', 3),
  ('exemplo antigo', null, '30 days', 4);

insert into public.bookings
  (id, visitor_id, is_example, customer_name, service_id, professional_id, starts_at, ends_at, created_at)
select a.id, u.id, a.dono is null, 'Teste', 1, 1,
  timestamptz '2025-06-02 12:00Z' + a.ordem * interval '30 minutes',
  timestamptz '2025-06-02 12:30Z' + a.ordem * interval '30 minutes',
  timestamptz '2025-06-02 15:00Z' - a.idade
from agendamentos a left join usuarios u on u.caso = a.dono;

select lives_ok($$ select private.cleanup('2025-06-02 15:00Z') $$, 'a limpeza roda');

select set_eq(
  $$ select a.caso from agendamentos a join public.bookings b using (id) $$,
  array['6 dias e 23 horas', 'exemplo antigo'],
  'agendamentos: 7 dias e 1 minuto some; 6 dias e 23 horas e o exemplo ficam'
);
select set_eq(
  $$ select u.caso from usuarios u join auth.users a using (id) $$,
  array['recente sem agendamento', 'antigo com agendamento recente', 'não anônimo antigo'],
  'usuários: some só o anônimo antigo sem agendamento'
);

select lives_ok($$ select private.cleanup('2025-06-02 17:00Z') $$, 'a limpeza roda de novo');
select set_eq(
  $$ select u.caso from usuarios u join auth.users a using (id) $$,
  array['não anônimo antigo'],
  '2 horas depois, todos os anônimos venceram: some também quem só esperava o último agendamento'
);

select results_eq(
  $$ select command, active from cron.job
     where jobname = 'limpeza' and schedule ~ '^[0-5]?[0-9] \* \* \* \*$' $$,
  $$ values ('select private.cleanup()', true) $$,
  'a tarefa limpeza está ativa, de hora em hora'
);

select * from finish();
rollback;
