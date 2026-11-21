# AGENTS.md

pnpm workspace for a Vietnamese sales/POS app: React 19 + TypeScript + Vite in `web/`, Supabase Postgres migrations, RPCs and Edge Functions in `supabase/`. Docs are in Vietnamese (`web/README.md`, `PROGRESS.md`, `ARCHITECTURE.md`); update them when behavior changes.
*Tham khảo chi tiết toàn bộ phân tích cơ sở dữ liệu, RPC, Edge Functions và cấu trúc màn hình tại `ARCHITECTURE.md` để không cần phân tích lại mỗi session.*

## Commands

Run from the repo root:

```powershell
pnpm install
pnpm dev                  # Vite dev server for web/
pnpm build                # tsc -b && vite build -> web/dist; this is the only TS typecheck
pnpm lint                 # oxlint (web/); not type-aware
```

## Supabase environment preference

- This project uses Supabase Cloud. For database checks, use the configured Cloud project; do not start or test a local Supabase stack (`supabase start`, `db reset`, or `test db`) unless the user explicitly asks.
- Do not apply migrations or deploy changes to Cloud without explicit user approval. If Cloud access is unavailable, inspect the repository and report the limitation rather than falling back to local Supabase.

Supabase (local stack must be running):

```powershell
supabase start
supabase db reset --local        # reapply all migrations from scratch; CI uses this
supabase test db --local supabase/tests/sales_mvp.sql
supabase functions serve         # second terminal, serves all functions
```

- No JavaScript test runner exists. The pgTAP file `supabase/tests/sales_mvp.sql` is the validation path for business logic.
- Reset the DB before re-running the SQL test: it inserts fixed UUID rows, so a second run fails on primary keys. The file declares `plan(47)`; bump that count when adding assertions.
- Edge Function typecheck is separate from `pnpm build`:
  `deno check --config supabase/functions/<name>/deno.json supabase/functions/<name>/index.ts`
  for `create-order`, `manage-operations`, `manage-members`, and `storefront`. CI checks only the first three, so check `storefront` manually.
- Bootstrap the first owner (interactive TTY only; prompts for the service-role key, and for a password if the account does not exist):
  `pnpm --filter web seed:admin -- admin@example.com` (add `--store-code <code>` if more than one active store).

## Architecture

- `web/src/App.tsx` composes auth, store/warehouse selection, permission-gated screens and domain hooks. There is no router: screens are state-driven, and only `window.location.pathname` (`/shop`, `/shop/...`) selects the public storefront.
- `web/src/hooks/useStoreData.ts` is the main TanStack Query aggregation point (products, balances, orders, customers, ledger, report, recommendations). Most hooks follow this query/invalidate pattern. UI caps: 250 orders, 500 customers, 100 ledger rows.
- Reads go through the Supabase Data API with RLS. Sensitive writes go through Edge Functions that validate input and call transactional RPCs. Do not write orders, payments or inventory tables directly from the browser.
- `web/src/lib/supabase.ts` uses only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. `lib/database.types.ts` is hand-maintained (not CLI-generated); add RPC return types there when the web app calls a new RPC directly.
- Order lifecycle: `draft` → `pending_confirmation` (online orders reserve stock) → `confirmed` → `fulfilled` (deducts stock) or `cancelled` (releases reservations). POS orders are confirmed immediately.

## Edge Functions

- All four use `withSupabase` from `@supabase/server` (`supabase/functions/*/deno.json`). `create-order`, `manage-operations` and `manage-members` use `auth: "user"`; `storefront` uses `auth: "none"` (`verify_jwt = false` in `supabase/config.toml`) and reads the Bearer token manually for checkout.
- `ctx.supabaseAdmin` bypasses RLS, so each function re-checks `store_memberships` (role/permissions) before calling RPCs. Derive the actor from `ctx.userClaims?.id`, never from the request body.
- Parse request JSON as `unknown`, validate shape/ranges, return `{ error }` payloads, and map Postgres codes (`42501` → 403, `22023`/`23503`/`23514`/`23505` → 400/409) instead of leaking DB messages.

## Repository-specific gotchas

- Permissions/roles are duplicated in four places; keep them in sync when adding one: `web/src/lib/permissions.ts`, `public.role_permission_preset` (migration `20261103000000`), `supabase/functions/manage-members/index.ts`, and `web/scripts/create-admin.mjs`.
- Products and variants are global (no `store_id`); transactions are per store. The storefront always uses the first active store and its first active warehouse, so do not assume per-store catalogs.
- Browser permission checks are UX only. Authorization must exist in RLS/RPC/Edge Functions; owner is granted every permission implicitly.
- Add schema/RPC changes as a new timestamped migration (`supabase migration new <name>`); never edit migrations already applied to hosted. Review `supabase db push --dry-run` before any hosted push.
- Lint is oxlint (`web/.oxlintrc.json`); Deno tooling is scoped to `supabase/functions` in `.vscode/settings.json`.
- Deploying Supabase means pushing migrations and deploying all four functions (`create-order`, `manage-operations`, `manage-members`, `storefront`). `web/README.md` omits `storefront` in one command list, but the storefront needs it.
- Vercel builds from the repo root, outputs `web/dist`, and rewrites all paths to `index.html`; keep that SPA rewrite when touching `vercel.json`.
- Keep `web/.env.local` out of Git and never put service-role/secret keys in `VITE_*`. Restart `pnpm dev` after changing env vars.
- CI (`.github/workflows/supabase-deploy.yml`) only validates build, lint, Deno checks and the SQL test; hosted deployment happens via the Supabase GitHub integration on `main`.
- `.github/copilot-instructions.md` has useful rules, but its scope statement is stale: this repo does include an online storefront at `/shop`. Trust the code and `PROGRESS.md` over that line.
