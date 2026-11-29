create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

insert into public.clinics (id, name)
values ('00000000-0000-4000-8000-000000000001', 'Joshi Dental Clinic')
on conflict (id) do nothing;

create table public.clinic_members (
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'doctor')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (clinic_id, user_id)
);

create table public.clinic_records (
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  collection text not null check (
    collection in (
      'patients',
      'appointments',
      'treatments',
      'treatment_catalogue',
      'invoices',
      'inventory',
      'inventory_history',
      'inventory_rules',
      'inventory_catalogue',
      'expenses'
    )
  ),
  record_key text not null check (length(record_key) between 1 and 200),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  primary key (clinic_id, collection, record_key)
);

create index clinic_records_collection_idx
  on public.clinic_records (clinic_id, collection);

create table public.clinic_record_audit (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  collection text not null,
  record_key text not null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  changed_fields text[] not null default '{}',
  actor_id uuid references auth.users (id) on delete set null,
  occurred_at timestamptz not null default now()
);

create index clinic_record_audit_lookup_idx
  on public.clinic_record_audit (clinic_id, occurred_at desc);

revoke all on public.clinics from anon, authenticated;
revoke all on public.clinic_members from anon, authenticated;
revoke all on public.clinic_records from anon, authenticated;
revoke all on public.clinic_record_audit from anon, authenticated;

grant select, update on public.clinics to authenticated;
grant select, insert, update, delete on public.clinic_members to authenticated;
grant select, insert, update, delete on public.clinic_records to authenticated;
grant select on public.clinic_record_audit to authenticated;

create function public.is_clinic_member(target_clinic_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.clinic_members
    where clinic_id = target_clinic_id
      and user_id = (select auth.uid())
      and is_active
  );
$$;

create function public.is_clinic_admin(target_clinic_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.clinic_members
    where clinic_id = target_clinic_id
      and user_id = (select auth.uid())
      and role = 'admin'
      and is_active
  );
$$;

create function public.current_clinic_role(target_clinic_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role
  from public.clinic_members
  where clinic_id = target_clinic_id
    and user_id = (select auth.uid())
    and is_active;
$$;

revoke all on function public.is_clinic_member(uuid) from public;
revoke all on function public.is_clinic_admin(uuid) from public;
revoke all on function public.current_clinic_role(uuid) from public;
grant execute on function public.is_clinic_member(uuid) to authenticated;
grant execute on function public.is_clinic_admin(uuid) to authenticated;
grant execute on function public.current_clinic_role(uuid) to authenticated;

alter table public.clinics enable row level security;
alter table public.clinic_members enable row level security;
alter table public.clinic_records enable row level security;
alter table public.clinic_record_audit enable row level security;

create policy "Clinic members can read their clinic"
  on public.clinics for select to authenticated
  using (public.is_clinic_member(id));

create policy "Admins can update their clinic"
  on public.clinics for update to authenticated
  using (public.is_clinic_admin(id))
  with check (public.is_clinic_admin(id));

create policy "Members can read their own membership"
  on public.clinic_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_clinic_admin(clinic_id)
  );

create policy "Admins can manage clinic memberships"
  on public.clinic_members for all to authenticated
  using (public.is_clinic_admin(clinic_id))
  with check (public.is_clinic_admin(clinic_id));

create policy "Clinic members can read clinic records"
  on public.clinic_records for select to authenticated
  using (public.is_clinic_member(clinic_id));

create policy "Clinic members can create clinic records"
  on public.clinic_records for insert to authenticated
  with check (public.is_clinic_member(clinic_id));

create policy "Clinic members can update clinic records"
  on public.clinic_records for update to authenticated
  using (public.is_clinic_member(clinic_id))
  with check (public.is_clinic_member(clinic_id));

create policy "Only admins can delete clinic records"
  on public.clinic_records for delete to authenticated
  using (public.is_clinic_admin(clinic_id));

create policy "Only admins can read audit records"
  on public.clinic_record_audit for select to authenticated
  using (public.is_clinic_admin(clinic_id));

create function public.audit_clinic_record_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_data jsonb;
  changed text[];
begin
  if tg_op = 'DELETE' then
    row_data := old.data;
  else
    row_data := new.data;
  end if;

  select coalesce(array_agg(field_name order by field_name), '{}'::text[])
  into changed
  from jsonb_object_keys(row_data) as fields(field_name);

  if tg_op = 'DELETE' then
    insert into public.clinic_record_audit (
      clinic_id, collection, record_key, action, changed_fields, actor_id
    ) values (
      old.clinic_id, old.collection, old.record_key, tg_op, changed,
      (select auth.uid())
    );
    return old;
  end if;

  if tg_op = 'INSERT' then
    new.created_at := now();
  end if;
  new.updated_at := now();
  new.updated_by := (select auth.uid());

  insert into public.clinic_record_audit (
    clinic_id, collection, record_key, action, changed_fields, actor_id
  ) values (
    new.clinic_id, new.collection, new.record_key, tg_op, changed,
    (select auth.uid())
  );
  return new;
end;
$$;

create trigger clinic_records_audit
  before insert or update or delete on public.clinic_records
  for each row execute function public.audit_clinic_record_change();
