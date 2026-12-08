# n8n-nodes-send21

An [n8n](https://n8n.io/) community node for [send21](https://send21.io/): crypto pay links and API for people and AI agents.

send21 is non-custodial software that prepares payment instructions, payment drafts and pay links, for BTC (on-chain and over Lightning), USDC, USDT, EURC, SOL and ETH. A workflow creates them through the REST API; a person signs and sends the payment from their own wallet. send21 never holds keys or funds, never signs and never broadcasts.

**Agent proposes, human signs.** No API key can move funds.

[Installation](#installation) · [Operations](#operations) · [Credentials](#credentials) · [Webhooks](#webhooks) · [Workflow templates](#workflow-templates) · [Compatibility](#compatibility)

## Installation

This package is not on npm yet (publishing is a follow-up; it needs 2FA on the npm account). Until then, install it on a self-hosted n8n from this repository.

```sh
# in your n8n custom extensions directory, or as a dependency of your n8n install
npm install github:send21io/n8n-nodes-send21
```

Or, from the n8n UI once the package is published: Settings → Community nodes → Install `n8n-nodes-send21`. See the [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/).

Then add a **send21** credential with a scoped API key from https://send21.io/api-keys (paste the key only, like `s21_...`, without the word `Bearer`).

Testnet: https://send21.io/demo is a testnet demo and needs no account. Account API keys use the live networks. A draft or pay link moves no money until a person pays it, so a small live draft to your own address is a safe integration test; cancel it when you are done.

## Operations

### send21 (action)

| Resource | Operation | API |
| --- | --- | --- |
| Payment Request | Create | `POST /api/v1/payment-requests` |
| Draft | Create | `POST /api/v1/drafts` |
| Draft | Get | `GET /api/v1/drafts/{id}` |
| Draft | Get Status | `GET /api/v1/drafts/{id}/status` |

Create calls send an `Idempotency-Key` header. A retry with the same key returns the original object; a reused key with a different amount, currency or address is refused with 422.

A payment request is a fiat-priced **pay link**. The node adds `payLink` (`https://send21.io` plus `payPath`) on the output. Share that link or QR with the payer. New send21 accounts only accept receiving addresses the owner approved (passkey or authenticator code); otherwise the request fails with 422 `address_not_approved`.

A **draft** prepares a payment to a receiver. Nothing moves until a person signs and sends it from their own wallet. Status values are `AwaitingPayment`, `Seen`, `Confirmed`, `Expired` and `Cancelled`. Once confirmed, `confirmedAt` is set once and never changes.

`expiryHours` is 1 to 720 (default 24) and never moves after create.

Prefer the trigger over polling `Get Status`. Rate limit: 300 requests per minute per key.

**Amounts and payment reference.** send21 adds a small random tail to every on-chain amount (under one cent on tokens, SOL and ETH, and at most 999 satoshis on Bitcoin: 50 USDC becomes for example 50.004317 USDC). The draft output has `amountSats` (with the tail) and `amountTailBaseUnits`. Tell the payer to pay the amount shown on the pay page, never a rounded amount. Why: https://send21.io/docs/currencies#why-odd-amount

On Solana, and for USDC, USDT and EURC on Ethereum, Base, Arbitrum and Polygon, the draft output also has `paymentReference` (`value`, `method`, `calldata` on EVM chains, `note`). A payer or agent that pays the draft itself sends `amountSats` exactly, with `paymentReference.calldata` as the transaction data to `tokenAddress` on EVM chains, or the reference added to the transfer on Solana, signed and sent from its own wallet. A transfer without the reference counts by its exact amount only if it lands 15 seconds or more after the payment was created.

**Rate limit and 429.** A 429 is "try later": 300 requests per minute per key, and at most 100 payments an hour to one receiving address. The node stops with a "send21 rate limit (429): try later" error. Turn on "Continue on fail" or add a wait before you retry; do not loop at once.

### send21 Trigger (webhook)

Registers a public HTTPS endpoint with `POST /api/v1/webhooks` when you activate the workflow, and removes it when you deactivate. It verifies **`X-Send21-Signature-V2`**:

```
t=<unix seconds>,v1=<hex HMAC-SHA256 of "<timestamp>.<delivery id>.<raw body>">
```

Deliveries older than 5 minutes are refused. A missing or wrong header gets HTTP 401. The signing secret is returned once on registration and stored in the workflow; it never belongs in a node parameter or a repo.

Select the events you want. A useful default is `draft.confirmed`, `draft.amount_mismatch`, `payment_request.expired` and `draft.expired`.

`draft.amount_mismatch` is not a payment: a transfer within 10% of the billed amount waits until you decide: accept it (`POST /api/v1/drafts/{id}/accept-received`) or decline it (`POST /api/v1/drafts/{id}/reject-received`). On a draft with a `paymentReference`, a different amount that does not carry the reference cannot be accepted: `accept-received` answers 409 and `amountMismatch.acceptBlocked` (read it with `Draft` > `Get`) says why. Decline it instead. A short payment cannot always be accepted with one click. The money is already in the receiving wallet; send21 never holds funds, so a refund is manual. With a `shortfallPolicy`, small shortfalls are accepted automatically only when the transfer carries the draft's `paymentReference` (so never on Bitcoin or native ETH, which have none); overpayments always wait for a person.

Deliveries can arrive out of order and are retried up to 8 times. The output includes `deliveryId` (`X-Send21-Delivery`); skip an id you already handled and key records on `draftId` and `orderId`.

Webhook guide: https://send21.io/docs/webhooks

## Credentials

Create a key at https://send21.io/api-keys. Pick only the scopes you need:

| Scope | Allows |
| --- | --- |
| `drafts:read` | Read drafts, payment requests, status and rates |
| `drafts:write` | Create, cancel and re-quote drafts and payment requests |
| `webhooks:manage` | Register and delete webhook endpoints (needed by the trigger) |

The credential test calls `GET /api/v1/account/status`. No key can move funds.

## Workflow templates

Importable JSON in [`workflows/`](workflows/):

1. [`invoice-pay-link-confirmed.json`](workflows/invoice-pay-link-confirmed.json) — fill in an invoice, create a pay link, send the link to the payer, and on a verified `draft.confirmed` mark the order paid (mismatches go to a review path).
2. [`draft-payout-confirmed.json`](workflows/draft-payout-confirmed.json) — create a payout draft and record it when a person has signed and the payment is confirmed.

After import, select your send21 credential on the send21 nodes, replace the placeholder receiving address with one you have approved, and activate the workflow so the trigger can register its HTTPS URL.

## Compatibility

Built with the official n8n community node starter (`@n8n/node-cli`, n8n Nodes API v1). Self-hosted n8n is required until the package is on npm. The trigger needs a public HTTPS URL; n8n Cloud or a tunnel in front of a local instance both work. Private or internal callback URLs are refused by send21.

## Supported currencies and networks

- BTC on Bitcoin, on-chain, or over Lightning to the receiver's own Lightning address.
- USDC on Solana, Ethereum, Base, Arbitrum and Polygon (native USDC on Arbitrum and Polygon, not USDC.e).
- USDT on Solana and Ethereum.
- EURC on Solana, Ethereum and Base.
- SOL on Solana; ETH on Ethereum, Base and Arbitrum.
- Prices in 161 fiat currencies.

Full reference: https://send21.io/swagger and https://send21.io/llms.txt

## Development

```sh
npm install
npm run lint
npm run build
npm test
```

`npm run dev` starts n8n with this node loaded. Do not publish this package to npm from a laptop; when publishing is unblocked it should go through GitHub Actions with provenance, as n8n requires for verified community nodes.

## License

MIT. Questions: info@send21.io
