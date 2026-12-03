# MESK Technical Architecture Report

**Inspection date:** 2026-12-03 (Africa/Cairo)  
**Repository inspected:** [hamzawy-s/-mesk](https://github.com/hamzawy-s/-mesk), default branch `main`  
**Inspected commit:** `6496a5cce4788a35f3276d05ba024c7e58a4712e`  
**Supabase project:** `mesk-store` (`nnyrxsixfkzavjacucka`)

## Scope and evidence

The GitHub repository was accessible and its complete recursive tree was inspected (60 files, not truncated). The project manifest, lockfile, environment example, app/server entry points, database and authentication modules, route definitions, storefront/admin pages, shared rules/types, and existing tests were reviewed. GitHub Actions/deployment workflow files are not present in the tree.

The Supabase project was checked before any application or database changes. It is `ACTIVE_HEALTHY`, in `eu-central-1`, on PostgreSQL 17.12. The `public` schema has no tables, and the migration list is empty. No Supabase schema or project settings were changed during this inspection.

The provided `D:\mesk` directory is not a Git checkout (`git status` reports that it is outside a repository). It contains a mixture of repository files and local-only files. Comparing Git blob hashes against the inspected `main` tree found 2 missing tracked files (`.env.example`, `.gitignore`), 2 tracked file differences (`server.ts`, `server/db.ts`), 1 untracked README, 3 local SQLite database/WAL files, and 2 untracked uploaded images. These local-only database and upload files were left untouched. The report describes GitHub `main` as the repository baseline and calls out the workspace drift so the two are not conflated.

## Architecture inventory

| Area | Finding |
|---|---|
| Frontend | React 19 with TypeScript and Vite; single-page application. |
| Backend | Custom Node.js/Express 4 server in TypeScript, launched with `tsx`; it hosts Vite middleware in development and serves `dist` in production. |
| Language/build | TypeScript; Vite with the React and Tailwind CSS v4 plugins. `bun.lock` is the checked-in lockfile. |
| Database | Embedded SQLite through Node's `node:sqlite` `DatabaseSync`; default file is `data/mesk.db`. Startup creates the schema and seeds initial catalog/settings data. SQLite uses WAL, a busy timeout, and foreign keys. This is not a hosted or multi-instance database architecture. |
| Authentication | Custom customer and administrator accounts/sessions in SQLite. Password hashing uses Node `scrypt`; opaque session tokens are stored as HMAC hashes. Admin authorization checks role and permission on backend middleware. No Supabase Auth integration exists. |
| Routes | Express API under `/api`; React routing is defined in `src/App.tsx`. Server also serves `/robots.txt` and `/sitemap.xml`. |
| Reusable UI | Shared storefront shell, logo, arch and crystal-glass brand components, product cards, context/provider, and page-level storefront/admin components. |
| Environment | `.env.example` documents Gemini, app URL, optional session secret, first-admin bootstrap passcode, and SQLite path. No Supabase URL/key variables are present in the repository version. `.gitignore` exists on GitHub but is missing from this workspace. |
| Integrations | Express security middleware (`helmet`), `express-rate-limit`, `multer` image uploads, Gemini SDK dependency, and a Messenger URL workflow. The Gemini dependency/key appears unrelated to the storefront integration reviewed. No Supabase SDK or deployment/CI integration is present. |

## Existing product behavior

The application already contains a branded Arabic/RTL Mesk storefront and admin console. Shared components and brand assets include the Mesk wordmark, floral artwork, architectural product framing, and crystal-glass separators.

The API includes public storefront bootstrap, category and product reads, shipping zones, coupon validation, newsletter and reviews; customer registration/login/logout/profile/password reset; order create/track/success; and protected admin endpoints for analytics, products, inventory, categories, orders/status/notes, payment confirmation, customers, shipping, content, reviews, discounts, users, settings, audit logs, exports, and uploads.

Checkout creates an order through the API, then provides the configured Messenger URL and order message. The admin payment-confirm endpoint is permission-gated in the existing custom backend. Catalog/cart state includes local browser persistence for cart and wishlist. These behaviors currently use the SQLite-backed API; they are not connected to Supabase.

## Existing database entities

The repository schema defines SQLite tables for `admins`, `customers`, `sessions`, `password_resets`, `categories`, `products`, `product_variants`, `product_images`, `shipping_zones`, `orders`, `order_items`, `order_status_history`, `payments`, `inventory_movements`, `reviews`, `banners`, `announcements`, `site_settings`, `notifications`, `audit_logs`, `discounts`, and `newsletter_subscribers`. This is an existing equivalent data model that must be mapped before designing Supabase tables; blindly creating every table in the original request would duplicate concepts and could omit SQLite-specific behavior or data migration needs.

## Routes and source map

- App and route composition: `src/App.tsx`, `src/main.tsx`
- Storefront shell/context/catalog/product/checkout/tracking: `src/context/MeskContext.tsx`, `src/pages/storefront/`, `src/components/StorefrontLayout.tsx`
- Admin authentication and operations: `src/pages/admin/`
- Express server and API: `server.ts`, `server/routes.ts`
- SQLite schema and seed behavior: `server/db.ts`
- Session/authentication middleware: `server/auth.ts`
- Shared domain types and order/permission/price rules: `src/shared/types.ts`, `src/shared/rules.ts`
- Existing unit test file: `src/shared/rules.test.ts`

## Initial integration and delivery implications

1. Supabase integration will be a migration from the current SQLite-backed API, not the addition of a second competing persistence path. The data model and server-side ownership boundaries need to be mapped first.
2. The checked-in dependency set does not include `@supabase/supabase-js`; the current `.env.example` needs Supabase public configuration placeholders and server-only credentials must remain server-side.
3. No SQL migrations, RLS policies, storage buckets, Supabase Auth usage, CI workflows, or deployment instructions are present in GitHub `main`.
4. The workspace has no Git metadata and does not exactly match GitHub `main`. Source changes should be made in a real checkout on `feature/mesk-supabase-integration`; preserve the local database/uploads unless explicitly migrated and verified.
5. This is an architecture discovery report only. No application source, Supabase schema, project plan, or remote repository content was modified during the inspection.

## Status

Repository access and architecture discovery are complete. Supabase's current project state has been verified as healthy and empty for application tables/migrations. Functional integration, security verification, dependency scans, staging tests, and deployment readiness have not yet been performed.
