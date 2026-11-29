create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number bigint generated always as identity unique,
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  requester_id uuid not null default auth.uid()
    references auth.users (id) on delete restrict,
  category text not null check (
    category in (
      'data_deletion',
      'account_access',
      'sync_issue',
      'bug_report',
      'other'
    )
  ),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open'
    check (
      status in (
        'open',
        'in_progress',
        'waiting_on_requester',
        'resolved',
        'closed'
      )
    ),
  subject text not null check (length(btrim(subject)) between 5 and 200),
  description text not null check (
    length(btrim(description)) between 1 and 5000
  ),
  patient_record_key text check (
    patient_record_key is null
    or length(patient_record_key) between 1 and 200
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create index if not exists support_tickets_clinic_status_updated_idx
  on public.support_tickets (clinic_id, status, updated_at desc);

create index if not exists support_tickets_requester_updated_idx
  on public.support_tickets (requester_id, updated_at desc);

create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  author_id uuid not null default auth.uid()
    references auth.users (id) on delete restrict,
  body text not null check (length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists support_ticket_messages_ticket_created_idx
  on public.support_ticket_messages (ticket_id, created_at);

create table if not exists public.support_ticket_activity (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  event_type text not null check (
    event_type in ('ticket_created', 'status_changed', 'priority_changed')
  ),
  previous_value text,
  new_value text,
  occurred_at timestamptz not null default now()
);

create index if not exists support_ticket_activity_ticket_created_idx
  on public.support_ticket_activity (ticket_id, occurred_at);

revoke all on public.support_tickets from anon, authenticated;
revoke all on public.support_ticket_messages from anon, authenticated;
revoke all on public.support_ticket_activity from anon, authenticated;

grant select, insert, update on public.support_tickets to authenticated;
grant select, insert on public.support_ticket_messages to authenticated;
grant select on public.support_ticket_activity to authenticated;

alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;
alter table public.support_ticket_activity enable row level security;

drop policy if exists "Members can read their own support tickets"
  on public.support_tickets;
create policy "Members can read their own support tickets"
  on public.support_tickets for select to authenticated
  using (
    public.is_clinic_member(clinic_id)
    and (
      requester_id = (select auth.uid())
      or public.is_clinic_admin(clinic_id)
    )
  );

drop policy if exists "Members can create their own support tickets"
  on public.support_tickets;
create policy "Members can create their own support tickets"
  on public.support_tickets for insert to authenticated
  with check (
    requester_id = (select auth.uid())
    and public.is_clinic_member(clinic_id)
  );

drop policy if exists "Only admins can update support tickets"
  on public.support_tickets;
create policy "Only admins can update support tickets"
  on public.support_tickets for update to authenticated
  using (public.is_clinic_admin(clinic_id))
  with check (public.is_clinic_admin(clinic_id));

drop policy if exists "Ticket participants can read messages"
  on public.support_ticket_messages;
create policy "Ticket participants can read messages"
  on public.support_ticket_messages for select to authenticated
  using (
    exists (
      select 1
      from public.support_tickets ticket
      where ticket.id = ticket_id
        and (
          ticket.requester_id = (select auth.uid())
          or public.is_clinic_admin(ticket.clinic_id)
        )
    )
  );

drop policy if exists "Ticket participants can add messages"
  on public.support_ticket_messages;
create policy "Ticket participants can add messages"
  on public.support_ticket_messages for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1
      from public.support_tickets ticket
      where ticket.id = ticket_id
        and ticket.status <> 'closed'
        and (
          ticket.requester_id = (select auth.uid())
          or public.is_clinic_admin(ticket.clinic_id)
        )
    )
  );

drop policy if exists "Ticket participants can read activity"
  on public.support_ticket_activity;
create policy "Ticket participants can read activity"
  on public.support_ticket_activity for select to authenticated
  using (
    exists (
      select 1
      from public.support_tickets ticket
      where ticket.id = ticket_id
        and (
          ticket.requester_id = (select auth.uid())
          or public.is_clinic_admin(ticket.clinic_id)
        )
    )
  );

create or replace function public.prepare_support_ticket()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create or replace function public.track_support_ticket_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.support_ticket_activity (
      ticket_id, actor_id, event_type, new_value
    ) values (
      new.id, (select auth.uid()), 'ticket_created', new.status
    );
    return new;
  end if;

  if old.status is distinct from new.status then
    insert into public.support_ticket_activity (
      ticket_id, actor_id, event_type, previous_value, new_value
    ) values (
      new.id, (select auth.uid()), 'status_changed', old.status, new.status
    );
  end if;

  if old.priority is distinct from new.priority then
    insert into public.support_ticket_activity (
      ticket_id, actor_id, event_type, previous_value, new_value
    ) values (
      new.id, (select auth.uid()), 'priority_changed', old.priority, new.priority
    );
  end if;

  return new;
end;
$$;

revoke all on function public.prepare_support_ticket() from public;
revoke all on function public.track_support_ticket_changes() from public;

drop trigger if exists support_tickets_prepare
  on public.support_tickets;
create trigger support_tickets_prepare
  before insert or update on public.support_tickets
  for each row execute function public.prepare_support_ticket();

drop trigger if exists support_tickets_track_changes
  on public.support_tickets;
create trigger support_tickets_track_changes
  after insert or update on public.support_tickets
  for each row execute function public.track_support_ticket_changes();
