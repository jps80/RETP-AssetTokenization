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
