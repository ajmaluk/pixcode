# Supabase (PixCode)

Project `pixcode` — ref `aatqoxfmwnvkgkzjnchx`, region `ap-northeast-1`, Postgres 17.

This directory is the source of truth for the database. The live project is a mirror of these
migrations; changes go through a new timestamped file here first, then `supabase db push`.

## Layout

| Path                     | Purpose                                                 |
| ------------------------ | ------------------------------------------------------- |
| `config.toml`            | Local stack config (ports, auth URLs, signup rules)     |
| `migrations/*.sql`       | Schema, RLS policies, triggers, storage buckets         |
| `email-templates/*.html` | Branded auth emails, pasted into Auth → Email Templates |

## What is provisioned

- `public.profiles` — one row per `auth.users` row, created by the `on_auth_user_created`
  trigger. RLS is enabled and forced; a user can only read and write their own row.
- `public.pixcode_set_updated_at()` — keeps `profiles.updated_at` current on update.
- Storage bucket `avatars` — public read, 5 MB limit, PNG/JPEG/WebP, writes restricted to
  `<user-id>/...` paths through storage RLS policies.

## Commands

```bash
npx supabase login            # browser token, once per machine
npx supabase link --project-ref aatqoxfmwnvkgkzjnchx
npx supabase db push          # apply supabase/migrations to the live project
npx supabase gen types typescript --linked > packages/web/src/types/database.ts
```

Local stack (Docker required): `npx supabase start`, then `npx supabase db reset`.

## Applying a change without the CLI

The Management API runs SQL with a personal access token (`sbp_...`):

```bash
curl -X POST https://api.supabase.com/v1/projects/aatqoxfmwnvkgkzjnchx/database/query \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d "$(jq -Rs '{query: .}' supabase/migrations/<file>.sql)"
```

## Auth settings that live in the dashboard

- Site URL: `https://pixcode.uthakkan.in`
- Redirect allow list: `https://pixcode.uthakkan.in/**`, `https://pixcode-site.pages.dev/**`,
  `http://localhost:5173/**`, `http://localhost:4173/**`, `pixcode://auth-callback`
- Email confirmation is on (`mailer_autoconfirm = false`).
- Branded email templates require a custom SMTP provider: Supabase refuses template edits on
  the free tier with the default mailer. Add Resend/Brevo SMTP credentials first, then paste
  the files from `email-templates/` into Auth → Email Templates.

## Client keys

| Variable                    | Where            | Value                                                |
| --------------------------- | ---------------- | ---------------------------------------------------- |
| `VITE_SUPABASE_URL`         | web build        | `https://aatqoxfmwnvkgkzjnchx.supabase.co`           |
| `VITE_SUPABASE_ANON_KEY`    | web build        | publishable key `sb_publishable_...` (public)        |
| `SUPABASE_URL`              | server / scripts | same URL                                             |
| `SUPABASE_SERVICE_ROLE_KEY` | server only      | secret key `sb_secret_...` — never in client bundles |

Real values live in the gitignored `.env.local`; `.env.example` only lists placeholder names.
