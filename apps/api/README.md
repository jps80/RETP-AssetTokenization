# RETP API — I-01

NestJS + Prisma implementation of the first executable Capital Management slice.

## Implemented

- PostgreSQL persistence through Prisma.
- `GET /api/health`.
- `POST /api/spvs`: atomically creates a Spanish SL laboratory SPV, its capital structure, one ordinary capital class and an initial capital event.
- `GET /api/spvs` and `GET /api/spvs/:id`.
- DTO validation and duplicate SPV-code handling.
- Unit tests for the creation transaction and positive nominal value.

## Domain boundaries

This endpoint records a **laboratory configuration**. It does not create or certify a real Spanish company, prove corporate formalities, register shareholders, accept subscriptions, or authorize token minting. `legallyCreatedUnits` is an input representing the units already created by the simulated corporate act; later iterations will replace direct operator input with explicit evidence and Corporate Registry workflows.

A Spanish SL's participations are not securities represented by this database or by ERC-3643. This API is an educational operational model only.

## Run locally

Requirements: Node.js 20+, npm, and the PostgreSQL service from the RETP infrastructure bootstrap.

1. Copy `.env.example` to `.env` and adjust the PostgreSQL credentials/host.
2. From this directory:

```bash
npm install
npm run prisma:generate
npm run prisma:migrate -- --name init_capital_core
npm run build
npm test
npm run start:dev
```

The API listens on port 3000 by default.

## Create the first SPV

```bash
curl -X POST http://localhost:3000/api/spvs \
  -H 'Content-Type: application/json' \
  -d '{
    "code": "RETP001",
    "name": "RETP Laboratory SPV",
    "jurisdiction": "ES",
    "legalForm": "SL",
    "capitalClassCode": "ORDINARY",
    "capitalClassName": "Participaciones ordinarias",
    "nominalValue": "50.00",
    "legallyCreatedUnits": "14000"
  }'
```

Then inspect it:

```bash
curl http://localhost:3000/api/spvs
curl http://localhost:3000/api/health
```

## Important implementation notes

- Money is Prisma Decimal, never JavaScript floating point.
- Participation units are PostgreSQL BIGINT / Prisma BigInt.
- The API serializes BigInt fields as strings in JSON; do not coerce them to JS Number.
- SPV, capital structure, class and initial capital event are committed in one database transaction.
- This slice deliberately does not yet expose subscription, allocation, Corporate Registry or blockchain endpoints.


## Blockchain read adapter — I-04 (initial slice)

The API includes a **read-only** adapter for the local ERC-3643 deployment. It uses viem's public client and does not load a private key, create a wallet client, sign transactions, or submit state-changing calls.

Configure the RPC endpoint and token address in `.env`:

```bash
BLOCKCHAIN_RPC_URL="http://127.0.0.1:8545"
BLOCKCHAIN_CHAIN_ID=31337
RETP_TOKEN_ADDRESS="0x..."
```

You can obtain the token address from the Foundry deployment manifest:

```bash
jq -r '.token' ../contracts/deployments/anvil-31337.json
```

Read endpoints:

- `GET /api/blockchain/status`: checks RPC connectivity, actual chain ID and current block.
- `GET /api/blockchain/token`: reads token name, symbol, decimals, total supply, pause state, Identity Registry and Compliance addresses.

The token endpoint rejects an unexpected chain ID and requires a configured token address. BigInt values are serialized as decimal strings by the existing API interceptor.

This is an infrastructure observability slice, not an issuance capability. Transaction signing, identity registration, claim issuance and minting remain out of scope until the separate Signing Service and authorization workflow are implemented.


## Identity and compliance — I-05 initial slice

The Prisma schema now defines the operational persistence baseline for:
- `Investor`: synthetic investor reference and lifecycle status; no personal identity data.
- `Wallet`: investor association, chain ID, address and lifecycle status.
- `OnchainIdentity`: ONCHAINID contract address, chain and lifecycle status.
- `Claim`: claim topic, issuer address, optional claim identifier, validity window and lifecycle status.

Apply the schema change in the local development database from this directory:

```bash
npm run prisma:generate
npm run prisma:migrate -- --name add_identity_compliance
npm run build
npm test
```

The existing read-only blockchain adapter also exposes:

- `GET /api/blockchain/identity/:walletAddress`: reads the wallet's ONCHAINID address and `isVerified` result from the Identity Registry currently bound to the configured token.

The eligibility endpoint pins its reads to one block and checks the configured chain ID. It reports the on-chain state; it does not infer eligibility from PostgreSQL.

### Deliberate I-05 boundary

This is the first persistence and read-side slice, not the complete identity lifecycle. It does not yet deploy ONCHAINID contracts, sign or issue claims, register identities, or mutate Trusted Issuers / Claim Topics registries. Those state-changing operations must be routed through the isolated Signing Service and policy controls in I-06. Do not put an Anvil private key in the NestJS API to bypass that boundary.

Claim rows are operational metadata only. A row marked `ISSUED` is not cryptographic proof that a claim exists or is valid on-chain; eligibility remains the Identity Registry's `isVerified` result.
