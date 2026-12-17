# Donate API

The existing GitHub Pages Donate interface remains at `/donate/`. This Cloudflare Worker replaces the unavailable Manus Donate backend while preserving the current page contract:

- `POST /api/donate/orders` with `{ "amount": 1000, "displayName": "..." }` returns `{ "reference": "NTN..." }`.
- `GET /api/donate/orders/{reference}` returns `{ "status": "pending|paid|expired" }`.
- `POST /webhook/sepay` accepts authenticated incoming-transfer webhooks and marks an order paid only when account, amount, reference, pending state, and expiry all match.

## Live deployment and verification

- Worker: `lichcap-donate-api`
- Public API base: `https://lichcap-donate-api.phaivan6593.workers.dev`
- Health: `GET /health`
- D1: `donate-orders` (APAC), binding `DB`
- Allowed browser origins: `https://lichcap2.cv`, `https://www.lichcap2.cv`, and `https://729719.github.io`

The Worker is deployed and the existing frontend config points to it. Live checks passed for `/health`, the allowed-origin CORS preflight, order creation, status polling, an authenticated simulated SePay incoming-transfer webhook, duplicate webhook delivery, and the resulting `paid` status. The disposable order and webhook transaction used for testing were deleted afterward. No real payment was sent.

The D1 schema is in `migrations/0001_initial.sql`. For future code or schema deployments from a trusted environment with Cloudflare credentials:

```sh
npx wrangler d1 migrations apply donate-orders --remote
npx wrangler deploy
```

`donate/donate-config.js` contains only the public API base URL. The SePay API key is stored as a Cloudflare Worker secret named `SEPAY_API_KEY`; it is not included in this repository.

## SePay webhook configuration (one manual step remains)

In the SePay dashboard, create/configure a webhook for incoming bank transfers to the existing MB Bank receiving account. Use:

```text
https://lichcap-donate-api.phaivan6593.workers.dev/webhook/sepay
```

Set JSON request format and API Key authentication. Use the private key delivered separately; if SePay asks for a header, it must be `Authorization: Apikey <key>`. Optionally filter the transfer reference/content on prefix `NTN`, and enable retries for non-2xx responses. Use SePay's **Send test** feature before relying on live transfers; a test event without a matching open order is acknowledged but never marks an order paid.

The current UI's MoMo method is retained and remains non-automatic: SePay confirms matching bank transfers only. The payment destination was not changed.
