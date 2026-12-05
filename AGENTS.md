# uohmi

Personal invoice tracker — send itemized tabs to people who owe you money, track payments, and confirm when they've paid.

## Stack

- **Next.js 16** (App Router, Turbopack) — pages in `src/app/`, proxy middleware at `src/proxy.ts`
- **GSDB** — Google Sheets as a database via a self-hosted REST proxy (`GSDB_URL`). Tables: `Tabs`, `Items`, `Payments`. Schema is managed in `src/lib/db.ts`.
- **Resend** — transactional email (`src/lib/email.ts`, templates in `src/emails/`)
- **ntfy.sh** — push notifications to admin (`src/lib/notify.ts`)
- **Vercel AI Gateway / Ollama** — receipt parsing (`src/lib/ai-receipt.ts`)
- **Vercel Blob** (optional) — file storage via GSDB files API (`src/lib/db.ts` `uploadFile`)

## Auth

Single-admin. `ADMIN_PASSWORD` to log in; session cookie value compared to `SESSION_SECRET` in `src/proxy.ts`. Public routes: `/login`, `/pay/*`, `/api/public/*`, `/api/auth/login`, `/api/payments` (exact — payer POST). Payers load receipts via `/api/public/tabs/<token>/files/<key>`, authorized by the pay token (rotating the link revokes them); `/api/files/*` is admin-only.

## Key conventions

- Two invoicing tones — `uohmi` (pointed, opt-in) and `defraymi` (default, low-key) — set per-tab via `Tab.mode`. All copy and accent colors for both live in `src/lib/branding.ts` (`getBrand(mode)`); nothing brand-related should be hardcoded elsewhere. Colors apply via a `data-mode="uohmi"|"defraymi"` attribute scoping CSS custom properties (`globals.css`), so components just use the existing `text-accent`/`bg-accent` classes — no per-mode branching needed outside the email template (which needs literal hex, since email clients don't support CSS vars).
- GSDB schema changes: use `DELETE /schema/{column}` to remove a column (calls `deleteDimension`, physically shifts columns, avoids header drift). Use `POST /schema/{column}` to add, `PUT /schema/{column}` to rename. `PUT /schema` is a full-replace that deletes removed columns and their data. Note: `getRows` fills missing cells with `row[j] ?? null`, but only for cells past a column's actual index — a newly-added trailing column can turn an older column's previously-omitted trailing cells into literal empty strings once something is written after them, so treat blank string and `null` as equally "unset" when coercing row data (see `coerceTab` in `src/lib/db.ts`).
- Server actions in `src/app/invoices/[id]/page.tsx` must call `redirect()` after mutations or the server component won't re-render.
- `AddExpenseForm` is a client component (`src/components/AddExpenseForm.tsx`) — it supports both manual entry and receipt parsing. Parsing never sends file bytes through a function (Vercel caps bodies at 4.5 MB): the browser PUTs the file to a presigned `staging/<nanoid>.<ext>` key (`POST /api/receipts/uploads`), then `POST /api/receipts/parse {key}` reads it from storage and deletes it. Abandoned `staging/` files (>1h old) are swept on the next upload and also appear in the dashboard orphaned-files list; deleting an invoice deletes its attachment files. Attachments live under `receipts/<tabId>-…` and are uploaded the same direct way (`src/lib/upload-receipt.ts`).

## Dev

```bash
bun dev        # starts Next.js on :3000
```

Generate a test receipt for the AI parser:
```bash
./gen-test-receipt.py          # → test-receipt.png
./gen-test-receipt.py --tip 20
```

## Env vars

See `.env.example`. Required: `GSDB_URL`, `GSDB_APP_ID`, `GSDB_API_KEY`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`. Optional: `NEXT_PUBLIC_APP_URL` (auto-detected from `VERCEL_PROJECT_PRODUCTION_URL`/`VERCEL_URL` on Vercel; defaults to `http://localhost:3000` locally), `NTFY_TOPIC`, `AI_GATEWAY_API_KEY` (or `OPENAI_BASE_URL`).
