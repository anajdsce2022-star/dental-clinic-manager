alter table public.support_tickets
  add column if not exists target_clinic_id uuid
    references public.clinics (id) on delete set null;

do $$
declare
  admin_user_id uuid;
  active_admin_count integer;
  member_row record;
  new_clinic_id uuid;
begin
  select count(*)
  into active_admin_count
  from public.clinic_members
  where clinic_id = '00000000-0000-4000-8000-000000000001'
    and role = 'admin'
    and is_active;

  if active_admin_count <> 1 then
    raise exception 'Exactly one active admin must belong to the seeded Joshi clinic before private clinic isolation can be applied.';
  end if;

  select user_id
  into admin_user_id
  from public.clinic_members
  where clinic_id = '00000000-0000-4000-8000-000000000001'
    and role = 'admin'
    and is_active;

  if exists (
    select user_id
    from public.clinic_members
    group by user_id
    having count(*) > 1
  ) then
    raise exception 'A user has multiple clinic memberships; resolve duplicate memberships before applying private clinic isolation.';
  end if;

  update auth.users
  set raw_app_meta_data =
    coalesce(raw_app_meta_data, '{}'::jsonb) ||
    '{"platform_admin":true}'::jsonb
  where id = admin_user_id;

  update public.clinic_members
  set role = 'admin', is_active = true
  where clinic_id = '00000000-0000-4000-8000-000000000001'
    and user_id = admin_user_id;

  for member_row in
    select clinic_id, user_id, role
    from public.clinic_members
    where user_id <> admin_user_id
  loop
    insert into public.clinics (name)
    values ('Private clinic')
    returning id into new_clinic_id;

    update public.clinic_members
    set clinic_id = new_clinic_id
    where clinic_id = member_row.clinic_id
      and user_id = member_row.user_id;

    update public.support_tickets
    set target_clinic_id = coalesce(target_clinic_id, member_row.clinic_id),
        clinic_id = new_clinic_id
    where clinic_id = member_row.clinic_id
      and requester_id = member_row.user_id;
  end loop;

  for member_row in
    select users.id as user_id
    from auth.users as users
    where not exists (
      select 1
      from public.clinic_members as members
      where members.user_id = users.id
    )
  loop
    insert into public.clinics (name)
    values ('Private clinic')
    returning id into new_clinic_id;

    insert into public.clinic_members (clinic_id, user_id, role)
    values (new_clinic_id, member_row.user_id, 'doctor');
  end loop;
end;
$$;

create unique index clinic_members_one_clinic_per_user_idx
  on public.clinic_members (user_id);

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select auth.jwt() -> 'app_metadata' ->> 'platform_admin') = 'true',
    false
  );
$$;

revoke all on function public.is_platform_admin() from public;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function public.prepare_support_ticket()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  new.target_clinic_id := coalesce(new.target_clinic_id, new.clinic_id);

  if new.target_clinic_id <> new.clinic_id
    and not public.is_platform_admin() then
    raise exception 'Only platform admins can route a support ticket to another clinic.';
  end if;

  return new;
end;
$$;

revoke all on function public.prepare_support_ticket() from public;

drop trigger if exists support_tickets_prepare on public.support_tickets;
create trigger support_tickets_prepare
  before insert or update on public.support_tickets
  for each row execute function public.prepare_support_ticket();

create policy "Platform admins can manage clinics"
  on public.clinics for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

create policy "Platform admins can manage all clinic memberships"
  on public.clinic_members for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

create policy "Platform admins can manage all clinic records"
  on public.clinic_records for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

create policy "Platform admins can read all audit records"
  on public.clinic_record_audit for select to authenticated
  using (public.is_platform_admin());

alter table public.support_tickets
  add column if not exists target_collection text
    check (
      target_collection is null
      or target_collection in (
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
  add column if not exists target_record_key text
    check (
      target_record_key is null
      or length(target_record_key) between 1 and 200
    );

create policy "Platform admins can manage all support tickets"
  on public.support_tickets for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

create policy "Platform admins can read all support ticket messages"
  on public.support_ticket_messages for select to authenticated
  using (public.is_platform_admin());

create policy "Platform admins can add support ticket messages"
  on public.support_ticket_messages for insert to authenticated
  with check (public.is_platform_admin());

create policy "Platform admins can read all support ticket activity"
  on public.support_ticket_activity for select to authenticated
  using (public.is_platform_admin());

create or replace function public.create_private_clinic_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_clinic_id uuid;
  new_role text;
begin
  if exists (
    select 1
    from public.clinic_members
    where user_id = new.id
  ) then
    return new;
  end if;

  new_role := case
    when coalesce(new.raw_app_meta_data ->> 'platform_admin', 'false') = 'true'
      then 'admin'
    else 'doctor'
  end;

  insert into public.clinics (name)
  values ('Private clinic')
  returning id into new_clinic_id;

  insert into public.clinic_members (clinic_id, user_id, role)
  values (new_clinic_id, new.id, new_role);

  return new;
end;
$$;

revoke all on function public.create_private_clinic_for_new_user() from public;

drop trigger if exists create_private_clinic_after_signup on auth.users;
create trigger create_private_clinic_after_signup
  after insert on auth.users
  for each row execute function public.create_private_clinic_for_new_user();
