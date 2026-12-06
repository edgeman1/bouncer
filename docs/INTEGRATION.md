# BOUNCER integration guide

BOUNCER is a reusable on-chain transaction policy engine for Gno applications. A protected application asks BOUNCER to evaluate a proposed action, then executes only when BOUNCER allows it or after a fully approved request is consumed.

BOUNCER does not intercept transactions by itself. If your application does not call BOUNCER and enforce the decision, BOUNCER does not protect that application.

This guide follows [ARCHITECTURE.md](ARCHITECTURE.md). Realm paths below are the local and intended testnet paths from that document. Verify the deployed path for the exact network and version you integrate with before trusting it in a policy or shipping code. No deployment is claimed in this guide.

## Realm paths

```text
gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncer
gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncervault
```

The address namespace belongs to the deployer. A fork must change both `gnomod.toml` files and the vault import before deploying under another address.

There are two realms:

1. `bouncer` stores policies, evaluates proposed actions, tracks approvals, reserves usage, and records audit history.
2. `vault` is the reference integration. It holds user deposits in a ledger, asks BOUNCER before every transfer, and moves coins only after an allowed or fully approved decision.

## Concepts

### Owner

The policy owner is the user whose rules apply. Policy administration requires a direct user call, and the owner is derived from `cur.Previous().Address()`, never from an owner argument.

### Target realm

The target is the integrated application realm requesting authorization. BOUNCER derives it from `cur.Previous().PkgPath()`, so an integrated realm cannot claim to be another realm. Direct user authorization is bound to the caller and recorded with target `direct`.

### Trust

A code realm may request authorization for an owner only when an active applicable policy explicitly trusts that realm path. If no applicable policy trusts the caller, the default decision is BLOCK.

Trust is powerful. A trusted application must still authenticate the user and bind the request to the correct owner, recipient, amount, and action. BOUNCER cannot know that a trusted application acted honestly for its user.

### Policy scope

Each policy belongs to one owner and may be scoped by target realm path and action type. Empty scope fields match any target or action, but a code realm still needs explicit trust in the policy.

All active applicable policies are evaluated. A hard failure in any applicable policy blocks the request.

### Amounts and lists

Amounts are int64 ugnot. For reference, 1 GNOT equals 1,000,000 ugnot, so 50 GNOT equals 50,000,000 ugnot.

Address and realm path lists are comma-separated strings because realm call arguments are transported as strings.

## Authorization flow

### Immediate allow flow

Use this flow when no approval threshold is exceeded:

1. The protected application authenticates the user and validates its own state, such as available balance.
2. The application crosses into BOUNCER with `AuthorizeAndReserve`.
3. BOUNCER evaluates every active applicable policy.
4. On ALLOW, usage is reserved and the request enters the allowed state.
5. The application executes the exact authorized action in the same transaction.
6. The application calls `MarkExecuted` in the same transaction and same block height as the reservation.
7. Any panic reverts the whole transaction, including the reservation and the application state change.

Do not cache an ALLOW for a later transaction. Do not execute first and ask later.

### Block flow

On BLOCK, do not execute. Show the user the decision reason returned or recorded by the realm, and keep the request ID unique. Reusing the same owner, target path, and request ID tuple is rejected as replay, including after a blocked decision, so a retry needs a new request ID.

Blocked requests do not consume spending or action allowance.

### Approval flow

Use this flow for high-risk actions above a policy approval threshold:

1. BOUNCER returns REQUIRE_APPROVAL when hard rules pass but approval is required.
2. The protected application locks or escrows whatever must not move while pending. The vault moves the amount from available balance to a locked pending transfer.
3. Configured approvers call `ApproveRequest` directly. Duplicate approvals, unauthorized approvals, and owner self-approval are rejected.
4. An authorized approver may call `RejectRequest` instead.
5. After enough distinct approvals, the request is approved, but funds have not moved yet.
6. The application calls `ConsumeApproved` with the exact request fields. BOUNCER rechecks emergency state, policy trust, hard rules, expiry, exact fields, and usage limits before marking the request executed.
7. The application executes in the same transaction as consumption. A failure should revert consumption and execution together.

Pending approvals expire after seven days. Pending requests do not consume spending or action allowance. Usage for an approved request is reserved at consumption time.

### Cancellation and expiry

The owner or target realm can cancel a pending, approved, or reserved request before execution through `CancelAuthorization`. The vault also exposes `CancelPending` for its pending transfer state.

Expired pending or approved requests must not execute. Treat expiry as a terminal no-execute outcome and release any application lock through your own tested cancellation or expiry path.

## Exact realm interface

The signatures below are copied from the architecture specification.

### BOUNCER crossing functions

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

### BOUNCER read functions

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

`EvaluateJSON` is for read-only simulation and display. It does not reserve usage and does not authorize execution.

### Protected Vault crossing functions

```go
Deposit(cur realm) string
RequestTransfer(cur realm, requestID string, recipient address, amountUgnot int64) string
ExecuteApproved(cur realm, owner address, requestID string) string
CancelPending(cur realm, requestID string) string
SyncPending(cur realm, owner address, requestID string) string
```

### Protected Vault read functions

```go
BalanceJSON(owner address) string
PendingJSON(owner address) string
HistoryJSON(owner address, limit int64) string
StatsJSON() string
Render(path string) string
```

## Policy examples

The examples below describe policy intent and the fields that express it. They are configuration examples, not deployment records.

### Example 1: 50 GNOT maximum transfer

Intent: transfers through the vault may not exceed 50 GNOT per action.

Key fields:

| Field | Example value |
| --- | --- |
| `name` | `Vault transfer limit` |
| `description` | `Block vault transfers above 50 GNOT` |
| `targetPath` | `gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncervault` |
| `actionType` | `transfer` |
| `maxAmountUgnot` | `50000000` |
| `trustedTargetsCSV` | `gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncervault` |

Expected behavior, assuming every other applicable policy passes: a 10 GNOT transfer can be allowed, and a 500 GNOT transfer is blocked by the maximum amount rule.

### Example 2: approved recipients only

Intent: only two known recipient addresses may receive funds.

Key fields:

| Field | Example value |
| --- | --- |
| `approvedRecipientsCSV` | `<recipient-address-1>,<recipient-address-2>` |
| `blockedRecipientsCSV` | empty, unless a specific address must always block |

A non-empty approved list means only listed recipients pass. Replace the placeholders with real addresses verified by the policy owner. Never copy a recipient address from an untrusted message without verification.

### Example 3: blocklist plus daily window

Intent: one address is always blocked, total spending in a rolling window is capped, and the number of actions in that window is capped.

Key fields:

| Field | Example value |
| --- | --- |
| `blockedRecipientsCSV` | `<blocked-address>` |
| `windowLimitUgnot` | `100000000` for a 100 GNOT window limit |
| `windowSeconds` | `86400` for a one day window |
| `maxActions` | `10` |

A blocklist match always blocks, even if the amount is small and the recipient also appears elsewhere. Resolve contradictory lists in favor of BLOCK.

### Example 4: multi-approval for large transfers

Intent: transfers above 100 GNOT require two distinct approvers.

Key fields:

| Field | Example value |
| --- | --- |
| `approvalThresholdUgnot` | `100000000` |
| `requiredApprovals` | `2` |
| `approversCSV` | `<approver-address-1>,<approver-address-2>,<approver-address-3>` |

The owner cannot approve their own request. Approvers must call directly, duplicate approvals are rejected, and pending approvals expire after seven days.

### Example 5: emergency pause

Intent: stop new protected actions immediately.

Call `SetEmergencyPause` as the owner with `paused` set to true. New authorization requests are blocked while paused, and execution marking and approved consumption recheck emergency state. Set `paused` to false only when the owner is ready to resume.

Pause does not protect applications that do not integrate BOUNCER.

## Integration example

The fragment below is illustrative. It shows the BOUNCER call sequence inside a protected realm function. It is not a complete realm, it does not include your application balance checks or asset movement, and it must be adapted and tested against the exact deployed BOUNCER version before production use. In particular, verify the exact decision string encoding returned by that version and parse it fail-closed. Never treat an unknown return value as ALLOW.

```go
package myapp

import bouncer "gno.land/r/g1s3y0xyswj655qqk5x9hqdsdcs47m4e4ge332px/bouncer"

// Illustrative fragment only. Add your own authentication, balance,
// locking, execution, and error handling before use.
func Transfer(cur realm, requestID string, recipient address, amountUgnot int64) string {
	owner := cur.Previous().Address()

	decision := bouncer.AuthorizeAndReserve(
		cross,
		requestID,
		owner,
		"transfer",
		recipient,
		amountUgnot,
		"myapp transfer",
	)

	if decision != "ALLOW" {
		// BLOCK and REQUIRE_APPROVAL both stop immediate execution.
		// For REQUIRE_APPROVAL, lock the pending action in your realm
		// and finish later through ConsumeApproved.
		return decision
	}

	// Execute the exact authorized action here, in this transaction.
	// If execution cannot complete, panic or return through a path that
	// reverts the reservation with the rest of the transaction.

	return bouncer.MarkExecuted(cross, requestID, owner)
}
```

For the approval path, after approvers have approved the pending request, the protected realm consumes it with the exact original fields:

```go
// Illustrative fragment only.
result := bouncer.ConsumeApproved(
	cross,
	requestID,
	owner,
	"transfer",
	recipient,
	amountUgnot,
)
```

Execute only after successful consumption, in the same transaction. If consumption fails or returns anything your parser does not recognize as success, do not execute and do not release the lock except through a tested cancellation, rejection, or expiry path.

## Error handling

Design for fail-closed behavior:

| Situation | Required handling |
| --- | --- |
| BLOCK decision | Do not execute. Show the reason. Use a new request ID for any retry. |
| REQUIRE_APPROVAL decision | Do not execute yet. Lock the pending action and wait for approvals, rejection, cancellation, or expiry. |
| Unknown or unparsable decision | Do not execute. Treat it as a failure and investigate the realm version mismatch. |
| Replay request ID | Do not execute. Generate a fresh unique request ID only for a genuinely new intended action. |
| Emergency pause active | Do not execute, including previously approved requests until consumption succeeds after pause is lifted. |
| Policy trust removed | Do not execute. Consumption and execution marking recheck trust. |
| Expired request | Do not execute. Release locks through the tested expiry or cancellation path. |
| Duplicate or unauthorized approval | Ignore the invalid approval attempt. Do not count it toward the threshold. |
| Invalid amount | Reject before execution. Zero, negative, and overflow-prone amounts must never consume allowance or move assets. |
| Panic during execution | Let the transaction revert so reservation, ledger changes, and coin movement roll back together. Do not catch and continue past a failed protected action. |
| RPC or frontend read failure | Show an explicit unavailable state. Never invent a decision, balance, policy, or history record. |

Do not rely on frontend validation for security. The realm decision and your realm enforcement are the security boundary. The frontend should explain decisions, not create them.

## Security assumptions for integrators

- Your realm authenticates the user correctly and binds owner, recipient, amount, action type, and request ID to the action that will execute.
- Your realm executes only on ALLOW or after successful approved consumption, in the same transaction.
- Your realm does not expose a second unprotected path that performs the same sensitive action.
- Users trust your exact realm path in an active applicable policy. A renamed, forked, or redeployed realm path needs fresh user trust.
- Request IDs are unique per owner, target path, and intended action. They are identifiers, not secrets.
- Approvers review request details before approving and protect their keys.
- Policy and audit data are treated as public. Keep secrets and personal data out of names, descriptions, and context strings.
- The vault ledger credits deposits made through `Deposit`. Coins sent directly to the vault realm address are not credited to any user, so warn users before they deposit.
- Audit records contain block height and timestamp. A realm cannot know its own transaction hash, so show a hash only when a wallet or RPC response provides one.

Read [THREAT_MODEL.md](THREAT_MODEL.md) before integrating value-bearing actions.

## Frontend and wallet notes

The reference frontend is static HTML, CSS, and JavaScript. It reads realm JSON through the Gno RPC `abci_query` endpoint with path `vm/qeval_json`. If the realm is not deployed or RPC fails, it shows an explicit unavailable state.

Wallet support has two routes in the architecture:

- Adena injected provider for account, network, and contract calls when available.
- GnoConnect metadata and gnoweb action links as a supported fallback.

The frontend also shows the equivalent `gnokey` command for each write action. It never asks for a seed phrase or private key. Integrators should follow the same rule.

## Testing

Run the project checks from the repository root with the supported Gno toolchain for the checkout:

```sh
gno fmt ./...
gno lint ./...
gno test ./...
```

This guide does not claim that those commands have passed for any particular checkout or deployment. Record the exact command output, toolchain version, commit, and network before making a test or deployment claim.

Minimum integration test coverage:

- Policy create, update, activate, deactivate, and delete by owner and by non-owner.
- Default BLOCK when no applicable policy trusts the calling realm.
- Maximum amount allow and block cases, including the 10 GNOT and 500 GNOT cases against a 50 GNOT limit.
- Approved recipient pass, unlisted recipient block, and blocklisted recipient block.
- Window spending limit and maximum actions limit.
- Emergency pause block, unpause behavior, and pause recheck at execution and consumption.
- Approval threshold, distinct approvers, duplicate approval, unauthorized approval, owner self-approval, rejection, and seven day expiry.
- Replay rejection after allowed, blocked, pending, approved, rejected, expired, and cancelled outcomes.
- Same-block execution marking and stale reservation rejection.
- Approved consumption with exact fields and with substituted recipient, amount, action, owner, or request ID.
- Vault deposit credit, available and locked balances, pending cancellation, approved execution, failed execution rollback, and uncredited direct sends.
- Invalid amounts, including zero, negative, and boundary values near int64 and window limits.
- Read-only simulation that does not reserve usage or change request state.
