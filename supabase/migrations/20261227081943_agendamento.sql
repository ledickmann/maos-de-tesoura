-- Fase 1: catálogo mínimo, agendamentos, horários livres, gravação e limpeza.
-- O site nunca grava direto nas tabelas: só pelas funções desta migração.

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

create table public.services (
  id smallint primary key,
  name text not null,
  duration_min smallint not null check (duration_min > 0),
  price_cents integer not null check (price_cents >= 0)
);
revoke all on public.services from anon, authenticated;
alter table public.services enable row level security;

create table public.professionals (
  id smallint primary key,
  name text not null
);
revoke all on public.professionals from anon, authenticated;
alter table public.professionals enable row level security;

create table public.professional_services (
  professional_id smallint not null references public.professionals,
  service_id smallint not null references public.services,
  primary key (professional_id, service_id)
);
revoke all on public.professional_services from anon, authenticated;
alter table public.professional_services enable row level security;

create table public.bookings (
  id uuid primary key,
  visitor_id uuid references auth.users on delete cascade,
  is_example boolean not null default false,
  customer_name text not null check (char_length(customer_name) between 2 and 40),
  customer_phone text,
  service_id smallint not null,
  professional_id smallint not null,
  starts_at timestamptz not null,
  -- Fim da ocupação: início mais a duração arredondada para blocos de 30 minutos
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (is_example = (visitor_id is null)),
  check (is_example or customer_phone is null),
  foreign key (professional_id, service_id) references public.professional_services,
  constraint bookings_sem_sobreposicao
    exclude using gist (
      professional_id with =,
      tstzrange(starts_at, ends_at, '[)') with &&
    )
);
revoke all on public.bookings from anon, authenticated;
alter table public.bookings enable row level security;
create index bookings_visitor_id_idx on public.bookings (visitor_id);

grant select on public.bookings to authenticated;
create policy "visitante lê só os próprios" on public.bookings
  for select to authenticated
  using (visitor_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Dados iniciais (iguais a src/data/catalog.js; um teste compara os dois)
-- ---------------------------------------------------------------------------

insert into public.services (id, name, duration_min, price_cents) values
  (1, 'Corte Masculino', 30, 2500),
  (2, 'Barba', 20, 1500),
  (3, 'Corte + Barba', 45, 3500),
  (4, 'Sobrancelha', 15, 1000);

insert into public.professionals (id, name) values
  (1, 'João Silva'),
  (2, 'Pedro Santos'),
  (3, 'Carlos Oliveira');

insert into public.professional_services (professional_id, service_id) values
  (1, 1), (1, 2), (1, 3), (1, 4),
  (2, 1), (2, 3),
  (3, 1), (3, 2), (3, 3), (3, 4);

-- ---------------------------------------------------------------------------
-- Regras de horário (schema private: o site não enxerga)
-- ---------------------------------------------------------------------------

-- Tempo ocupado na agenda, em blocos inteiros de 30 minutos
create function private.occupied(p_duration_min integer)
returns interval
language sql immutable
set search_path = ''
as $$
  select make_interval(mins => (ceil(p_duration_min / 30.0) * 30)::integer);
$$;

create function private.local_day(p_at timestamptz)
returns date
language sql stable
set search_path = ''
as $$
  select (p_at at time zone 'America/Sao_Paulo')::date;
$$;

-- Funcionamento: seg a sex 9h-19h, sáb 8h-17h, domingo fechado (nenhuma linha)
create function private.opening(p_day date)
returns table (opens_at timestamptz, closes_at timestamptz)
language sql stable
set search_path = ''
as $$
  select (p_day + h.opens) at time zone 'America/Sao_Paulo',
         (p_day + h.closes) at time zone 'America/Sao_Paulo'
  from (values
    (1, 5, time '09:00', time '19:00'),
    (6, 6, time '08:00', time '17:00')
  ) as h (from_dow, to_dow, opens, closes)
  where extract(isodow from p_day) between h.from_dow and h.to_dow;
$$;

-- Inícios possíveis: de hoje até +6 dias, de 30 em 30 minutos, com pelo menos
-- 30 minutos de antecedência
create function private.grid(p_now timestamptz default now())
returns table (starts_at timestamptz, closes_at timestamptz)
language sql stable
set search_path = ''
as $$
  select s.starts_at, o.closes_at
  from generate_series(0, 6) as d (days_ahead)
  cross join lateral private.opening(private.local_day(p_now) + d.days_ahead) as o
  cross join lateral generate_series(
    o.opens_at, o.closes_at - interval '30 minutes', interval '30 minutes'
  ) as s (starts_at)
  where s.starts_at >= p_now + interval '30 minutes';
$$;

create function private.free_slots(
  p_service integer,
  p_professional integer,
  p_now timestamptz default now()
)
returns setof timestamptz
language sql stable
set search_path = ''
as $$
  select g.starts_at
  from public.professional_services ps
  join public.services s on s.id = ps.service_id
  cross join lateral private.grid(p_now) as g
  where ps.service_id = p_service
    and ps.professional_id = p_professional
    and g.starts_at + private.occupied(s.duration_min) <= g.closes_at
    and not exists (
      select 1
      from public.bookings b
      where b.professional_id = p_professional
        and tstzrange(b.starts_at, b.ends_at, '[)')
          && tstzrange(g.starts_at, g.starts_at + private.occupied(s.duration_min), '[)')
    )
  order by g.starts_at;
$$;

-- ---------------------------------------------------------------------------
-- Travas. Sempre na mesma ordem: primeiro a do visitante, depois a de
-- barbeiro e dia. Ordem trocada em alguma função pode dar deadlock.
-- ---------------------------------------------------------------------------

create function private.lock_visitor(p_visitor uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('visitante:' || p_visitor, 0));
$$;

create function private.lock_professional_day(p_professional integer, p_day date)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('barbeiro:' || p_professional || ':' || p_day, 0));
$$;

-- ---------------------------------------------------------------------------
-- Gravação
-- ---------------------------------------------------------------------------

create function private.booking_json(p_booking public.bookings)
returns jsonb
language sql immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_booking.id,
    'service_id', p_booking.service_id,
    'professional_id', p_booking.professional_id,
    'starts_at', p_booking.starts_at,
    'ends_at', p_booking.ends_at,
    'customer_name', p_booking.customer_name,
    'created_at', p_booking.created_at
  );
$$;

-- O visitante e a hora chegam por parâmetro para os testes não dependerem do
-- relógio. A função pública, logo abaixo, é que usa a sessão e a hora reais.
create function private.do_book(
  p_visitor uuid,
  p_id uuid,
  p_service integer,
  p_professional integer,
  p_starts_at timestamptz,
  p_name text,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_booking public.bookings;
  v_occupied interval;
begin
  if p_visitor is null then
    raise exception 'NO_SESSION';
  end if;

  perform private.lock_visitor(p_visitor);

  -- Dois toques no botão, ou nova tentativa depois de uma resposta perdida:
  -- o mesmo pedido devolve o agendamento que já existe.
  select * into v_booking from public.bookings where id = p_id;
  if found then
    if v_booking.visitor_id = p_visitor
      and v_booking.service_id = p_service
      and v_booking.professional_id = p_professional
      and v_booking.starts_at = p_starts_at
      and v_booking.customer_name = v_name
    then
      return private.booking_json(v_booking);
    end if;
    raise exception 'ID_REUSED';
  end if;

  if char_length(v_name) not between 2 and 40 then
    raise exception 'INVALID_NAME';
  end if;

  select private.occupied(s.duration_min) into v_occupied
  from public.professional_services ps
  join public.services s on s.id = ps.service_id
  where ps.service_id = p_service and ps.professional_id = p_professional;

  if v_occupied is null or p_id is null or not exists (
    select 1 from private.grid(p_now) g
    where g.starts_at = p_starts_at and g.starts_at + v_occupied <= g.closes_at
  ) then
    raise exception 'INVALID_SLOT';
  end if;

  if (
    select count(*) from public.bookings
    where visitor_id = p_visitor and starts_at > p_now
  ) >= 2 then
    raise exception 'LIMIT_REACHED';
  end if;

  begin
    perform private.lock_professional_day(p_professional, private.local_day(p_starts_at));

    insert into public.bookings
      (id, visitor_id, customer_name, service_id, professional_id, starts_at, ends_at, created_at)
    values
      (p_id, p_visitor, v_name, p_service, p_professional, p_starts_at, p_starts_at + v_occupied, p_now)
    returning * into v_booking;
  exception
    when exclusion_violation or deadlock_detected then
      raise exception 'SLOT_TAKEN';
    when unique_violation then
      raise exception 'ID_REUSED';
    when foreign_key_violation then
      -- O barbeiro e o serviço já foram conferidos: quem falta é o visitante,
      -- apagado pela limpeza com a sessão ainda válida no aparelho.
      raise exception 'NO_SESSION';
  end;

  return private.booking_json(v_booking);
end;
$$;

-- ---------------------------------------------------------------------------
-- Limpeza: 7 dias depois de criado, tudo do visitante some
-- ---------------------------------------------------------------------------

create function private.cleanup(p_now timestamptz default now())
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from public.bookings
  where not is_example and created_at < p_now - interval '7 days';

  -- Vale para qualquer usuário, não só os anônimos: o site não tem contas, e
  -- quem chamar a API à mão pode pôr um e-mail na própria sessão. Sem isto,
  -- esse e-mail ficaria guardado para sempre.
  -- A trava espera quem está agendando agora. Sem ela, o delete abaixo não
  -- veria o agendamento recém-gravado e o apagaria junto com o usuário.
  perform 1 from auth.users u
  where u.created_at < p_now - interval '7 days'
  for update;

  delete from auth.users u
  where u.created_at < p_now - interval '7 days'
    and not exists (select 1 from public.bookings b where b.visitor_id = u.id);
end;
$$;

select cron.schedule('limpeza', '17 * * * *', 'select private.cleanup()');

-- ---------------------------------------------------------------------------
-- Funções que o site chama
-- ---------------------------------------------------------------------------

create function public.get_free_slots(p_service integer, p_professional integer)
returns setof timestamptz
language sql stable security definer
set search_path = ''
as $$
  select private.free_slots(p_service, p_professional, now());
$$;

create function public.book(
  p_id uuid,
  p_service integer,
  p_professional integer,
  p_starts_at timestamptz,
  p_name text
)
returns jsonb
language sql volatile security definer
set search_path = ''
as $$
  select private.do_book(
    (select auth.uid()), p_id, p_service, p_professional, p_starts_at, p_name, now()
  );
$$;

-- Consulta periódica do GitHub: mantém o projeto acordado e denuncia limpeza
-- parada ou agenda lotada.
create function public.ping()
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
    'last_cleanup', (
      select max(r.end_time)
      from cron.job_run_details r
      join cron.job j on j.jobid = r.jobid
      where j.jobname = 'limpeza' and r.status = 'succeeded'
    )
  );
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.get_free_slots(integer, integer) from public, anon, authenticated;
revoke execute on function public.book(uuid, integer, integer, timestamptz, text) from public, anon, authenticated;
revoke execute on function public.ping() from public, anon, authenticated;

grant execute on function public.get_free_slots(integer, integer) to anon, authenticated;
grant execute on function public.book(uuid, integer, integer, timestamptz, text) to authenticated;
grant execute on function public.ping() to anon;
