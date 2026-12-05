alter table public.clinic_records
  drop constraint if exists clinic_records_collection_check;

alter table public.clinic_records
  add constraint clinic_records_collection_check
  check (
    collection in (
      'patients',
      'appointments',
      'appointment_waitlist',
      'treatments',
      'treatment_catalogue',
      'invoices',
      'inventory',
      'inventory_history',
      'inventory_rules',
      'inventory_catalogue',
      'expenses'
    )
  );
