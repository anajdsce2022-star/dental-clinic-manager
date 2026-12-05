create or replace function public.prevent_clinic_rename_after_setup()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.name is distinct from old.name
    and old.name is distinct from 'Private clinic' then
    raise exception 'A clinic name can only be changed once, from the default name.';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_clinic_rename_after_setup() from public;

drop trigger if exists clinics_name_set_once on public.clinics;
create trigger clinics_name_set_once
  before update of name on public.clinics
  for each row execute function public.prevent_clinic_rename_after_setup();

create or replace function public.set_my_clinic_name(p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid;
  target_clinic_id uuid;
  current_name text;
  normalized_name text := nullif(btrim(p_name), '');
begin
  actor_id := auth.uid();
  if actor_id is null then
    raise exception 'An authenticated account is required to name a clinic.';
  end if;

  if normalized_name is null
    or char_length(normalized_name) < 2
    or char_length(normalized_name) > 120
    or normalized_name ~ '[[:cntrl:]]' then
    raise exception 'Clinic name must be 2 to 120 characters and cannot contain control characters.';
  end if;

  select clinics.id, clinics.name
  into target_clinic_id, current_name
  from public.clinics
  join public.clinic_members
    on clinic_members.clinic_id = clinics.id
  where clinic_members.user_id = actor_id
    and clinic_members.is_active
  for update of clinics;

  if target_clinic_id is null then
    raise exception 'An active clinic membership is required.';
  end if;

  if current_name is distinct from 'Private clinic' then
    raise exception 'This clinic name has already been set.';
  end if;

  update public.clinics
  set name = normalized_name
  where id = target_clinic_id;
end;
$$;

revoke all on function public.set_my_clinic_name(text) from public;
grant execute on function public.set_my_clinic_name(text) to authenticated;
