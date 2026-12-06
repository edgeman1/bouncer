# BOUNCER architecture

BOUNCER is a reusable transaction policy engine for Gno applications. It does not intercept transactions by itself. A protected application must call BOUNCER, obey the decision, and execute only when the decision allows it.

## Realms

The project uses two realms.

1. `bouncer` stores policies, evaluates proposed actions, tracks approvals, reserves usage, and records audit history.
2. `vault` is the reference integration. It holds user deposits in a ledger, asks BOUNCER before every transfer, and moves coins only after an allowed or fully approved decision.

Keeping the policy registry, authorization engine, approvals, and audit log in one realm avoids split state and makes each decision atomic. A separate audit realm would add cross-realm failure modes without adding security.

Local and intended testnet package paths:

- `gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncer`
- `gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncervault`

The address namespace belongs to the deployer. A fork must change both `gnomod.toml` files and the vault import before deploying under another address.

## Trust model

- Policy administration requires a direct user call. The policy owner is derived from `cur.Previous().Address()`, never from an owner argument.
- Authorization derives the target realm from `cur.Previous().PkgPath()`. An integrated realm cannot claim to be another realm.
- A code realm may request authorization for an owner only when an active applicable policy explicitly trusts that realm path.
- The integrated realm must authenticate the user and bind the request to the correct owner and assets. BOUNCER cannot know that a trusted application acted honestly for its user.
- Direct user authorization is bound to the caller. The target is recorded as `direct`.
- Approval and rejection require direct user calls from configured approvers. The owner cannot approve their own request.
- No deployer administrator exists. The deployer cannot change another user's policies, pause another account, approve requests, or move vault funds.

## Policy semantics

Each policy belongs to one owner and may be scoped by target realm path and action type. Empty scope fields match any target or action, but a code realm still needs explicit trust in the policy.

Rules:

- Maximum amount per action.
- Spending limit inside a rolling window.
- Maximum actions inside the same window.
- Approved recipient allowlist. A non-empty list means only listed recipients pass.
- Blocked recipient denylist. A blocklist match always blocks.
- Trusted target realm paths.
- Emergency pause at account level and policy level.
- Approval threshold, required approval count, and approver list.

All active applicable policies are evaluated. A hard failure in any applicable policy blocks the request. If no applicable policy trusts the caller, the default decision is BLOCK.

Usage is reserved only for ALLOW decisions and for approved requests at consumption time. Blocked and pending requests do not consume spending or action allowance.

## Request lifecycle

Request identity is the tuple of owner, caller target path, and request ID. Reusing that tuple is rejected as a replay, including after a blocked decision.

States:

- `BLOCKED`: a hard rule failed.
- `ALLOWED`: authorization succeeded and usage was reserved. The protected application must execute and call `MarkExecuted` in the same transaction.
- `PENDING_APPROVAL`: hard rules passed, but the approval threshold was exceeded.
- `APPROVED`: enough distinct approvers approved. Funds have not moved yet.
- `REJECTED`: an authorized approver rejected the request.
- `EXECUTED`: the protected application confirmed execution, or an approved request was consumed for execution.
- `EXPIRED`: a pending or approved request passed its expiry.
- `CANCELLED`: the owner or target realm cancelled a pending, approved, or reserved request before execution.

Pending approvals expire after seven days. `MarkExecuted` requires the same block height as the reservation and rechecks emergency pause and policy trust. This supports the intended same-transaction flow and prevents stale reservations from being treated as fresh authorization in a later block.

## Atomic vault flow

For an immediate transfer, one transaction does all of the following:

1. The vault authenticates the user and checks the user's available ledger balance.
2. The vault calls `AuthorizeAndReserve` by crossing into BOUNCER.
3. On ALLOW, the vault debits the ledger, sends ugnot with the realm banker, and calls `MarkExecuted`.
4. Any panic reverts the whole transaction, including the reservation, ledger debit, and coin movement.

For a high-risk transfer:

1. BOUNCER returns REQUIRE_APPROVAL.
2. The vault moves the amount from available balance to a locked pending transfer.
3. Approvers call BOUNCER directly. Duplicate and unauthorized approvals are rejected.
4. After approval, anyone may call the vault execution function because the owner, recipient, and amount are fixed.
5. The vault calls `ConsumeApproved`, which rechecks current emergency state, policy trust, hard rules, expiry, exact request fields, and usage limits before marking the request executed.
6. The vault sends the coins in the same transaction. A failure reverts consumption and payment together.

## Public API

Amounts are int64 ugnot. Lists are comma-separated strings because realm call arguments are transported as strings.

BOUNCER crossing functions:

```go
CreatePolicy(cur realm, name, description, targetPath, actionType string, maxAmountUgnot, windowLimitUgnot, windowSeconds, maxActions int64, approvedRecipientsCSV, blockedRecipientsCSV, trustedTargetsCSV string, approvalThresholdUgnot, requiredApprovals int64, approversCSV string) string
UpdatePolicy(cur realm, policyID, name, description, targetPath, actionType string, maxAmountUgnot, windowLimitUgnot, windowSeconds, maxActions int64, approvedRecipientsCSV, blockedRecipientsCSV, trustedTargetsCSV string, approvalThresholdUgnot, requiredApprovals int64, approversCSV string) string
SetPolicyActive(cur realm, policyID string, active bool) string
SetPolicyEmergencyPause(cur realm, policyID string, paused bool) string
DeletePolicy(cur realm, policyID string) string
SetEmergencyPause(cur realm, paused bool) string
AuthorizeAndReserve(cur realm, requestID string, owner address, actionType string, recipient address, amountUgnot int64, context string) string
ApproveRequest(cur realm, owner address, targetPath, requestID string) string
RejectRequest(cur realm, owner address, targetPath, requestID string) string
ConsumeApproved(cur realm, requestID string, owner address, actionType string, recipient address, amountUgnot int64) string
MarkExecuted(cur realm, requestID string, owner address) string
CancelAuthorization(cur realm, requestID string, owner address) string
ExpireRequest(cur realm, owner address, targetPath, requestID string) string
```

BOUNCER read functions:

```go
EvaluateJSON(owner address, targetPath, actionType string, recipient address, amountUgnot int64) string
PoliciesJSON(owner address) string
PolicyJSON(policyID string) string
AccountJSON(owner address) string
RequestsJSON(owner address, limit int64) string
RequestJSON(owner address, targetPath, requestID string) string
StatsJSON() string
IsEmergencyPaused(owner address) bool
Render(path string) string
```

Protected Vault crossing functions:

```go
Deposit(cur realm) string
RequestTransfer(cur realm, requestID string, recipient address, amountUgnot int64) string
ExecuteApproved(cur realm, owner address, requestID string) string
CancelPending(cur realm, requestID string) string
SyncPending(cur realm, owner address, requestID string) string
```

Protected Vault read functions:

```go
BalanceJSON(owner address) string
PendingJSON(owner address) string
HistoryJSON(owner address, limit int64) string
StatsJSON() string
Render(path string) string
```

## Frontend data flow

The frontend is static HTML, CSS, and JavaScript. It reads realm JSON through the Gno RPC `abci_query` endpoint with path `vm/qeval_json`. It never invents balances, policies, activity, or statistics. If the realm is not deployed or RPC fails, it shows an explicit unavailable state.

Wallet support has two routes:

- Adena injected provider for account, network, and contract calls when available.
- GnoConnect metadata and gnoweb action links as a supported fallback.

The frontend also shows the equivalent `gnokey` command for each write action. It never asks for a seed phrase or private key.

## Known limits

- BOUNCER protects only applications that integrate and enforce it.
- A trusted application can still misbehave inside the authority a user gave it. Users should trust only realm paths they have reviewed.
- Authorization does not move assets. The protected application remains responsible for execution.
- The vault ledger credits deposits made through `Deposit`. Coins sent directly to the vault realm address are not credited to any user.
- Audit records contain block height and timestamp. A realm cannot know its own transaction hash, so the frontend shows a hash only when a wallet or RPC response provides one.
