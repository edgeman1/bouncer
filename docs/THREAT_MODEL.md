# BOUNCER threat model

This document describes the security assumptions and residual risks of BOUNCER as specified in [ARCHITECTURE.md](ARCHITECTURE.md). It is a design and review aid, not a security audit and not a guarantee that any deployment is safe.

## Scope

BOUNCER is a transaction policy engine for Gno applications. It stores user policies, evaluates proposed actions, tracks approvals, reserves usage for allowed actions, and records audit history. The Protected Vault realm is the reference integration: it holds user deposits in a ledger, asks BOUNCER before every transfer, and moves coins only after an allowed or fully approved decision.

BOUNCER protects only applications that integrate it and enforce its decision. It does not intercept arbitrary Gno.land transactions, and it does not protect an application that ignores, misreads, or bypasses the decision.

## Assets

| Asset | Why it matters |
| --- | --- |
| User policies | They define amount limits, recipient lists, trusted realm paths, approval rules, and pause state. Weakening a policy can authorize actions the user meant to block. |
| Authorization decisions | A false ALLOW, or an ALLOW reused for a different action, can move assets or trigger a sensitive operation. |
| Approval records | A forged, duplicated, or misattributed approval can satisfy a multi-approval rule without real consent. |
| Usage counters | Spending and action counts inside a policy window must not be resettable by blocked, pending, or replayed requests. |
| Vault ledger balances | The vault ledger decides how much each user may withdraw or transfer. Ledger errors can create, destroy, or misassign claims on pooled coins. |
| Vault coins | Coins held by the vault realm back user ledger balances. Direct sends to the vault address are not credited to any user. |
| Audit history | Users and integrators rely on records to understand why an action was allowed, blocked, approved, rejected, expired, or cancelled. |
| Wallet keys | BOUNCER never needs a seed phrase or private key. Key compromise is outside BOUNCER control and can defeat direct-call ownership checks. |

## Actors

| Actor | Capability assumed |
| --- | --- |
| Policy owner | Creates and edits only their own policies, sets their own emergency pause, and cancels their own pending requests. |
| Approver | A configured address that may approve or reject a pending request by direct call. The owner cannot approve their own request. |
| Integrated application | A realm the owner explicitly trusts in an applicable policy. It requests authorization, then must execute only on ALLOW or after approved consumption. |
| Recipient | Receives assets or benefit from an action. A recipient may be malicious, mistaken, or blocklisted. |
| Unauthorized caller | Any address or realm without policy ownership, approval rights, or explicit trust. |
| Malicious integrated application | A trusted realm that lies about the user, the action, the recipient, or the amount, or that executes despite a BLOCK. |
| Deployer | Deploys the realms. The architecture gives the deployer no administrator role over other users. |
| Frontend or RPC provider | Displays state and prepares calls. It must not be trusted to invent decisions, balances, or history. |

## Trust boundaries

1. Direct user call to BOUNCER. Policy administration, emergency pause, approval, and rejection derive identity from the previous caller, never from an owner argument. A compromised wallet key crosses this boundary as the user.
2. Integrated realm to BOUNCER. The target realm path is derived from the previous caller package path, so a realm cannot claim to be another realm. Trust is still explicit: a code realm may request authorization for an owner only when an active applicable policy trusts that exact realm path.
3. BOUNCER to integrated application. BOUNCER returns a decision and records state. It does not move the application assets. Enforcement remains the application responsibility.
4. Vault ledger to vault coins. Deposits through the vault deposit function credit the ledger. Coins sent directly to the vault realm address are not credited, so ledger total and realm coin balance can differ by uncredited sends.
5. Frontend and wallet to chain. The frontend reads realm JSON through RPC and prepares signed calls through a wallet or equivalent tooling. Displayed data is only as fresh and honest as the RPC response, so critical decisions belong in realm state, not in the interface.
6. Read-only evaluation to execution. Simulation and JSON reads do not reserve usage and do not authorize execution. Only the crossing authorization flow, followed by same-transaction execution or approved consumption, authorizes the protected action.

## Threats and mitigations

### Malicious integrated applications

Threat: a trusted application requests authorization for one action and executes another, executes after BLOCK, understates the amount, substitutes the recipient, or acts for a user who did not consent.

Mitigations in the architecture:

- Trust is per owner policy and per exact realm path. No applicable trust means BLOCK by default.
- The target path is derived from the caller, not supplied as a claim.
- Request identity binds owner, caller target path, and request ID. Reuse is rejected as replay.
- Immediate execution must call the execution marker in the same block height as the reservation, with emergency pause and policy trust rechecked.
- Approved requests are rechecked at consumption for emergency state, trust, hard rules, expiry, exact request fields, and usage limits.

Residual risk: BOUNCER cannot know that a trusted application acted honestly for its user, and it cannot stop a malicious application from moving assets that application already controls outside BOUNCER enforcement. Users should trust only realm paths they have reviewed, scope policies narrowly by target and action where practical, and keep limits low enough that a trusted-app failure is survivable.

### Unauthorized callers

Threat: a stranger edits another user policy, pauses another account, approves a request, cancels a request, or requests authorization as another owner.

Mitigations in the architecture:

- Policy owner is derived from the direct caller.
- Approval and rejection require direct calls from configured approvers, and the owner cannot self-approve.
- A code realm needs explicit policy trust before it may request authorization for an owner.
- Direct user authorization is bound to the caller and recorded with target `direct`.
- There is no deployer administrator who can change policies, pause accounts, approve requests, or move vault funds.

Residual risk: wallet key theft, phishing signatures, and a user approving a misleading wallet prompt remain possible. The interface must show the exact realm, function, and arguments being signed, and must never ask for a seed phrase or private key.

### Malicious or mistaken recipients

Threat: funds go to a blocklisted, unapproved, mistyped, or attacker-controlled recipient, or a recipient address is swapped after approval.

Mitigations in the architecture:

- A blocklist match always blocks.
- A non-empty approved recipient list means only listed recipients pass.
- Approved consumption rechecks exact request fields, which is designed to prevent recipient substitution after approval.
- The vault fixes owner, recipient, and amount for a pending approved transfer before execution.

Residual risk: BOUNCER checks addresses against policy lists. It cannot tell whether an approved address belongs to the intended person, whether that person later loses their key, or whether an off-chain invoice was fraudulent. Address verification stays a user and integrator responsibility.

### Policy manipulation

Threat: an attacker weakens limits, adds a trusted realm, removes a blocklist entry, lowers approval requirements, deactivates a policy, or edits a policy between authorization and execution.

Mitigations in the architecture:

- Only the policy owner may administer their policies through direct calls.
- All active applicable policies are evaluated, and a hard failure in any applicable policy blocks.
- Emergency pause exists at account level and policy level.
- Execution marking and approved consumption recheck pause and trust, and consumption rechecks hard rules.
- Policy changes and administrative events belong in audit history where the realm records them.

Residual risk: the owner can always weaken their own policy, including under social engineering. A policy edit made after a request is pending can change the outcome at consumption because hard rules are rechecked. That is safer for tightening rules, but integrators and users should expect pending requests to fail if rules become stricter. Broad empty scope fields match any target or action, so an overly broad policy can apply in places the user did not intend, even though a code realm still needs explicit trust.

### Replay and duplicate requests

Threat: the same authorization is submitted twice, a blocked request is retried under the same identity to probe state, or an old ALLOW is reused for a second transfer.

Mitigations in the architecture:

- Request identity is the tuple of owner, caller target path, and request ID.
- Reusing that tuple is rejected as replay, including after a blocked decision.
- Usage is reserved only for ALLOW decisions and for approved requests at consumption time.
- Blocked and pending requests do not consume spending or action allowance.

Residual risk: integrators must generate request IDs that are unique per intended action. Reusing an ID for a genuinely new action will be rejected, which is fail-closed but can confuse users if the interface does not explain it. Request IDs are not secrets and must not be treated as authorization tokens.

### Duplicate or unauthorized approvals

Threat: one approver approves repeatedly to reach the threshold, an unconfigured address approves, the owner approves their own request, or approvals are applied to a different request.

Mitigations in the architecture:

- Approvals require direct calls from configured approvers.
- The owner cannot approve their own request.
- Duplicate approvals are rejected by design.
- Approval state is tied to owner, target path, and request ID.
- Pending approvals expire after seven days.

Residual risk: approver collusion, approver key compromise, and approvers who approve without reading the request details remain possible. Multi-approval reduces single-key risk. It does not prove the underlying action is wise.

### Stale authorization and time-of-check to time-of-use gaps

Threat: conditions change between evaluation and execution, for example emergency pause is activated, trust is removed, limits are consumed by another action, or an approval ages out.

Mitigations in the architecture:

- Immediate flow is atomic in one transaction: authorize and reserve, execute, then mark executed. A panic reverts reservation, ledger debit, and coin movement together in the vault flow.
- The execution marker requires the same block height as the reservation and rechecks pause and trust.
- High-risk flow locks vault funds while pending, then consumption rechecks current pause, trust, hard rules, expiry, exact fields, and usage before payment in the same transaction.
- Pending approvals expire after seven days, and expired pending or approved requests move to an expired state.

Residual risk: a read-only simulation can be stale the moment it is shown. Integrators must not cache an ALLOW across transactions, must not execute in a later block from an old reservation, and must treat any decision they cannot enforce atomically as unsafe for value transfer. If an application cannot execute and mark executed in the same transaction, it should not present the flow as atomic.

### Integer overflow and invalid amounts

Threat: negative, zero, or extremely large amounts wrap counters, bypass limits, create ledger credit, or lock more than the available balance.

Mitigations required by the architecture and review checklist:

- Amounts are int64 ugnot and must be validated before policy evaluation, reservation, locking, debit, and payment.
- Window usage addition must be checked so a large amount cannot wrap a counter back under a limit.
- Vault transfers must check available ledger balance before authorization and must lock or debit exactly the authorized amount.
- Invalid amounts must fail closed with a clear reason and must not consume allowance.

Residual risk: overflow safety depends on implementation and tests, not on this document. Boundary tests should cover zero, negative, maximum int64, amounts near window limits, and repeated actions that approach counter limits. No test result is claimed here.

### Emergency pause abuse and failure

Threat: pause is activated by the wrong party, cannot be deactivated, blocks legitimate recovery, or is bypassed by an already approved request.

Mitigations in the architecture:

- Pause is owner controlled at account level, with policy level pause also available.
- New authorization requests are blocked while paused.
- Execution marking and approved consumption recheck emergency state.
- Pause events belong in audit history.

Residual risk: pause is a blunt control. It can stop legitimate protected actions until the owner deactivates it. If the owner key is lost while paused, BOUNCER provides no administrator recovery path in the architecture. Pause also cannot stop applications that do not integrate BOUNCER or assets held outside protected flows.

### Vault ledger risks

Threat: deposits are credited twice, transfers debit without payment, payment occurs without debit, pending locks strand funds, cancellation releases the wrong amount, or total ledger claims exceed vault coins.

Mitigations in the architecture:

- The vault checks available balance before authorization.
- Immediate transfer debits the ledger, sends coins, and marks executed in one transaction, so a panic reverts all three.
- Approval-required transfer moves the amount from available balance to a locked pending transfer.
- Approved execution consumes authorization and sends coins in the same transaction, so failure reverts consumption and payment together.
- Cancellation paths exist for pending, approved, or reserved requests before execution, and vault pending cancellation is a defined function.

Residual risks:

- Coins sent directly to the vault realm address are not credited to any user. The interface must warn users to deposit only through the deposit function.
- A ledger bug, banker misuse, or incorrect pending-state transition could still misassign claims. The vault is a reference integration, not a custody product.
- Locked pending funds depend on approval, rejection, cancellation, or expiry handling being reachable. Integrators must test every exit path for locked funds.
- The vault should not be presented as insured, audited, or suitable for mainnet value without independent review.

### False trust and interface deception

Threat: a fake frontend, fake realm path, lookalike policy, or misleading success message convinces a user that an action is protected when it is not.

Mitigations:

- Trust is bound to exact realm paths in owner policies.
- The frontend must show unavailable state when realm data cannot be read, instead of inventing balances, policies, activity, or statistics.
- Audit records contain block height and timestamp. A realm cannot know its own transaction hash, so a hash is shown only when a wallet or RPC response provides one.
- Documentation and interface copy must state that non-integrated applications are not protected.

Residual risk: BOUNCER cannot verify that a website, social post, or wallet prompt honestly represents a realm path. Users must verify realm paths from a trusted source before trusting them in a policy.

### Privacy and audit exposure

Threat: policy lists, recipient lists, approvers, amounts, and decisions reveal user behavior.

Mitigation and residual risk: on-chain policy and audit data should be treated as public unless a deployment proves otherwise. Do not put secrets, personal notes, or sensitive context strings in policies or requests. The context field should contain only the minimum reference an integrator needs.

### Denial of service and griefing

Threat: attackers create many requests, force expensive policy evaluation, spam approvals, or lock vault funds in pending states.

Mitigations in the architecture:

- Default BLOCK when no applicable policy trusts the caller limits unauthorized request creation for an owner.
- Replay rejection prevents identical request tuples from being processed again.
- Blocked and pending requests do not consume usage allowance.
- Pending approvals expire after seven days.

Residual risk: an authorized but hostile integrated application, or many owners creating large policies, can still impose chain and interface costs. List sizes, request history reads, and policy counts need practical limits in implementation and interface pagination. No performance claim is made here.

## Explicit non-claims

BOUNCER does not claim to:

- Prevent all blockchain scams, phishing, malware, or wallet key theft.
- Protect applications that do not integrate and enforce it.
- Intercept arbitrary transactions on Gno.land.
- Make a trusted application honest.
- Verify the real-world identity of a recipient or approver.
- Guarantee that a policy is well designed merely because it exists.
- Provide custody insurance, legal compliance, tax treatment, or financial advice.
- Prove deployment status, test coverage, user count, or usage volume. Those facts must be verified separately before they are stated anywhere.

## Review checklist

Before any public demo or submission claim, verify each item against the actual realm code and a fresh deployment or local chain:

- Owner derivation, target path derivation, and default BLOCK behavior.
- Policy create, update, activate, deactivate, and delete authorization.
- Amount, window, action count, allowlist, blocklist, trust, pause, and approval rules.
- Replay rejection for allowed, blocked, pending, approved, rejected, expired, and cancelled requests.
- Duplicate approval, unauthorized approval, owner self-approval, rejection, and expiry.
- Same-block execution marking and stale reservation rejection.
- Approved consumption rechecks and exact field matching.
- Vault deposit credit, available and locked balances, cancellation release, payment failure rollback, and uncredited direct sends.
- Overflow and boundary amounts.
- Frontend unavailable states, exact signing prompts, and absence of invented data.
