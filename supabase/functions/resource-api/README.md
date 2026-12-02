# Resource API deployment

The browser no longer connects directly to the resource tables. Deploy this Edge Function and configure its secrets before applying `002_lock_down_direct_data_access.sql`.

## Configure server secrets

Create `supabase/functions/resource-api/.env` locally. Keep real passwords and secrets out of Git.

```env
APP_USERS_JSON=<account-records-with-PBKDF2-salts-and-hashes>
APP_SESSION_SECRET=<random-secret-at-least-32-characters>
```

The local `.env` file contains all provisioned usernames and PBKDF2-SHA256 password hashes. Add or change account records there; use `role` `admin` or `lgu`, and exact agency codes from `src/types.ts`. The browser does not contain credentials.

The Viewer button intentionally has no password. It can read all records through this Edge Function, so all resource data is public to anyone who can reach the app or API. Viewer requests cannot write.

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to deployed Supabase Edge Functions. Never add the service-role key to frontend environment variables.

## Deploy in safe order

1. Authenticate and link the Supabase CLI: `npx supabase login` then `npx supabase link --project-ref lfqsqqvyxxfrwyoyvcrj`.
2. Set function secrets from the local file: `npx supabase secrets set --env-file supabase/functions/resource-api/.env`.
3. Deploy the function: `npx supabase functions deploy resource-api`.
4. Deploy the frontend. Confirm admin login, LGU scoping, and Viewer read-only access.
5. Apply `supabase/migrations/002_lock_down_direct_data_access.sql` in the Supabase SQL Editor or with `npx supabase db push`.
6. Confirm direct table requests using the anon key cannot read or write, and confirm the Edge Function still works.

The migration removes direct table policies and grants. If the function or secrets are not ready, the app cannot access resource data after the migration.

Existing passwords were previously included in frontend code and published bundles. Moving them server-side prevents future exposure but does not revoke copies already obtained.
