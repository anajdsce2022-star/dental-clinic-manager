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
in `supabase/migrations/20261128000000_clinic_data_and_access.sql`. The
`20261130000000_private_clinics_and_platform_admin.sql` migration gives each
account a private clinic tenant, retains the existing shared records with the
named platform admin, and provisions a private clinic for new accounts. Tenants
share one Postgres database but are isolated by clinic ID and row-level
security; this is not a separate database server for every account.

Helpdesk tickets, replies, and status history use separate tables defined in
`supabase/migrations/20261129000000_helpdesk_tickets.sql`. Doctors can create
tickets and read/reply to their own; admins can read and manage all clinic
tickets. A doctor's patient-deletion action opens a prefilled support request;
submitting it does not delete data.

The staff-managed appointment cancellation waitlist is stored in each clinic's
`clinic_records` tenant and is enabled by
`supabase/migrations/20261201000000_appointment_waitlist_collection.sql`.
There is no patient-facing booking link. Appointment reminders and
confirmations open prefilled WhatsApp messages for staff to review and send;
the app does not send messages automatically or track delivery. Treatment
records include an FDI tooth selector and a printable plan/visit summary with
clinician-entered prescription or instructions; the app does not generate
clinical recommendations.

Before a regular clinic account enters its workspace, it must complete
one-time clinic naming. This also applies to existing accounts whose clinics
already have a name. The name is saved through a membership-scoped database
function, appears in clinic branding, and is included in the platform-admin
clinic list. This setup is enabled by
`supabase/migrations/20261202000000_clinic_name_setup.sql` and
`supabase/migrations/20261203000000_clinic_name_setup_status.sql`.

### Prepare a Supabase project

1. Create a Supabase project and choose a region appropriate for the clinic.
   Confirm the provider's current data-location, backup, and free-plan terms.
2. Apply these migrations in order in the Supabase SQL Editor:
   `20261128000000_clinic_data_and_access.sql`,
   `20261129000000_helpdesk_tickets.sql`, then
   `20261130000000_private_clinics_and_platform_admin.sql`, then
   `20261201000000_appointment_waitlist_collection.sql`, then
   `20261202000000_clinic_name_setup.sql`, then
   `20261203000000_clinic_name_setup_status.sql`. The private-clinic migration
   expects exactly one active admin membership in the seeded Joshi clinic. It
   keeps existing clinic records with that admin and gives other existing
   accounts empty private clinics. Review and back up your database before
   applying it.
3. Keep public sign-up disabled and create accounts from the Supabase
   dashboard. Each new auth account is automatically assigned its own private
   clinic with the doctor role. The platform admin account is identified by the
   server-managed `platform_admin` app-metadata claim; the migration enables it
   for the existing active clinic admin. Sign out and back in after applying
   the migration so the refreshed auth token contains the claim.
4. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` from the Supabase project settings. Never
   put a service-role or secret key in a `VITE_` variable.
5. To use password recovery locally, add the app's local URL to Supabase
   Authentication URL Configuration's redirect allow list:
   `http://localhost:5173/dental-clinic-manager/**` and
   `http://127.0.0.1:5173/dental-clinic-manager/**`.

Platform admins have a separate operations dashboard, cross-clinic analytics,
audit history, and a global helpdesk queue. Clinic records remain separated by
row-level security. Regular accounts cannot access platform administration.
Clinic doctors can read, create, and update their own clinic's configured
records, but cannot delete records or manage memberships. Database changes are
audited without copying record contents into the audit log.

Helpdesk requests can name the affected section and record ID. Admin links open
the requested clinic workspace and record; patient deletion checks for linked
invoices first, then treatments and appointments, and redirects the admin to
the next linked record instead of leaving orphaned data.

### Emailing a report to the signed-in account

The report email function sends an aggregate summary only to the authenticated
account's verified Supabase email. The recipient cannot be supplied by the
browser, and the function derives the clinic from that account's own active
membership; it does not accept a clinic ID or patient-level details. Delivery
uses Resend, so configure an approved sender domain and the function secrets
before enabling the feature. GitHub Pages deployment alone does not deploy the
Edge Function or configure email delivery.

1. In Resend, verify a sender domain and choose a sender address on that
   verified domain.
2. In the Supabase Dashboard, open **Edge Functions → Secrets** and add
   `RESEND_API_KEY` (the Resend API key) and `REPORT_FROM_EMAIL` (for example,
   `reports@example.com`). Do not put either value in chat, frontend
   environment variables, or GitHub Pages secrets.
3. Deploy `email-clinic-report` to the same Supabase project. Install the
   Supabase CLI, authenticate, link the project using its project reference,
   then deploy:

   ```sh
   supabase login
   supabase link --project-ref <project-ref>
   supabase functions deploy email-clinic-report
   ```

4. Sign in to the clinic app and use **Reports → Email to my account**. If
   delivery fails, verify the function deployment, both Supabase secrets, the
   verified sender, and the function logs in the Supabase Dashboard.

Keep the Resend key only in Supabase function secrets. The email button is
available only to a signed-in account with an email, and reports are sent only
after the user requests them.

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
