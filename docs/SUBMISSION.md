# BOUNCER submission pack

This file prepares hackathon submission copy and checklists. It does not claim that BOUNCER is deployed, tested, submitted, or used by anyone. Replace every placeholder only after verifying the exact fact live, and remove any feature claim that the submitted version does not actually support.

## One-liner

BOUNCER is a reusable on-chain transaction policy engine that lets Gno applications verify user security rules before sensitive actions execute.

## Short description

BOUNCER gives Gno applications a programmable security layer. Users define policies for amount limits, recipient lists, trusted realm paths, spending windows, action counts, emergency pause, and multi-approval. A protected application requests authorization before a sensitive action, BOUNCER returns ALLOW, BLOCK, or REQUIRE_APPROVAL with a recorded reason, and the application executes only when the decision permits it. The Protected Vault realm demonstrates the full enforcement path with real deposits, transfers, blocked attempts, emergency pause, approvals, and audit history.

Tagline: Don't trust the transaction. Verify the rules.

Headline: Your application. Your rules. Your security.

## Concise hackathon description

Blockchain applications often ask users to approve sensitive actions without understandable security controls. BOUNCER lets users set explicit rules before execution, then lets integrated Gno applications check those rules on-chain.

The BOUNCER realm stores owner policies, evaluates proposed actions against every active applicable policy, tracks multi-approval requests, reserves usage for allowed actions, blocks replayed request IDs, supports emergency pause, and records audit history. Trust is explicit: a code realm may request authorization for an owner only when an active applicable policy trusts that exact realm path, and the default decision is BLOCK when no applicable policy trusts the caller.

The Protected Vault is the reference integration. It credits deposits through its deposit function, checks BOUNCER before every transfer, executes allowed transfers in the same transaction, locks approval-required transfers while approvers decide, rechecks rules at approved consumption, and refuses blocked or paused transfers. This proves BOUNCER is enforceable infrastructure, not only a dashboard or frontend simulation.

BOUNCER does not intercept arbitrary transactions and does not protect applications that do not integrate and enforce it. That boundary is stated in the product, documentation, and demo.

## Feature list

Verify each item against the submitted version before using this list publicly:

- User-owned security policies with create, update, activate, deactivate, and delete flows.
- Maximum amount per action.
- Rolling window spending limit.
- Maximum actions per window.
- Approved recipient allowlist.
- Blocked recipient denylist that always blocks on match.
- Trusted target realm paths with default BLOCK when trust is absent.
- Account level and policy level emergency pause.
- Multi-approval threshold, required approval count, configured approvers, duplicate approval rejection, unauthorized approval rejection, owner self-approval rejection, rejection flow, and seven day pending expiry.
- Authorization decisions: ALLOW, BLOCK, and REQUIRE_APPROVAL.
- Replay protection through owner, target path, and request ID identity.
- Usage reservation only for ALLOW decisions and approved consumption.
- Same-transaction execution marking for immediate allowed actions.
- Approved consumption rechecks for pause, trust, hard rules, expiry, exact fields, and usage.
- Protected Vault ledger deposits, available and locked balances, transfer requests, approved execution, pending cancellation, and transfer history.
- Read-only policy evaluation for simulation without reserving usage.
- Audit history with decision reasons, block height, and timestamp where recorded by the realm.
- Frontend states for unavailable realm or RPC data instead of invented balances, policies, activity, or statistics.
- Developer integration guide, threat model, architecture document, and demo script.

## Architecture summary

BOUNCER uses two Gno realms:

1. `bouncer` stores policies, evaluates proposed actions, tracks approvals, reserves usage, and records audit history.
2. `vault` is the reference protected application. It holds user deposits in a ledger, asks BOUNCER before every transfer, and moves coins only after an allowed or fully approved decision.

Keeping policy registry, authorization engine, approvals, and audit log in one realm avoids split state and makes each decision atomic. A separate audit realm would add cross-realm failure modes without adding security.

Key trust rules:

- Policy owner is derived from the direct caller, never from an owner argument.
- Target realm path is derived from the caller package path.
- A code realm needs explicit trust in an active applicable owner policy.
- No deployer administrator can change another user policy, pause another account, approve requests, or move vault funds.
- The protected application remains responsible for authenticating the user and enforcing the decision.

Immediate flow: authenticate, authorize and reserve, execute, mark executed, all in one transaction. Approval flow: lock the pending action, collect distinct direct approvals, consume the approved request with rechecks, then execute in the same transaction as consumption.

Architecture diagram asset: `assets/architecture.svg`.

## Status placeholders

Fill this section only after direct verification. Leave a line as incomplete when the fact is not proven.

| Area | Status to fill after verification |
| --- | --- |
| BOUNCER realm deployment | `<not verified yet: add network, realm path, and live link only after opening it successfully>` |
| Protected Vault realm deployment | `<not verified yet: add network, realm path, and live link only after opening it successfully>` |
| Frontend deployment or local run | `<not verified yet: add live link or exact local run instructions after testing>` |
| Wallet route | `<not verified yet: name the wallet route actually tested, or state the fallback used>` |
| Local realm tests | `<not verified yet: add exact commands, toolchain version, commit, and result only after running them>` |
| Frontend checks | `<not verified yet: add browsers, viewport sizes, RPC states, and result only after checking them>` |
| Demo recording | `<not verified yet: add final video link and duration only after upload and playback check>` |
| Screenshots | `<not verified yet: list screenshot files only after capturing them from the submitted version>` |
| Public repository | `<not verified yet: add repository link only after confirming it is public and contains the submitted code>` |
| Known incomplete items | `<list every incomplete, untested, local-only, or fallback-only item honestly>` |

Do not copy intended realm paths into a deployment claim. An intended path is not proof of deployment.

## Screenshot checklist

Capture from the submitted version, with readable text and no secrets visible:

- [ ] Landing page with headline, subheading, and primary call to action.
- [ ] Dashboard with real policy, request, protection, and vault state, or a clear empty or unavailable state.
- [ ] Policy list showing the 50 GNOT vault transfer limit policy.
- [ ] Create or edit policy form showing amount, target path, action type, trusted target, and approval fields where supported.
- [ ] Simulator showing a read-only ALLOW case and a read-only BLOCK case, clearly labelled as simulation.
- [ ] Protected Vault showing available balance before transfer.
- [ ] 10 GNOT transfer ALLOW result.
- [ ] 500 GNOT transfer BLOCK result with violated policy reason.
- [ ] Emergency pause active state.
- [ ] Transfer blocked during emergency pause.
- [ ] Approval center showing pending, approved, rejected, or expired state if that flow is included in the submission claim.
- [ ] Security activity or audit history showing allowed, blocked, pause, and approval records that actually exist.
- [ ] Documentation or developer integration page.
- [ ] Mobile viewport for dashboard, policy, simulator, and vault pages.
- [ ] Unavailable RPC or undeployed realm state, if that state is part of the honesty story.

Screenshot rules:

- [ ] No seed phrase, private key, password, or unrelated personal data is visible.
- [ ] Network label matches the network actually shown.
- [ ] Amounts and decisions are readable at submission preview size.
- [ ] Local screenshots are not presented as testnet screenshots.
- [ ] File names describe page and state without claiming results that are not visible.

## Demo video checklist

Use [DEMO.md](DEMO.md) for the full script.

- [ ] Final duration is between 3 and 5 minutes.
- [ ] Opening states the integration boundary: BOUNCER protects applications that integrate and enforce it.
- [ ] Wallet connection and network are shown accurately, or the fallback signing route is shown honestly.
- [ ] Protected Vault balance is real realm data.
- [ ] 50 GNOT policy is configured and activated on screen.
- [ ] 10 GNOT transfer is allowed and balance or history updates.
- [ ] 500 GNOT transfer is blocked by the maximum amount policy, not by insufficient balance.
- [ ] Violated policy reason is visible and narrated.
- [ ] Emergency pause is activated on screen.
- [ ] Another transfer is blocked during pause.
- [ ] Audit history shows the real allowed, blocked, and pause records.
- [ ] Local versus testnet status is stated accurately.
- [ ] Transaction hash is shown only if wallet or RPC provided it.
- [ ] No deployment, user, statistic, audit, or test claim is made without verification.
- [ ] Uploaded video plays from the final submission link with audible narration and readable amounts.

## Submission fields checklist

Prepare and verify each field before submitting:

- [ ] Project name: `BOUNCER`
- [ ] One-liner copied from this file and checked against the submitted version.
- [ ] Short description copied from this file and trimmed to the form limit without removing the integration boundary.
- [ ] Full description includes problem, solution, architecture, vault proof, security model, and explicit non-claims.
- [ ] Category or tags selected only where they accurately describe the project.
- [ ] Public repository link opens without login and contains realm source, frontend source, README, docs, assets, and test instructions.
- [ ] Live BOUNCER realm link opens and shows the submitted realm.
- [ ] Live Protected Vault realm link opens and shows the submitted realm.
- [ ] Frontend link opens, or local run instructions are complete enough for a judge to run it.
- [ ] Demo video link opens, plays, and matches the submitted version.
- [ ] Cover image or banner uses `assets/hackathon-banner.svg` or a verified exported image from it.
- [ ] Logo uses `assets/logo.svg` or `assets/logo-icon.svg` without distortion.
- [ ] Architecture diagram uses `assets/architecture.svg` or a verified exported image from it.
- [ ] README links to architecture, integration, threat model, demo, and submission status without stale claims.
- [ ] Installation instructions name exact prerequisites and commands.
- [ ] Testing instructions name exact commands and do not claim results that were not run.
- [ ] Deployment instructions separate local deployment from testnet deployment.
- [ ] Team member names, roles, and contact details are accurate and consented.
- [ ] Payout wallet and identity verification steps are handled by the account owner through official channels only.
- [ ] No placeholder text remains in any submitted field.
- [ ] No invented deployment link, transaction hash, user count, usage statistic, partner claim, or audit claim remains.
- [ ] Project name does not imply official Gno.land endorsement.
- [ ] Final preview is read once as a judge would read it, with every link clicked.

## Claims to avoid

Do not state or imply any of the following unless independently verified and worded precisely:

- BOUNCER prevents all scams or protects every Gno.land transaction.
- BOUNCER is audited, insured, mainnet ready, or safe for custody.
- A realm is deployed when only an intended path exists.
- Tests pass when only test instructions exist.
- Users, volume, partnerships, or integrations exist without evidence.
- A local demo was a testnet demo.
- A simulation was an on-chain execution.
- A transaction hash exists when only block height and timestamp were recorded.
