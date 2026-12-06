# BOUNCER

Don't trust the transaction. Verify the rules.

BOUNCER is a reusable on-chain transaction policy engine for Gno applications. Users define security rules before sensitive operations execute. An integrated application asks BOUNCER for authorization, BOUNCER evaluates the proposed action against the user's policies in the realm, and the application executes only on ALLOW or after a fully approved request is consumed.

## Judge quickstart, 30 seconds

Most guardrail entries protect one AI agent wallet. BOUNCER is a general policy engine any Gno application can integrate, with multi approval, emergency pause and audit history. Two live integrations prove it: Protected Vault and Tip Jar.

- Demo video: https://youtu.be/LPsuqT-UvQg
- Live console: https://edgeman1.github.io/bouncer/
- Live BOUNCER realm: https://onyx.testnets.gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncer
- Live proof: 50 GNOT vault policy, 10 GNOT allowed and executed, 200 GNOT blocked. Tip Jar: 2 GNOT tip allowed under 5 GNOT policy, 9 GNOT tip blocked.
- Tests: 18 of 18 Gno tests pass, plus Tip Jar test. Run ./scripts/test.sh

BOUNCER does not intercept transactions by itself. Only applications that explicitly integrate and enforce BOUNCER authorization are protected.

## What is built

- Policy realm with per-owner policies: maximum amount, rolling window spending limit, maximum actions per window, approved recipients, blocklisted recipients, trusted target realms, account and policy emergency pause, and multi-approval above a threshold.
- Authorization engine returning ALLOW, BLOCK, or REQUIRE_APPROVAL with reasons, passed policy IDs, and failed policy IDs.
- Replay protection. A request is identified by owner, target realm, and request ID. Reuse is blocked.
- Approval flow with distinct approvers, duplicate approval rejection, owner self-approval rejection, rejection, cancellation, and seven day expiry.
- Protected Vault reference realm. Deposits credit a ledger. Transfers authorize, debit, pay, and confirm execution in one transaction. High-risk transfers lock funds until approvals complete. Blocked transfers move nothing.
- Audit records in both realms, plus events for decisions, approvals, expiry, pause changes, deposits, and execution.
- Static web console with landing page, dashboard, policy management, simulator, vault, activity, approval center, settings, and documentation views. It reads real realm JSON over RPC and shows unavailable states instead of invented values.
- Branding assets, threat model, integration guide, demo script, and submission notes in `assets/` and `docs/`.

## Realms

- BOUNCER: `gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncer`
- Protected Vault: `gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncervault`

Status: live on the Onyx testnet. BOUNCER realm: https://onyx.testnets.gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncer Protected Vault: https://onyx.testnets.gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncervault Verified live on 6 Dec 2026: policy pol-1 caps vault transfers at 50 GNOT, a 10 GNOT transfer was allowed and executed, a 200 GNOT transfer was blocked by pol-1.

Console: https://edgeman1.github.io/bouncer/ Demo video: docs/demo-video/bouncer-demo.mp4 Signing route verified live on Onyx with gnokey calls for policy creation, deposit, allowed transfer and blocked transfer. The console also prepares Adena wallet calls and copyable gnokey commands. Adena signing itself was not live tested in this environment, so it is not claimed as verified.

Second integration example: Tip Jar at https://onyx.testnets.gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/tipjar Source in examples/tipjar. Verified live: 2 GNOT tip allowed under a 5 GNOT tip policy, 9 GNOT tip blocked by BOUNCER.

The address namespace belongs to the deployer. A fork must change both `gnomod.toml` files and the vault import before deploying under another address.

## Run the tests

Requirements: Gno toolchain v1.8.0 with `gno` on PATH and `GNOROOT` pointing at the Gno source tree.

```sh
./scripts/test.sh
```

This formats check, lints, and tests both realms. Current suite: 18 tests covering policy CRUD, unauthorized changes, allow and block rules, window limits, emergency pause, multi-approval, duplicate approvals, rejection, expiry, replay, invalid inputs, vault deposit, atomic execution, blocked transfers moving nothing, approval locking, cancellation, and sync unlock.

## Run locally

Start a local dev chain with both realms:

```sh
gnodev local ./realm/bouncer ./realm/vault
```

Serve the console:

```sh
cd web && python3 -m http.server 8899 --bind 127.0.0.1
```

Open `http://127.0.0.1:8899/index.html`, then set RPC to `http://127.0.0.1:26657`, chain ID to `dev`, and a read owner address in Settings. The default config targets Onyx testnet.

Local demo verified on 6 Dec 2026: 50 GNOT policy created, 600 GNOT deposited, 10 GNOT transfer allowed and executed, 500 GNOT transfer blocked by the maximum amount rule, emergency pause blocked another transfer, audit history recorded all three decisions, vault balance 590 GNOT after the allowed transfer.

## Deploy to Onyx testnet

Deployment is a signed transaction and is not run by default.

```sh
./scripts/deploy-testnet.sh <gnokey-key-name>
```

The script checks balance, runs format, lint, and tests, then deploys BOUNCER first and the Protected Vault second. The key must exist in gnokey and hold Onyx testnet funds from https://faucet.gno.land. Chain ID `onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443`.

Gas note from local runs: an allowed vault transfer used about 31.7M gas. The console defaults to 60M gas wanted and 100000 ugnot fee.

## Integrate

A protected application crosses into BOUNCER before executing:

```go
result := bouncer.AuthorizeAndReserve(cross(cur), requestID, owner, "vault.transfer", recipient, amountUgnot, "context")
```

Parse the returned JSON decision. Execute only on ALLOW, then call `MarkExecuted` in the same transaction. On REQUIRE_APPROVAL, lock the assets, collect approvals through `ApproveRequest`, then call `ConsumeApproved` and execute in the same transaction. On BLOCK, move nothing. Full interface, policy examples, error handling, and security assumptions are in `docs/INTEGRATION.md`. Architecture is in `docs/ARCHITECTURE.md`. Threat model is in `docs/THREAT_MODEL.md`.

## Security model in short

- Policy owner and caller target are derived from the realm call chain, never trusted from arguments.
- A code realm can act for an owner only when an active applicable policy explicitly trusts that realm path. Default is BLOCK.
- Approval and rejection require direct user calls from configured approvers.
- Usage is reserved only for allowed or consumed approved requests. Blocked and pending requests consume no allowance.
- `MarkExecuted` requires the same block height as the reservation and rechecks pause and trust.
- `ConsumeApproved` rechecks expiry, pause, trust, hard rules, exact fields, and usage before execution.
- No deployer administrator exists.

Known limits are documented in `docs/ARCHITECTURE.md` and `docs/THREAT_MODEL.md`. The main one: BOUNCER protects only applications that integrate and enforce it, and a trusted application can still misbehave inside the authority a user gave it.

## Layout

- `realm/bouncer/` policy, authorization, approval, audit realm and tests
- `realm/vault/` Protected Vault reference integration and tests
- `web/` static console, no build step, no CDN dependencies
- `assets/` logo, icons, banner, architecture diagram
- `docs/` architecture, integration, threat model, demo, submission, screenshots
- `scripts/` test and testnet deploy scripts

## License

MIT. See `LICENSE`.
