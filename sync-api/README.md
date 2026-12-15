# Shared trip ledger API

Node 22+ with no external dependencies. Serves authenticated state, long polling and idempotent ledger operations. Different records merge independently; stale edits and overpayments are rejected. A failed cloud write is never acknowledged as saved.

Run `npm test` for API, concurrency, encryption, persistence failure and independent-client tests. Run `npm start` after providing every required environment variable:

- `SYNC_AUTH_TOKEN`: shared room bearer credential, included only in the password-encrypted frontend.
- `STORAGE_ENCRYPTION_KEY`: 32-byte AES-GCM encryption key, hex encoded; server-side only.
- `STORAGE_READ_URL`, `STORAGE_WRITE_URL`: private Make storage gateway endpoints.
- `STORAGE_HOOK_TOKEN`: gateway credential, server-side only.
- `PORT`: supplied by hosting provider; defaults to 10000.

Production refuses to start without durable storage. The Make gateway reads and writes a private encrypted Drive file. Its write flow must run sequentially and compare the incoming `base` against the current file before replacing it, and acknowledge receipt asynchronously. The API polls the read gateway until the exact encrypted snapshot is durably visible before acknowledging the client. No Drive account credentials or storage URLs are shipped to the browser.

The frontend adapter is `../sync-client.js`; its credentials and endpoint remain placeholders in source. The deployed app includes the configured adapter inside its encrypted payload. Existing local records are preserved for an explicit merge; offline changes and conflict drafts remain on the originating device until acknowledged or resolved.
