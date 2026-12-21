<!--
Keep this file short: a terse list of ideas worth doing soon. It is NOT a backlog, changelog or history.
Delete an item when it ships or stops being wanted (git log remembers). No dates, no status, no "done" section.
-->

# Roadmap

- **Inbound endpoint.** One authenticated `POST` (secret per source) that turns outside events into calls to `src/lib/tabs.ts`. Each source is a small parser, so new ones don't touch the core:
  - Apple Shortcut on an incoming Zelle SMS: record the payment on the matching tab (suggest, never auto-confirm a wrong tab).
  - Mail filter forwarding Zelle/Venmo/bank emails: same as above.
  - Forwarded receipts and order confirmations (Resend inbound to a secret address, not trusting `From`): create a memo or add items via the receipt parser.
- **Foreign receipts.** Convert to USD when parsed, at the ECB rate for the receipt date, keeping the original in the description, e.g. "Dinner (€42.00 at 1.08)". Tabs stay USD.
- **HEIC.** Check whether iOS Safari already sends JPEG; if not, accept and convert HEIC uploads.
