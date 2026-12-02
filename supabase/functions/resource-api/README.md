# Resource API deployment

The browser no longer connects directly to the resource tables. Deploy this Edge Function and configure its secrets before applying `002_lock_down_direct_data_access.sql`.

## Configure server secrets

Create `supabase/functions/resource-api/.env` locally. Keep real passwords and secrets out of Git.

```env
APP_USERS_JSON='[{"username":"rizalpdrrmo","password":"<existing-password>","role":"admin","agency":"PDRRMO"},{"username":"PDRRMO Admin","password":"<existing-password>","role":"admin","agency":"PDRRMO"},{"username":"antipolo","password":"<existing-password>","role":"lgu","agency":"ANTIPOLO"},{"username":"angono","password":"<existing-password>","role":"lgu","agency":"ANGONO"},{"username":"baras","password":"<existing-password>","role":"lgu","agency":"BARAS"},{"username":"binangonan","password":"<existing-password>","role":"lgu","agency":"BINANGONAN"},{"username":"cainta","password":"<existing-password>","role":"lgu","agency":"CAINTA"},{"username":"cardona","password":"<existing-password>","role":"lgu","agency":"CARDONA"},{"username":"jalajala","password":"<existing-password>","role":"lgu","agency":"JALAJALA"},{"username":"morong","password":"<existing-password>","role":"lgu","agency":"MORONG"},{"username":"montalban","password":"<existing-password>","role":"lgu","agency":"RODRIGUEZ"},{"username":"pililla","password":"<existing-password>","role":"lgu","agency":"PILILLA"},{"username":"sanmateo","password":"<existing-password>","role":"lgu","agency":"SAN_MATEO"},{"username":"tanay","password":"<existing-password>","role":"lgu","agency":"TANAY"},{"username":"taytay","password":"<existing-password>","role":"lgu","agency":"TAYTAY"},{"username":"teresa","password":"<existing-password>","role":"lgu","agency":"TERESA"}]'
APP_SESSION_SECRET=<random-secret-at-least-32-characters>
```

Replace each password placeholder with the matching existing password. Add every account to `APP_USERS_JSON`; `montalban` uses agency code `RODRIGUEZ`. Set `role` to `admin` or `lgu`, and `agency` to its exact code from `src/types.ts`. The browser does not contain these credentials.

The Viewer button intentionally has no password. It can read all records through this Edge Function, so all resource data is public to anyone who can reach the app or API. Viewer requests cannot write.

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to deployed Supabase Edge Functions. Never add the service-role key to frontend environment variables.

## Deploy in safe order

1. Link the Supabase CLI to the existing project.
2. Set function secrets from the local file: `supabase secrets set --env-file supabase/functions/resource-api/.env`.
3. Deploy the function: `supabase functions deploy resource-api`.
4. Deploy the frontend. Confirm admin login, LGU scoping, and Viewer read-only access.
5. Apply `supabase/migrations/002_lock_down_direct_data_access.sql` in the Supabase SQL Editor or with `supabase db push`.
6. Confirm direct table requests using the anon key cannot read or write, and confirm the Edge Function still works.

The migration removes direct table policies and grants. If the function or secrets are not ready, the app cannot access resource data after the migration.

Existing passwords were previously included in frontend code and published bundles. Moving them server-side prevents future exposure but does not revoke copies already obtained.
