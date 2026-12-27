-- Fase 4: o visitante controla o dia. Marca quem veio e quem faltou, e bloqueia
-- horários livres. Tudo vale só para ele: os outros não veem nem são afetados.

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

create table public.visitor_marks (
  visitor_id uuid not null references auth.users on delete cascade,
  booking_id uuid not null references public.bookings on delete cascade,
  status text not null check (status in ('attended', 'no_show')),
  created_at timestamptz not null default now(),
  primary key (visitor_id, booking_id)
);
revoke all on public.visitor_marks from anon, authenticated;
alter table public.visitor_marks enable row level security;
create index visitor_marks_booking_id_idx on public.visitor_marks (booking_id);

grant select on public.visitor_marks to authenticated;
create policy "visitante lê só as próprias" on public.visitor_marks
  for select to authenticated
  using (visitor_id = (select auth.uid()));

create table public.visitor_blocks (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null references auth.users on delete cascade,
  professional_id smallint not null references public.professionals,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at = starts_at + interval '30 minutes'),
  unique (visitor_id, professional_id, starts_at)
);
revoke all on public.visitor_blocks from anon, authenticated;
alter table public.visitor_blocks enable row level security;

grant select on public.visitor_blocks to authenticated;
create policy "visitante lê só os próprios" on public.visitor_blocks
  for select to authenticated
  using (visitor_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Marcas
-- ---------------------------------------------------------------------------

-- Vale para o próprio agendamento e para os de exemplo. Status nulo desfaz.
create function private.do_mark(
  p_visitor uuid,
  p_booking uuid,
  p_status text,
  p_now timestamptz default now()
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_constraint text;
begin
  if p_visitor is null then
    raise exception 'NO_SESSION';
  end if;

  -- O de outro visitante responde igual a um que não existe
  if not exists (
    select 1 from public.bookings b
    where b.id = p_booking and (b.is_example or b.visitor_id = p_visitor)
  ) then
    raise exception 'NOT_FOUND';
  end if;

  if p_status is null then
    delete from public.visitor_marks
    where visitor_id = p_visitor and booking_id = p_booking;
    return;
  end if;

  insert into public.visitor_marks (visitor_id, booking_id, status, created_at)
  values (p_visitor, p_booking, p_status, p_now)
  on conflict (visitor_id, booking_id) do update set status = excluded.status;
exception
  when foreign_key_violation then
    -- Apagado entre a conferência e a gravação: o usuário ou o agendamento
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'visitor_marks_booking_id_fkey' then
      raise exception 'NOT_FOUND';
    end if;
    raise exception 'NO_SESSION';
  when deadlock_detected then
    raise exception 'NOT_FOUND';
end;
$$;

-- ---------------------------------------------------------------------------
-- Bloqueios
-- ---------------------------------------------------------------------------

-- Um bloco de 30 minutos, livre e no futuro. Repetir não muda nada.
create function private.do_block(
  p_visitor uuid,
  p_professional integer,
  p_starts_at timestamptz,
  p_blocked boolean,
  p_now timestamptz default now()
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_today date := private.local_day(p_now);
  v_day date := private.local_day(p_starts_at);
begin
  if p_visitor is null then
    raise exception 'NO_SESSION';
  end if;

  perform private.lock_visitor(p_visitor);

  if p_blocked is not true then
    delete from public.visitor_blocks
    where visitor_id = p_visitor and professional_id = p_professional and starts_at = p_starts_at;
    return;
  end if;

  if not exists (select 1 from public.professionals where id = p_professional)
    or p_starts_at <= p_now
    or v_day not between v_today and v_today + 6
    or not exists (
      select 1
      from private.opening(v_day) o
      cross join lateral generate_series(
        o.opens_at, o.closes_at - interval '30 minutes', interval '30 minutes'
      ) as s (starts_at)
      where s.starts_at = p_starts_at
    )
  then
    raise exception 'INVALID_SLOT';
  end if;

  if exists (
    select 1 from public.visitor_blocks
    where visitor_id = p_visitor and professional_id = p_professional and starts_at = p_starts_at
  ) then
    return;
  end if;

  if (
    select count(*) from public.visitor_blocks
    where visitor_id = p_visitor and starts_at > p_now
  ) >= 40 then
    raise exception 'BLOCK_LIMIT';
  end if;

  perform private.lock_professional_day(p_professional, v_day);

  if exists (
    select 1 from public.bookings b
    where b.professional_id = p_professional
      and tstzrange(b.starts_at, b.ends_at, '[)')
        && tstzrange(p_starts_at, p_starts_at + interval '30 minutes', '[)')
  ) then
    raise exception 'SLOT_TAKEN';
  end if;

  insert into public.visitor_blocks (visitor_id, professional_id, starts_at, ends_at, created_at)
  values (p_visitor, p_professional, p_starts_at, p_starts_at + interval '30 minutes', p_now);
exception
  when foreign_key_violation then
    -- O barbeiro já foi conferido: quem falta é o visitante, apagado pela limpeza
    raise exception 'NO_SESSION';
  when deadlock_detected then
    raise exception 'SLOT_TAKEN';
end;
$$;

-- O bloco [p_starts_at, p_ends_at) cai sobre um bloqueio deste visitante?
create function private.is_blocked(
  p_visitor uuid,
  p_professional integer,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select 1 from public.visitor_blocks v
    where v.visitor_id = p_visitor
      and v.professional_id = p_professional
      and v.starts_at < p_ends_at
      and v.ends_at > p_starts_at
  );
$$;

-- Os horários livres para este visitante. Sem sessão, são os mesmos de todos.
create function private.free_slots_for(
  p_visitor uuid,
  p_service integer,
  p_professional integer,
  p_now timestamptz default now()
)
returns setof timestamptz
language sql stable
set search_path = ''
as $$
  select f.starts_at
  from private.free_slots(p_service, p_professional, p_now) as f (starts_at)
  join public.services s on s.id = p_service
  where not private.is_blocked(
    p_visitor, p_professional, f.starts_at, f.starts_at + private.occupied(s.duration_min)
  )
  order by f.starts_at;
$$;

create or replace function public.get_free_slots(p_service integer, p_professional integer)
returns setof timestamptz
language sql stable security definer
set search_path = ''
as $$
  select private.free_slots_for((select auth.uid()), p_service, p_professional, now());
$$;

-- Igual à da fase 1, mais a recusa do horário que o próprio visitante bloqueou
create or replace function private.do_book(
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
  ) or private.is_blocked(p_visitor, p_professional, p_starts_at, p_starts_at + v_occupied) then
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
-- A agenda ganha `mark` nas linhas `own` e `example`, e as linhas `blocked`.
-- Bloqueio embaixo de um horário marcado por alguém não aparece.
-- ---------------------------------------------------------------------------

create or replace function private.day_agenda(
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
  v_from timestamptz := p_day::timestamp at time zone 'America/Sao_Paulo';
  v_until timestamptz := (p_day + 1)::timestamp at time zone 'America/Sao_Paulo';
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
              'service_id', b.service_id, 'customer_name', b.customer_name, 'mark', m.status
            )
            when b.is_example then jsonb_build_object(
              'kind', 'example', 'id', b.id, 'starts_at', b.starts_at, 'ends_at', b.ends_at,
              'service_id', b.service_id, 'customer_name', b.customer_name,
              'customer_phone', b.customer_phone, 'mark', m.status
            )
            else jsonb_build_object(
              'kind', 'reserved', 'starts_at', b.starts_at, 'ends_at', b.ends_at
            )
          end as line
        from public.bookings b
        left join public.visitor_marks m on m.booking_id = b.id and m.visitor_id = p_visitor
        where b.professional_id = p_professional
          and b.starts_at >= v_from and b.starts_at < v_until

        union all

        select v.starts_at,
          jsonb_build_object('kind', 'blocked', 'starts_at', v.starts_at, 'ends_at', v.ends_at)
        from public.visitor_blocks v
        where v.visitor_id = p_visitor
          and v.professional_id = p_professional
          and v.starts_at >= v_from and v.starts_at < v_until
          and not exists (
            select 1 from public.bookings b
            where b.professional_id = p_professional
              and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v.starts_at, v.ends_at, '[)')
          )
      ) r
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- A limpeza também leva marcas e bloqueios
-- ---------------------------------------------------------------------------

create or replace function private.cleanup(p_now timestamptz default now())
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- Trava os usuários antes de apagar qualquer coisa. Espera quem está gravando
  -- agora, para o último delete ver o que acabou de ser gravado; e segue a ordem
  -- de quem marca (usuário, depois agendamento), que ao contrário daria deadlock.
  perform 1 from auth.users u
  where u.created_at < p_now - interval '7 days'
  for update;

  delete from public.bookings
  where not is_example and created_at < p_now - interval '7 days';
  delete from public.visitor_marks where created_at < p_now - interval '7 days';
  delete from public.visitor_blocks where created_at < p_now - interval '7 days';

  -- Vale para qualquer usuário, não só os anônimos: o site não tem contas, e
  -- quem chamar a API à mão pode pôr um e-mail na própria sessão. Sem isto,
  -- esse e-mail ficaria guardado para sempre.
  delete from auth.users u
  where u.created_at < p_now - interval '7 days'
    and not exists (select 1 from public.bookings b where b.visitor_id = u.id)
    and not exists (select 1 from public.visitor_marks m where m.visitor_id = u.id)
    and not exists (select 1 from public.visitor_blocks v where v.visitor_id = u.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Funções que o site chama
-- ---------------------------------------------------------------------------

create function public.set_mark(p_booking uuid, p_status text)
returns void
language sql volatile security definer
set search_path = ''
as $$
  select private.do_mark((select auth.uid()), p_booking, p_status, now());
$$;

create function public.set_block(p_professional integer, p_starts_at timestamptz, p_blocked boolean)
returns void
language sql volatile security definer
set search_path = ''
as $$
  select private.do_block((select auth.uid()), p_professional, p_starts_at, p_blocked, now());
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.set_mark(uuid, text) from public, anon, authenticated;
revoke execute on function public.set_block(integer, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.set_mark(uuid, text) to authenticated;
grant execute on function public.set_block(integer, timestamptz, boolean) to authenticated;
