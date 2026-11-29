# Joshi Dental Clinic

Clinic management app built with React, TypeScript, Vite, and a PWA frontend.
It covers patients, appointments, treatments, billing, inventory, expenses,
reports, and clinic support tickets.

## Run locally

```sh
npm install
npm run dev
```

Quality checks:

```sh
npm run lint
npm run build
npm test
```

## Data and backend status

Configured Supabase sessions load clinic records from `clinic_records` before
the clinic screens unlock. Patients, appointments, treatments, treatment
catalogue entries, invoices, inventory, inventory history and rules, inventory
catalogue entries, and expenses are saved to Supabase as individual records.
The browser keeps a local cache for the existing screens; old browser data is
not imported into the cloud.

The initial Supabase database schema and admin/doctor row-access policies are
in `supabase/migrations/20261128000000_clinic_data_and_access.sql`. This is a
backend foundation. The app now has a Supabase email/password sign-in page and
checks the signed-in user's clinic membership and role.

Helpdesk tickets, replies, and status history use separate tables defined in
`supabase/migrations/20261129000000_helpdesk_tickets.sql`. Doctors can create
tickets and read/reply to their own; admins can read and manage all clinic
tickets. A doctor's patient-deletion action opens a prefilled support request;
submitting it does not delete data.

### Prepare a Supabase project

1. Create a Supabase project and choose a region appropriate for the clinic.
   Confirm the provider's current data-location, backup, and free-plan terms.
2. Apply `20261128000000_clinic_data_and_access.sql`, then
   `20261129000000_helpdesk_tickets.sql`, in that order in the Supabase SQL
   Editor. Apply the helpdesk migration before deploying a build that includes
   the Helpdesk page.
3. Disable public sign-up. Create the named admin and doctor accounts from the
   Supabase dashboard.
4. Assign membership from the SQL Editor, replacing the example emails:

   ```sql
   insert into public.clinic_members (clinic_id, user_id, role)
   select '00000000-0000-4000-8000-000000000001', id, 'admin'
   from auth.users
   where email = 'admin@example.com'
   on conflict (clinic_id, user_id) do update set role = excluded.role;

   insert into public.clinic_members (clinic_id, user_id, role)
   select '00000000-0000-4000-8000-000000000001', id, 'doctor'
   from auth.users
   where email = 'doctor@example.com'
   on conflict (clinic_id, user_id) do update set role = excluded.role;
   ```

5. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` from the Supabase project settings. Never
   put a service-role or secret key in a `VITE_` variable.
6. To use password recovery locally, add the app's local URL to Supabase
   Authentication URL Configuration's redirect allow list:
   `http://localhost:5173/dental-clinic-manager/**` and
   `http://127.0.0.1:5173/dental-clinic-manager/**`.

The database permits admins to manage memberships and clinic records.
Doctors can read, create, and update the app's configured record collections,
but cannot delete records or manage memberships. Database changes are audited
without copying the record contents into the audit log. Admins can update
ticket status and priority; doctors cannot change ticket ownership, status, or
priority. The helpdesk does not provide a patient-record deletion override:
admins must review and handle such requests through the clinic's approved
process.

### Deploy the PWA to GitHub Pages

This repository already has a GitHub Pages Actions workflow. Before deploying
the current app, add these repository secrets under **Settings → Secrets and
variables → Actions**:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Use the Supabase project URL and publishable key only. Never use a service-role
or secret key. The deployment workflow intentionally fails if either value is
missing so it cannot publish a build with cloud sign-in disabled.

Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**.
After the updated code is pushed or merged to `main`, the workflow publishes
the app at `https://anajdsce2022-star.github.io/dental-clinic-manager/`.
Add this redirect URL to Supabase Authentication's allow list:
`https://anajdsce2022-star.github.io/dental-clinic-manager/**`.

On the doctor's phone, open the HTTPS site in the browser and choose **Install
app** or **Add to Home Screen**. No APK is required.

### Sync limitations and safety

Each device loads the latest cloud records when the app is opened or refreshed;
live updates are not pushed to other already-open devices. Record updates use
the database's `updated_at` value to detect conflicting edits. A sync error is
shown in the app and can be retried. Database row-level security remains the
authority for access: doctors cannot delete records or manage memberships.

Doctors cannot directly delete clinic records. Delete actions for patients,
appointments, treatments, invoices, and expenses open a prefilled Helpdesk
request instead. An admin reviews the request; submitting it does not change or
delete any clinic data.

This first sync implementation has not been validated for production use.
Do not enter real patient data until access roles, conflicts, backup/restore,
retention, and applicable privacy requirements have been independently tested.

In local development without Supabase configuration, the app uses a separate
browser-only demo sign-in (ID `djoe`, password `djoe123`) and displays a warning.
This dummy login is available only in development mode. Use **Clear all local
data** in the warning banner to remove the clinic's demo data for the current
browser origin.

Application roles do not grant access to this source repository. Repository
access must be managed separately through GitHub.
