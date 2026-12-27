-- Fase 3: agenda do dia para o lado do barbeiro e horários de exemplo.

-- ---------------------------------------------------------------------------
-- Exemplos
-- ---------------------------------------------------------------------------

-- O que cada barbeiro tem de exemplo num dia. De segunda a sexta, os dias pares
-- do ano usam o modelo A e os ímpares, o B; sábado tem o seu; domingo, nada.
create function private.example_plan(p_day date)
returns table (
  professional_id smallint,
  starts time,
  service_id smallint,
  customer_name text,
  customer_phone text
)
language sql immutable
set search_path = ''
as $$
  select e.professional_id::smallint, e.starts, e.service_id::smallint, e.customer_name,
         '(00) 90000-00' || lpad(e.number::text, 2, '0')
  from (values
    -- João
    ( 1, 1, 'A', time '09:00', 1, 'Rafael'),
    ( 2, 1, 'A', time '10:30', 3, 'Bruno'),
    ( 3, 1, 'A', time '14:00', 2, 'Marcelo'),
    ( 4, 1, 'A', time '16:30', 1, 'Tiago'),
    ( 5, 1, 'A', time '18:00', 4, 'Diego'),
    ( 6, 1, 'B', time '09:30', 2, 'Gustavo'),
    ( 7, 1, 'B', time '11:00', 1, 'Felipe'),
    ( 8, 1, 'B', time '13:30', 3, 'Leandro'),
    ( 9, 1, 'B', time '15:30', 1, 'Mateus'),
    (10, 1, 'B', time '17:30', 2, 'Vinícius'),
    (11, 1, 'S', time '08:30', 1, 'Eduardo'),
    (12, 1, 'S', time '10:00', 3, 'Renato'),
    (13, 1, 'S', time '13:00', 2, 'Fábio'),
    (14, 1, 'S', time '15:00', 1, 'Igor'),
    -- Pedro
    (15, 2, 'A', time '09:30', 1, 'Henrique'),
    (16, 2, 'A', time '11:00', 3, 'Otávio'),
    (17, 2, 'A', time '14:30', 1, 'Samuel'),
    (18, 2, 'A', time '17:00', 3, 'Caio'),
    (19, 2, 'B', time '10:00', 3, 'Murilo'),
    (20, 2, 'B', time '13:00', 1, 'Daniel'),
    (21, 2, 'B', time '15:00', 1, 'Alex'),
    (22, 2, 'B', time '18:00', 1, 'Vítor'),
    (23, 2, 'S', time '09:00', 3, 'Rodrigo'),
    (24, 2, 'S', time '11:00', 1, 'Breno'),
    (25, 2, 'S', time '14:00', 1, 'Luan'),
    -- Carlos
    (26, 3, 'A', time '10:00', 2, 'Sérgio'),
    (27, 3, 'A', time '11:30', 1, 'Paulo'),
    (28, 3, 'A', time '13:00', 4, 'Nicolas'),
    (29, 3, 'A', time '15:00', 3, 'César'),
    (30, 3, 'A', time '17:30', 1, 'Hugo'),
    (31, 3, 'B', time '09:00', 3, 'Márcio'),
    (32, 3, 'B', time '11:30', 4, 'Yuri'),
    (33, 3, 'B', time '14:00', 1, 'Ruan'),
    (34, 3, 'B', time '16:00', 2, 'Jorge'),
    (35, 3, 'B', time '18:00', 1, 'Everton'),
    (36, 3, 'S', time '08:00', 2, 'Adriano'),
    (37, 3, 'S', time '10:30', 1, 'Kauê'),
    (38, 3, 'S', time '12:00', 3, 'Wagner'),
    (39, 3, 'S', time '15:30', 1, 'Douglas')
  ) as e (number, professional_id, model, starts, service_id, customer_name)
  where e.model = case
    when extract(isodow from p_day) = 7 then null
    when extract(isodow from p_day) = 6 then 'S'
    when extract(doy from p_day)::integer % 2 = 0 then 'A'
    else 'B'
  end;
$$;

-- Apaga os exemplos de dias passados e completa de hoje até +7. O site agenda só
-- até +6: quando um dia abre para os visitantes, os exemplos dele já existem.
-- Rodar de novo não muda nada, porque horário ocupado é pulado.
create function private.seed_examples(p_now timestamptz default now())
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_today date := private.local_day(p_now);
  v_turn record;
begin
  delete from public.bookings
  where is_example and starts_at < (v_today::timestamp at time zone 'America/Sao_Paulo');

  for v_turn in
    select p.id as professional_id, v_today + d.days_ahead as day
    from generate_series(0, 7) as d (days_ahead)
    cross join public.professionals p
    order by day, professional_id
  loop
    perform private.lock_professional_day(v_turn.professional_id, v_turn.day);

    insert into public.bookings
      (id, is_example, customer_name, customer_phone, service_id, professional_id, starts_at, ends_at, created_at)
    select gen_random_uuid(), true, e.customer_name, e.customer_phone, e.service_id, e.professional_id,
           t.starts_at, t.starts_at + private.occupied(s.duration_min), p_now
    from private.example_plan(v_turn.day) e
    join public.services s on s.id = e.service_id
    cross join lateral (
      select (v_turn.day + e.starts) at time zone 'America/Sao_Paulo' as starts_at
    ) t
    where e.professional_id = v_turn.professional_id
    on conflict do nothing;
  end loop;
end;
$$;

-- Separada da limpeza, para um erro aqui nunca parar a outra
select cron.schedule('exemplos', '7 * * * *', 'select private.seed_examples()');

-- ---------------------------------------------------------------------------
-- Agenda do dia
-- ---------------------------------------------------------------------------

-- Linhas `own` (do próprio visitante), `example` e `reserved`. De outro visitante
-- saem só o início e o fim: nem nome, nem serviço, nem id.
create function private.day_agenda(
  p_visitor uuid,
  p_professional integer,
  p_day date,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  v_today date := private.local_day(p_now);
begin
  if p_visitor is null then
    raise exception 'NO_SESSION';
  end if;
  if p_day is null or p_day not between v_today and v_today + 6 then
    raise exception 'INVALID_SLOT';
  end if;

  return jsonb_build_object(
    'opens_at', (select o.opens_at from private.opening(p_day) o),
    'closes_at', (select o.closes_at from private.opening(p_day) o),
    'rows', (
      select coalesce(jsonb_agg(r.line order by r.starts_at), '[]'::jsonb)
      from (
        select b.starts_at,
          case
            when b.visitor_id = p_visitor then jsonb_build_object(
              'kind', 'own', 'id', b.id, 'starts_at', b.starts_at, 'ends_at', b.ends_at,
              'service_id', b.service_id, 'customer_name', b.customer_name
            )
            when b.is_example then jsonb_build_object(
              'kind', 'example', 'id', b.id, 'starts_at', b.starts_at, 'ends_at', b.ends_at,
              'service_id', b.service_id, 'customer_name', b.customer_name,
              'customer_phone', b.customer_phone
            )
            else jsonb_build_object(
              'kind', 'reserved', 'starts_at', b.starts_at, 'ends_at', b.ends_at
            )
          end as line
        from public.bookings b
        where b.professional_id = p_professional
          and b.starts_at >= (p_day::timestamp at time zone 'America/Sao_Paulo')
          and b.starts_at < ((p_day + 1)::timestamp at time zone 'America/Sao_Paulo')
      ) r
    )
  );
end;
$$;

create function public.get_day_agenda(p_professional integer, p_day date)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select private.day_agenda((select auth.uid()), p_professional, p_day, now());
$$;

-- ---------------------------------------------------------------------------
-- ping() também diz se o próximo dia aberto tem exemplos
-- ---------------------------------------------------------------------------

create function private.has_examples_ahead(p_now timestamptz default now())
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select 1 from public.bookings b
    where b.is_example and private.local_day(b.starts_at) = (
      select min(private.local_day(o.opens_at))
      from generate_series(0, 6) as d (days_ahead)
      cross join lateral private.opening(private.local_day(p_now) + d.days_ahead) as o
      where o.closes_at > p_now
    )
  );
$$;

create or replace function public.ping()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with slots as (
    select exists (
      select 1 from public.bookings b
      where b.professional_id = p.id
        and tstzrange(b.starts_at, b.ends_at, '[)') @> g.starts_at
    ) as busy
    from public.professionals p
    cross join private.grid(now()) g
  )
  select jsonb_build_object(
    'free_slots', (select count(*) from slots where not busy),
    'total_slots', (select count(*) from slots),
    'has_examples', private.has_examples_ahead(now()),
    'last_cleanup', (
      select max(r.end_time)
      from cron.job_run_details r
      join cron.job j on j.jobid = r.jobid
      where j.jobname = 'limpeza' and r.status = 'succeeded'
    )
  );
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.get_day_agenda(integer, date) from public, anon, authenticated;
grant execute on function public.get_day_agenda(integer, date) to authenticated;

-- A agenda já nasce com movimento
select private.seed_examples();
