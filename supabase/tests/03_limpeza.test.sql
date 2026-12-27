-- Limpeza de 7 dias, com hora fixa em 2025: não alcança dados de verdade.
begin;
select no_plan();

create temp table usuarios (id uuid default gen_random_uuid(), caso text, anonimo boolean, idade interval);
insert into usuarios (caso, anonimo, idade) values
  ('antigo sem agendamento', true, '7 days 1 minute'),
  ('recente sem agendamento', true, '6 days 23 hours'),
  ('antigo com agendamento vencido', true, '7 days 1 minute'),
  ('antigo com agendamento recente', true, '30 days'),
  ('antigo que pôs e-mail na própria sessão', false, '30 days'),
  ('antigo com marca vencida', true, '30 days'),
  ('antigo com marca recente', true, '30 days'),
  ('antigo com bloqueio vencido', true, '30 days'),
  ('antigo com bloqueio recente', true, '30 days');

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

-- As marcas são todas no exemplo, que a limpeza não apaga: se uma some, foi pela
-- idade dela. O último caso de cada tabela é de quem fica por outro motivo.
create temp table marcas (caso text, dono text, idade interval);
insert into marcas values
  ('7 dias e 1 minuto', 'antigo com marca vencida', '7 days 1 minute'),
  ('6 dias e 23 horas', 'antigo com marca recente', '6 days 23 hours'),
  ('7 dias e 1 minuto, de quem fica', 'antigo com agendamento recente', '7 days 1 minute');

insert into public.visitor_marks (visitor_id, booking_id, status, created_at)
select u.id, a.id, 'attended', timestamptz '2025-06-02 15:00Z' - m.idade
from marcas m join usuarios u on u.caso = m.dono join agendamentos a on a.caso = 'exemplo antigo';

create temp table bloqueios (id uuid default gen_random_uuid(), caso text, dono text, idade interval);
insert into bloqueios (caso, dono, idade) values
  ('7 dias e 1 minuto', 'antigo com bloqueio vencido', '7 days 1 minute'),
  ('6 dias e 23 horas', 'antigo com bloqueio recente', '6 days 23 hours'),
  ('7 dias e 1 minuto, de quem fica', 'antigo com agendamento recente', '7 days 1 minute');

insert into public.visitor_blocks (id, visitor_id, professional_id, starts_at, ends_at, created_at)
select b.id, u.id, 2, '2025-06-02 12:00Z', '2025-06-02 12:30Z', timestamptz '2025-06-02 15:00Z' - b.idade
from bloqueios b join usuarios u on u.caso = b.dono;

select lives_ok($$ select private.cleanup('2025-06-02 15:00Z') $$, 'a limpeza roda');

select set_eq(
  $$ select a.caso from agendamentos a join public.bookings b using (id) $$,
  array['6 dias e 23 horas', 'exemplo antigo'],
  'agendamentos: 7 dias e 1 minuto some; 6 dias e 23 horas e o exemplo ficam'
);
select set_eq(
  $$ select u.caso from usuarios u join auth.users a using (id) $$,
  array['recente sem agendamento', 'antigo com agendamento recente',
        'antigo com marca recente', 'antigo com bloqueio recente'],
  'usuários: basta um dos três para o antigo ficar; sem nenhum, some, mesmo o que deixou de ser anônimo'
);
select set_eq(
  $$ select m.caso from marcas m join usuarios u on u.caso = m.dono
     join public.visitor_marks v on v.visitor_id = u.id $$,
  array['6 dias e 23 horas'],
  'marcas: 7 dias e 1 minuto some, 6 dias e 23 horas fica'
);
select set_eq(
  $$ select b.caso from bloqueios b join public.visitor_blocks v using (id) $$,
  array['6 dias e 23 horas'],
  'bloqueios: 7 dias e 1 minuto some, 6 dias e 23 horas fica'
);

select lives_ok($$ select private.cleanup('2025-06-02 17:00Z') $$, 'a limpeza roda de novo');
select is_empty(
  $$ select u.caso from usuarios u join auth.users a using (id) $$,
  '2 horas depois, todos venceram: some também quem só esperava o último dos três'
);

select results_eq(
  $$ select command, active from cron.job
     where jobname = 'limpeza' and schedule ~ '^[0-5]?[0-9] \* \* \* \*$' $$,
  $$ values ('select private.cleanup()', true) $$,
  'a tarefa limpeza está ativa, de hora em hora'
);

select * from finish();
rollback;
