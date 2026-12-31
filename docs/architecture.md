# Architecture

uohmi is a Next.js App Router app with one admin (you) and any number of payers, who only ever see `/pay/<token>`.

```
src/
  app/(admin)/      dashboard, /tabs/new, /tabs/[id]; layout checks the session
  app/(public)/     /login, /pay/[token]
  app/api/          uploads, receipt parsing, file serving (see "Uploads")
  lib/tabs.ts       business operations: create, close, merge, payments, ...
  lib/tab-rules.ts  what each tab allows (capabilities) and its status badge
  lib/db/           schema, repository, gsdb and local drivers
  lib/notify.ts     email (Resend + react-email) and push (ntfy); the memo gate
  lib/branding.ts   every tone's copy and accent color
  components/       ui/ primitives (Radix-based), items editor, receipts
```

## Data model

Seven tables (`src/lib/db/schema.ts`). Every row is parsed with zod on read, and blank, null and missing cells all mean "unset".

| Table | Columns | Notes |
|---|---|---|
| Tabs | id, token, recipientName, recipientEmail, status, mode, notes, createdAt, closedAt, title, deletedAt, lastRemindedAt | `token` is the pay link; rotating it revokes the old link |
| Items | id, tabId, description, amountCents, createdAt, date | `date`: the purchase day, for items read from a receipt |
| Payments | id, tabId, amountCents, method, confirmed, senderNote, createdAt | payer claims start unconfirmed; admin-recorded ones are confirmed |
| Files | id, tabId, key, name, createdAt, sha256, purchasedOn, totalCents | one row per attached receipt; the rest is for duplicate checks |
| Housekeeping | id, lastRunAt | when each background task last ran (see Housekeeping) |
| Credentials | id, kind, name, secret, publicKey, counter, transports, createdAt, lastUsedAt | sign-in factors (see Auth) |
| Throttles | id, key, at | one row per rate-limited event (`login`: a failed sign-in); appended, never updated |

Rows come back in insertion order, which is the order things happened. Nothing sorts by timestamp.

**Status** is `OPEN` → `CLOSED` → `PAID`, or `FORGIVEN` from either live state. A closed tab whose balance reaches zero becomes `PAID` automatically. An open (running) tab that's paid up stays open, because more items may come. The pay link of a `PAID` or `FORGIVEN` tab keeps showing the full invoice and its receipts, without the payment form.

**Mode** is `onu` (default tone), `uohmi` (pointed tone) or `memo`. A memo is private: it has no pay link (`getTabByToken` returns nothing for it), never emails or pushes, and doesn't need a recipient. "Send as invoice" converts it. Legacy values `defraymi`/`spotmi`/`onmi` read as `onu`.

**Deleting** sets `deletedAt`: the tab disappears everywhere (dashboard, totals, merge targets, its pay link) but keeps its rows and files, and the toast offers Undo. Deleting a live invoice can also email the payer that it's cancelled; then there's no Undo, since the email can't be taken back. Deleted tabs are purged after 30 days.

## Storage drivers

`getDriver()` picks one:

- **gsdb** (`lib/db/gsdb.ts`): a self-hosted REST proxy over Google Sheets ([API](https://github.com/slashtechno/gsdb/blob/main/docs/api.md)). Every app on it shares 60 Sheets reads and 60 writes a minute, so pages read their tables in one `POST /query` (`readMany`). PATCH and DELETE by filter affect every matching row, which merge and cascade-delete rely on. Inserts are upserts keyed on `id`, so retrying a 502 can't duplicate a row. A write to a column the sheet lacks fails with `unknown_columns`: run the migration.
- **local** (`lib/db/local.ts`): JSON in `.data/db.json` and files in `.data/files/`, served by `/api/dev-storage`. Used when `GSDB_URL` is unset or `local`; refuses to run in production. Tests use it too.

`bun run migrate` (`scripts/migrate.ts`) brings a gsdb sheet in line with `TABLES` and `COLUMN_TYPES`. It's a dry run unless `--apply`, and only adds tables and columns or sets column types. `--rename-tone` rewrites legacy mode values. `--drop-legacy` removes the old `Tabs.receiptFileKeys` column once every key is in Files.

## Uploads

Vercel caps function bodies at 4.5 MB, so file bytes never pass through a function:

1. The browser asks `POST /api/uploads` for a presigned URL to `uploads/<nanoid>.<ext>` and PUTs the file there.
2. To read items, it sends `POST /api/receipts/parse {key}`. The server reads the file from storage and asks the model (`lib/receipt-parser.ts`). Total mismatches are retried once and otherwise returned as warnings.
3. Attaching inserts a Files row with that same key. One upload serves both reading and attaching.

**Duplicates.** The browser hashes each file (SHA-256) before uploading. A receipt that's read is checked against every attached one by hash, or by purchase date and exact total, and a match becomes a warning with its items. A file that's only attached is checked by hash when it's uploaded. Duplicates are a warning, never a refusal.

An upload with no Files row after a day is deleted by housekeeping. Older `receipts/` keys without a row are listed on the dashboard for manual deletion. Purging a deleted tab deletes its files.

Admins load files through `/api/files/<key>`. Payers load them through `/api/public/tabs/<token>/files/<key>`, which only serves keys attached to that tab.

## Housekeeping

There's no scheduler. `lib/housekeeping.ts` lists background tasks (purge deleted tabs, sweep abandoned uploads, clear old sign-in failures), each with an interval. The proxy calls `runDueTasks()` on every request, signed in or not, in `waitUntil`, so it runs after the response and never delays it (and never at build time, as a layout's `after()` would). Each server instance reads the Housekeeping table at most hourly, and records a task's start before running it. Tasks find their own work from the data, so running one late or twice is harmless. To add one, add an entry to `TASKS`.

## Auth

Sign-in rules are in `lib/sign-in.ts`:

- **Password** (`ADMIN_PASSWORD`), plus a 6-digit code once an authenticator app is set up (TOTP, `otpauth`).
- **Passkey** alone (`@simplewebauthn`). It already proves you have the device and are present. Passkeys are bound to the production host (or localhost), so they don't work on preview deployments.
- Ten wrong passwords or codes in 15 minutes lock password sign-in, with half a second's delay after each. Each failure is a row appended to Throttles, so every server instance sees it, and each instance checks guesses one at a time. Across instances a concurrent burst can overshoot by a few (gsdb has no atomic increment). Housekeeping clears the rows after a day.
- Passkeys skip the lockout: they can't be guessed, and a lockout anyone can trigger shouldn't keep the owner out.
- Every password attempt costs a gsdb read, and a failure a write, from the budget all apps share. A bot hammering `/login` spends that budget; the Vercel firewall is the place to rate-limit by IP if that ever happens.
- A TOTP code works once: the credential's `counter` holds the last accepted time step.

Both are managed on `/security`, which also explains recovery. Adding or removing one needs a sign-in from the last 15 minutes (like GitHub's sudo mode), so a stolen session can't plant its own passkey. Turning TOTP off needs a current code or a passkey, so a stolen session alone can't; the passkey is the way out when the app is lost. Each factor is a row in Credentials, so deleting the `totp` row in the sheet is the last resort (no recovery codes: the database is the owner's own recovery).

The session cookie is `session.<sign-in time>` signed with `SESSION_SECRET`, valid for 30 days. It's checked without a database read. Rotating the secret signs everyone out. A passkey challenge is stateless: a sealed purpose, time and nonce, valid for five minutes, so pages fetch one before the click (browsers only open the passkey prompt directly on a click, not after a round trip). `src/proxy.ts` redirects signed-out requests to `/login`, except `/login`, `/pay/*` and `/api/public/*`. Because server actions can be posted to any URL, each admin action and route also checks the session itself (`adminAction`/`adminRoute` in `lib/action.ts`).

## Notifications

`lib/notify.ts` is the only place that sends anything. `emailPayer(event, tab)` returns `skipped` for memos and for tabs without an email address. Outside production with no `RESEND_API_KEY`, it writes the HTML to `.data/emails/` instead. A failed email never fails the action: the toast says the email didn't send. `pushAdmin` sends ntfy pushes when a payer opens their link or reports a payment, and also skips memos.
