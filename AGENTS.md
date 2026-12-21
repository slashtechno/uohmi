# uohmi

Personal tab tracker: send itemized tabs to people who owe you money, track payments, or keep private memos. Single admin. How it fits together: [docs/architecture.md](docs/architecture.md). Ideas for soon: [ROADMAP.md](ROADMAP.md) (keep it short; read its header).

## Commands

```bash
bun dev              # Next.js on :3000. With GSDB_URL unset it uses .data/ and writes emails there
bun run check        # tsc + eslint + bun test. Run before committing
bun run migrate      # dry run: what the gsdb sheet needs to match src/lib/db/schema.ts (--apply to do it)
./gen-test-receipt.py -o /tmp/r.png   # a receipt image for trying the parser (--tip 20)
```

## Rules

- **Modes.** `Tab.mode` is `onmi` (default tone), `uohmi` (pointed tone) or `memo` (private, never notifies). All copy and accent colors come from `src/lib/branding.ts`. Don't hardcode brand strings or colors elsewhere. The one notification gate is `emailPayer`/`pushAdmin` in `src/lib/notify.ts`. Don't add sends that bypass it.
- **Auth is per entry point.** The proxy alone isn't enough, because a server action can be posted to any path. Wrap admin actions in `adminAction`, admin route handlers in `adminRoute` (`src/lib/action.ts`), and payer actions in `publicAction`. `src/test/auth-structure.test.ts` fails if you forget.
- **Business rules live in `src/lib/tabs.ts`** (what's allowed is in `tab-rules.ts`). Actions in `src/app/**/actions.ts` only validate input with zod and call into it. The data layer is `src/lib/db/`.
- **Schema changes:** edit `TABLES` (and `COLUMN_TYPES` for numbers and booleans) and the row parser in `src/lib/db/schema.ts`, then `bun run migrate`. Until then gsdb rejects writes to the new column. Read several tables through `readMany`: gsdb's read budget is shared by every app.
- **Files never pass through a function body** (Vercel's 4.5 MB cap). The browser PUTs to a presigned `uploads/` key. See "Uploads" in the architecture doc.
- **Don't test against live services.** `.env` may point at the real sheet, Resend and ntfy. For local runs, use `GSDB_URL=local RESEND_API_KEY= NTFY_TOPIC= bun dev`.
- Emails: polite, properly cased subjects that won't trip spam filters (`SUBJECTS` in `notify.ts`).
