# MESK store

MESK is an existing React/Vite storefront with a Node/Express API and Arabic RTL brand presentation. The project is being migrated from its legacy SQLite persistence layer to the existing Supabase project `mesk-store`.

## Local setup

Requirements: Node.js 22+ and Bun 1.4+.

```sh
bun install --frozen-lockfile
bun run dev
```

On PowerShell, copy the environment template with `Copy-Item .env.example .env` before starting the server.

Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY` in `.env`. The publishable key is public by design; RLS provides data authorization. Never place `SUPABASE_SECRET_KEY` in a `VITE_` variable or commit a real `.env` file.

The API exposes `GET /api/health/supabase` to check the configured public API connection. It returns `SUPABASE_NOT_CONFIGURED` when the project URL/key are missing and does not reveal credential values.

## Supabase schema

The migrations in `supabase/migrations` are for the existing project reference `nnyrxsixfkzavjacucka`. They have been applied to that project and contain no product, price, customer, or order seed data. They seed the 16 approved category names only. The SQL can be reviewed locally before any future application:

```sh
npx supabase@3 login
npx supabase@3 link --project-ref nnyrxsixfkzavjacucka
npx supabase@3 migration list
npx supabase@3 db push --dry-run
```

The current Supabase schema has RLS enabled on all 23 application tables. The initial super administrator must be provisioned through a trusted Supabase Dashboard/SQL process after creating the intended Auth user. Never add public administrator registration or assign roles from editable user metadata. Do not use a service/secret key in the browser.

Storage buckets are public-read for approved catalog imagery and require role-based authenticated writes. SVG uploads are disabled; the approved brand SVGs remain repository assets.

## Current integration boundary

When Supabase environment values are set, the storefront bootstrap, category, product, product-detail, and shipping-zone reads use Supabase. Requests for the remaining coupon, order, customer-auth, and admin mutation routes return HTTP 503 while this migration is incomplete, preventing the app from silently splitting transactions between SQLite and Supabase. With no Supabase configuration, legacy SQLite behavior remains available for local development.

This branch is not ready for production checkout. Messenger order creation, guest tracking, customer authentication, admin role sessions, inventory mutations, admin CRUD, and Storage upload wiring still need migration and end-to-end verification. Shipping zones and public store settings also need verified MESK-owned values entered before launch. Do not populate products or prices from the sample SQLite seed records.

## Checks

```sh
bun run lint
bun run test
bun run build
```

These checks cover static typing, the existing shared business-rule tests, and the Vite production build. They do not replace RLS isolation tests, checkout/payment workflow tests, or staging DAST.

## Deployment and free-plan notes

Deploy the Express server and built Vite assets together because the app uses `/api` routes and server-side sessions. Configure the environment values in the hosting provider's secret store. Keep the Supabase project on its current Free plan; review database, Storage, egress, function, and Auth usage in the dashboard. Free projects can pause after inactivity; check the current dashboard documentation before launch. Keep an external database export and Storage object inventory for recovery; this project has not configured automated backups.

Use the `feature/mesk-supabase-integration` branch for changes. The repository owner still needs to configure main-branch protection in GitHub settings; workflow files alone do not enable branch protection.
