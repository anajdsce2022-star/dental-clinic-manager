alter table public.clinics
  add column if not exists clinic_name_setup_complete boolean
    not null default false;

create or replace function public.prevent_clinic_rename_after_setup()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.clinic_name_setup_complete
    and (
      new.name is distinct from old.name
      or new.clinic_name_setup_complete is distinct from old.clinic_name_setup_complete
    ) then
    raise exception 'A clinic name can only be set once.';
  end if;

  if new.name is distinct from old.name
    and not new.clinic_name_setup_complete then
    raise exception 'Clinic name setup must be completed when changing the name.';
  end if;

  if not old.clinic_name_setup_complete
    and new.clinic_name_setup_complete
    and new.name is not distinct from old.name then
    raise exception 'A clinic name must be provided to complete setup.';
  end if;

  return new;
end;
$$;

drop trigger if exists clinics_name_set_once on public.clinics;
create trigger clinics_name_set_once
  before update of name, clinic_name_setup_complete on public.clinics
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
  setup_complete boolean;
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

  select clinics.id, clinics.clinic_name_setup_complete
  into target_clinic_id, setup_complete
  from public.clinics
  join public.clinic_members
    on clinic_members.clinic_id = clinics.id
  where clinic_members.user_id = actor_id
    and clinic_members.is_active
  for update of clinics;

  if target_clinic_id is null then
    raise exception 'An active clinic membership is required.';
  end if;

  if setup_complete then
    raise exception 'This clinic name has already been set.';
  end if;

  update public.clinics
  set name = normalized_name,
      clinic_name_setup_complete = true
  where id = target_clinic_id;
end;
$$;

revoke all on function public.set_my_clinic_name(text) from public;
grant execute on function public.set_my_clinic_name(text) to authenticated;
