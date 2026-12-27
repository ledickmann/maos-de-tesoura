-- Fase 5: o visitante cancela e remarca os próprios horários, com 2 horas ou
-- mais de antecedência.

-- Trava e devolve o agendamento, se este visitante ainda pode mudar
create function private.changeable_booking(
  p_visitor uuid,
  p_id uuid,
  p_now timestamptz default now()
)
returns public.bookings
language plpgsql
set search_path = ''
as $$
declare
  v_booking public.bookings;
begin
  if p_visitor is null then
    raise exception 'NO_SESSION';
  end if;

  perform private.lock_visitor(p_visitor);

  -- O de outro visitante, ou de exemplo, responde igual a um que não existe
  select * into v_booking from public.bookings
  where id = p_id and visitor_id = p_visitor
  for no key update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_booking.starts_at < p_now + interval '2 hours' then
    raise exception 'TOO_LATE';
  end if;
  return v_booking;
end;
$$;

-- Cancelar apaga a linha. Não fica histórico.
create function private.do_cancel(p_visitor uuid, p_id uuid, p_now timestamptz default now())
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_booking public.bookings := private.changeable_booking(p_visitor, p_id, p_now);
begin
  delete from public.bookings where id = v_booking.id;
end;
$$;

-- Para onde o agendamento pode ir, sem olhar se está ocupado: mesmas regras de
-- marcar, só até o 6º dia depois da criação. Assim o prazo de 7 dias nunca apaga
-- um horário antes da data.
create function private.reschedule_grid(p_booking public.bookings, p_now timestamptz default now())
returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable
set search_path = ''
as $$
  select g.starts_at, e.ends_at
  from public.services s
  cross join lateral private.grid(p_now) as g
  cross join lateral (select g.starts_at + private.occupied(s.duration_min)) as e (ends_at)
  where s.id = p_booking.service_id
    and e.ends_at <= g.closes_at
    and private.local_day(g.starts_at) <= private.local_day(p_booking.created_at) + 6
    and not private.is_blocked(
      p_booking.visitor_id, p_booking.professional_id, g.starts_at, e.ends_at
    );
$$;

-- O horário atual conta como livre: dá para adiantar ou atrasar meia hora
create function private.reschedule_slots(p_visitor uuid, p_id uuid, p_now timestamptz default now())
returns setof timestamptz
language plpgsql
set search_path = ''
as $$
declare
  v_booking public.bookings := private.changeable_booking(p_visitor, p_id, p_now);
begin
  return query
  select g.starts_at
  from private.reschedule_grid(v_booking, p_now) g
  where not exists (
    select 1 from public.bookings b
    where b.id <> v_booking.id
      and b.professional_id = v_booking.professional_id
      and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(g.starts_at, g.ends_at, '[)')
  )
  order by g.starts_at;
end;
$$;

create function private.do_reschedule(
  p_visitor uuid,
  p_id uuid,
  p_starts_at timestamptz,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_booking public.bookings := private.changeable_booking(p_visitor, p_id, p_now);
  v_ends_at timestamptz;
  v_from date := private.local_day(v_booking.starts_at);
  v_to date := private.local_day(p_starts_at);
begin
  -- Dois toques, ou nova tentativa depois de uma resposta perdida
  if v_booking.starts_at = p_starts_at then
    return private.booking_json(v_booking);
  end if;

  select g.ends_at into v_ends_at
  from private.reschedule_grid(v_booking, p_now) g
  where g.starts_at = p_starts_at;
  if not found then
    raise exception 'INVALID_SLOT';
  end if;

  begin
    -- O dia que sai e o que entra, sempre do mais cedo para o mais tarde
    perform private.lock_professional_day(v_booking.professional_id, least(v_from, v_to));
    perform private.lock_professional_day(v_booking.professional_id, greatest(v_from, v_to));

    update public.bookings
    set starts_at = p_starts_at, ends_at = v_ends_at
    where id = v_booking.id
    returning * into v_booking;
  exception
    when exclusion_violation or deadlock_detected then
      raise exception 'SLOT_TAKEN';
  end;

  -- "Atendido" ou "faltou" valia para o horário antigo
  delete from public.visitor_marks where booking_id = v_booking.id;

  return private.booking_json(v_booking);
end;
$$;

-- ---------------------------------------------------------------------------
-- Funções que o site chama
-- ---------------------------------------------------------------------------

create function public.cancel_booking(p_id uuid)
returns void
language sql volatile security definer
set search_path = ''
as $$
  select private.do_cancel((select auth.uid()), p_id, now());
$$;

create function public.get_reschedule_slots(p_id uuid)
returns setof timestamptz
language sql volatile security definer
set search_path = ''
as $$
  select private.reschedule_slots((select auth.uid()), p_id, now());
$$;

create function public.reschedule(p_id uuid, p_starts_at timestamptz)
returns jsonb
language sql volatile security definer
set search_path = ''
as $$
  select private.do_reschedule((select auth.uid()), p_id, p_starts_at, now());
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.cancel_booking(uuid) from public, anon, authenticated;
revoke execute on function public.get_reschedule_slots(uuid) from public, anon, authenticated;
revoke execute on function public.reschedule(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.cancel_booking(uuid) to authenticated;
grant execute on function public.get_reschedule_slots(uuid) to authenticated;
grant execute on function public.reschedule(uuid, timestamptz) to authenticated;
