# RETP Local Lab Manager

The lab manager provides a repeatable local lifecycle for Ubuntu development. It starts the existing PostgreSQL container, starts Anvil when needed, deploys the pinned ERC-3643 workspace, bootstraps the synthetic ONCHAINID/KYC issuer, and starts the NestJS API with the addresses from the freshly generated manifest.

## One-time setup

Requirements:
- Docker Engine and the existing RETP PostgreSQL container `retp-postgres`.
- Foundry (`anvil`, `cast`, `forge`), `jq`, `curl`, Node.js/npm.
- ERC-3643 submodule and Foundry/npm dependencies installed as documented in `apps/contracts/README.md`.
- API dependencies installed in `apps/api` and an existing `apps/api/.env` with `DATABASE_URL`.
- Web dependencies installed in `apps/web` (`npm install`).

Create the local secret file:

```bash
cp scripts/config/retp-lab.env.example scripts/config/retp-lab.env
```

Edit `scripts/config/retp-lab.env` and place three **disposable Anvil private keys** in it:
- account 0: deployer / registry agent;
- account 1: synthetic investor wallet;
- account 2: synthetic KYC issuer signer.

The three accounts must be distinct. The file is git-ignored. Do not put production keys or real investor keys in this file. Anvil starts with its deterministic development mnemonic by default, so the same local account keys can be reused across clean local chain restarts.

## Daily workflow

From the repository root:

```bash
./scripts/retp-lab up
```

The command:
1. starts the existing PostgreSQL container without recreating or deleting its volume;
2. starts Anvil on `127.0.0.1:8545` with chain ID 31337 if no RPC is already listening;
3. compiles and deploys the official ERC-3643 contracts if no live deployment is present;
4. configures Identity Registry, claim topic 1, trusted issuer and synthetic investor ONCHAINID on a fresh chain;
5. verifies token-to-registry/compliance bindings and the investor's `isVerified` state;
6. generates the Prisma client and applies the lab schema (using committed migrations when available, otherwise non-destructive `prisma db push` without `--accept-data-loss`);
7. starts NestJS with `RETP_TOKEN_ADDRESS` taken from the new deployment manifest, overriding stale inherited blockchain variables;
8. checks that the API reports the same token address;
9. starts the React web application at `http://127.0.0.1:5173`.

If Anvil and a valid deployment are already running, the command preserves that chain and does not run the one-time bootstrap twice.

## Other commands

```bash
./scripts/retp-lab status
./scripts/retp-lab logs
./scripts/retp-lab down
./scripts/retp-lab reset-chain
```

- `down` stops the manager's web, API and Anvil processes and stops the PostgreSQL container. It does not remove the PostgreSQL container or volume.
- `reset-chain` stops the managed API and Anvil, removes the old local deployment manifest, creates a fresh Anvil chain, redeploys ERC-3643, reruns the synthetic identity bootstrap and restarts the API. PostgreSQL data is preserved.
- `logs` displays the latest local Anvil/API/web log tails. Full logs and PID files live under `/tmp/retp-lab`.

## Safety and operational boundaries

- This manager is for local development only. It is not a production deployment orchestrator.
- Anvil's deterministic accounts and the synthetic KYC issuer are public test credentials. Never reuse them outside a disposable local chain.
- The manager never removes Docker volumes and never runs `docker compose down -v`.
- A running Anvil RPC is not reset by `up`; use `reset-chain` for an intentional clean chain.
- If an unmanaged API already occupies port 3000, `up` fails rather than silently accepting a process with stale environment variables.
- The API remains read-only for blockchain operations. No private key is passed to NestJS. The browser communicates with NestJS through the Vite `/api` development proxy and never connects directly to the Anvil RPC.
- The first version does not mint investor tokens and does not change legal/corporate records.
- PostgreSQL container startup assumes the infrastructure baseline has already created `retp-postgres`. If it does not exist, the command stops with an explicit instruction; it will not silently create a second database.

## Troubleshooting

```bash
./scripts/retp-lab logs
docker logs retp-postgres
./scripts/retp-lab status
```

If the local Anvil process was started manually and is not managed by the script, `up` will use it and will not redeploy into a non-empty chain. Use `reset-chain` only when you intend to discard that disposable chain state.
