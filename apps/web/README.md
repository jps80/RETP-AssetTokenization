# RETP Web Application

React + TypeScript frontend for the RETP local laboratory.

## Run locally

Start the backend and local infrastructure first:

```bash
./scripts/retp-lab up
```

Then, in a second terminal from the repository root:

```bash
cd apps/web
npm install
npm run dev
```

Open http://127.0.0.1:5173.

Vite proxies `/api/*` requests to the NestJS API at `http://127.0.0.1:3000`. No browser-side blockchain RPC connection or private key is used.

## UI-01 scope

- Application shell and domain navigation.
- Operational overview using the existing SPV and blockchain read endpoints.
- SPV list and initial SPV creation flow.
- Infrastructure connectivity and ERC-3643 token snapshot.
- Explicit unavailable / not-yet-implemented states for domains that do not yet have complete application workflows.

The create-SPV form persists an operational SPV, one capital class and an initial capital event through the existing API. It does not establish legal ownership, update the corporate shareholder register or mint tokens.


## UI-02 scope — Investor Management

- Create and list synthetic investor references.
- Associate an EVM wallet and chain ID with an investor; associations remain PENDING.
- Read wallet registration and verification from the configured ERC-3643 Identity Registry.
- Display persisted ONCHAINID and claim metadata separately from live on-chain eligibility.

No personal data is collected. Wallet association does not prove wallet control. No blockchain write, claim issuance, identity deployment or KYC decision is performed by this UI.


## Capital Management workspace

The Capital Management page is connected to the NestJS API and PostgreSQL. It lists capital events, records investor subscription requests, creates draft allocations, approves allocations subject to event capacity, and validates a capital event after all subscriptions have allocations and no draft allocation remains.

The workspace is an operational laboratory workflow only. It does not create legal shareholder rights, replace Spanish corporate records, execute payments or mint ERC-3643 tokens.
