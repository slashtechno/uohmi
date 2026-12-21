note: this is something I built for personal use with  (a lot of) AI. the code is not great and probably has quite a few issues, but if you want to use it, be my guest

# uohmi  
A sarcastic, informal invoicing app for when your friends said they'll pay you back for something  

- **Invoices** in two tones: `onu` (they offered to cover it) or `uohmi` (you fronted it). Each payer gets a link to see the tab, view receipts and report a payment.
- **Memos** for tracking expenses privately. Nobody is notified, and you can send one as an invoice later.
- **Receipts**: drop in photos or PDFs, and items are read out of them by an AI model. Receipts already on a tab are flagged.
- **Sign-in** with a password plus an authenticator app, or a passkey.

## Running it

```bash
bun install
cp .env.example .env    # set ADMIN_PASSWORD and SESSION_SECRET; the rest is optional locally
bun dev                 # http://localhost:3000
```

With `GSDB_URL` unset, data lives in `.data/` and emails are written there instead of sent. For production you need a [gsdb](https://github.com/slashtechno/gsdb) instance, Resend, and (optionally) an AI Gateway key and an ntfy topic. Run `bun run migrate --apply` against the sheet before deploying a schema change.

## Docs

- [docs/architecture.md](docs/architecture.md): data model, storage, uploads, auth, notifications
- [AGENTS.md](AGENTS.md): conventions and commands, for people and coding agents
- [.env.example](.env.example): every setting
