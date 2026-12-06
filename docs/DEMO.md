# BOUNCER demo script

Target length: 3 to 5 minutes. The script below is planned for about 4 minutes 30 seconds, leaving room for wallet prompts and page loads.

This is a recording plan, not a claim that a deployment, wallet session, or test run has already happened. Fill in network and realm links only after verifying them live.

## Demo story

A user sets a 50 GNOT transfer limit. A 10 GNOT vault transfer is allowed. A 500 GNOT vault transfer is blocked by policy. Emergency pause is activated, and another transfer is refused. The audit history shows the real records.

Say this boundary early and clearly:

> BOUNCER protects applications that integrate and enforce it. It does not intercept every transaction on Gno.land.

## Setup prerequisites

Complete and verify these before recording:

- [ ] BOUNCER and Protected Vault realms are deployed on the chosen network, or a local Gno chain is running with both realms deployed.
- [ ] Realm paths shown in the interface match the deployed paths for that network.
- [ ] The frontend points at the correct RPC endpoint and shows real realm data, not placeholder data.
- [ ] A wallet is available through the supported route for the demo, or the `gnokey` fallback commands have been rehearsed.
- [ ] The demo account has enough testnet or local funds for gas, deposit, and transfers.
- [ ] The vault available balance will still cover the 500 GNOT attempt after the 10 GNOT transfer. Deposit at least 510 GNOT plus a small buffer before recording, because the vault checks available balance before authorization. Without that balance, the 500 GNOT attempt may fail for insufficient balance instead of showing the policy block.
- [ ] A fresh recipient address is ready. Do not use a real mainnet recipient for a testnet demo.
- [ ] Fresh request IDs are ready for every attempt. Request IDs cannot be reused for the same owner, target path, and request ID tuple, including after a block.
- [ ] Emergency pause starts off, and the demo policy starts inactive or absent so creation can be shown cleanly.
- [ ] Browser zoom, window size, and text size make amounts, decisions, and reasons readable in the recording.
- [ ] Notifications, seed phrases, private keys, and unrelated wallet balances are hidden.
- [ ] A rehearsal run has confirmed the exact clicks, wallet prompts, and expected decision text for the deployed version.

Suggested fresh request IDs for one recording run:

| Attempt | Request ID example |
| --- | --- |
| 10 GNOT allowed transfer | `demo-allow-001` |
| 500 GNOT blocked transfer | `demo-block-001` |
| Emergency pause transfer | `demo-pause-001` |

Change the suffix on every rehearsal and recording run. Never reuse an ID to force a result.

## Policy configuration to show

Create or activate one policy with these values:

| Field | Value |
| --- | --- |
| Name | `Vault transfer limit` |
| Description | `Block vault transfers above 50 GNOT` |
| Target path | The verified Protected Vault realm path for the demo network |
| Action type | `transfer` |
| Maximum amount | `50` GNOT, equal to `50000000` ugnot |
| Trusted target | The same verified Protected Vault realm path |
| Emergency pause | Off at the start |
| Approval rule | Off for this demo, unless a separate approval segment is rehearsed |

If the interface asks for window limits, action counts, recipient lists, or approval fields, leave optional rules unset or set them so they cannot interfere with the three demo attempts. Say on camera if a field is intentionally left unset.

## Timed script

### 0:00 to 0:25, problem and boundary

Show: landing page or dashboard with the BOUNCER name visible.

Say:

> BOUNCER is a programmable security layer for Gno applications. Users define rules first. A protected application asks BOUNCER before a sensitive action executes, then obeys the decision. BOUNCER does not intercept every transaction. It protects applications that integrate and enforce it.

Do not claim users, volume, deployment status, or audit status in the opening.

### 0:25 to 0:55, connect wallet and open the vault

Show: wallet connection state, connected address, network, then the Protected Vault page and real available balance.

Actions:

1. Connect the wallet through the supported wallet route.
2. Confirm the network shown matches the demo network.
3. Open the Protected Vault.
4. Point to the available balance and confirm it covers the planned attempts.

Say:

> The vault is the reference integration. It holds a user ledger balance and asks BOUNCER before every transfer. The balance and activity on screen come from realm reads. If the realm or RPC is unavailable, the interface shows an unavailable state instead of inventing data.

If a deposit is needed, deposit before this segment or show the deposit only if it fits the time budget. Do not send coins directly to the vault realm address. Use the deposit function so the ledger is credited.

### 0:55 to 1:35, configure the 50 GNOT limit

Show: policy creation or policy detail page.

Actions:

1. Create the `Vault transfer limit` policy.
2. Set maximum amount to 50 GNOT.
3. Scope it to the Protected Vault target path and `transfer` action.
4. Add the Protected Vault path as a trusted target.
5. Activate the policy.
6. Show the saved policy in the policy list.

Say:

> The owner sets a maximum of 50 GNOT per vault transfer and trusts only this vault realm path for this rule. Policy administration is a direct owner call. Another account cannot edit this policy, and there is no deployer administrator override.

### 1:35 to 2:10, 10 GNOT transfer allowed

Show: Protected Vault transfer form.

Actions:

1. Enter the demo recipient address.
2. Enter amount `10` GNOT.
3. Enter fresh request ID `demo-allow-001` or the fresh equivalent for this run.
4. Submit and approve the wallet prompt after checking realm, function, recipient, and amount.
5. Show the ALLOW result, updated vault balance, and the new history record.

Say:

> Ten GNOT is inside the 50 GNOT limit. BOUNCER allows and reserves usage, the vault executes in the same transaction, and then marks the request executed. Authorization and execution are bound together, so this is not a cached approval for later.

### 2:10 to 2:55, 500 GNOT transfer blocked

Show: Protected Vault transfer form again.

Actions:

1. Enter the same demo recipient address.
2. Enter amount `500` GNOT.
3. Enter fresh request ID `demo-block-001` or the fresh equivalent for this run.
4. Submit and approve the wallet prompt after checking realm, function, recipient, and amount.
5. Show the BLOCK result and the violated maximum amount policy.
6. Show that the vault balance did not drop by 500 GNOT.

Say:

> Five hundred GNOT exceeds the owner limit of 50 GNOT. BOUNCER blocks the request, the vault does not execute, and the blocked attempt does not consume spending allowance. The reason points to the violated policy, so the user can see why it failed.

If the result says insufficient balance instead of policy block, stop and fix the setup. Do not narrate it as a policy block.

### 2:55 to 3:35, emergency pause blocks another transfer

Show: emergency control, then the vault transfer form.

Actions:

1. Activate emergency pause as the policy owner.
2. Show the paused protection status.
3. Attempt another `10` GNOT transfer with fresh request ID `demo-pause-001` or the fresh equivalent for this run.
4. Show the BLOCK result and unchanged balance.
5. Leave pause on for the audit segment, or turn it off only after the blocked record is visible.

Say:

> Emergency pause is the owner kill switch for protected actions. Even a 10 GNOT transfer that would normally pass is refused while pause is active. Pause cannot stop applications that never integrated BOUNCER, and it does not move funds by itself.

### 3:35 to 4:15, audit history

Show: security activity or audit history page.

Actions:

1. Open activity history.
2. Point to the allowed 10 GNOT record.
3. Point to the blocked 500 GNOT record and its policy reason.
4. Point to the emergency pause event and blocked pause attempt if the interface lists them.
5. Show block height and timestamp where available. Show a transaction hash only if the wallet or RPC response provided one.

Say:

> The audit history records the decision path: allowed, blocked by limit, and blocked during emergency pause. A realm cannot know its own transaction hash, so BOUNCER shows block information from realm state and shows a hash only when the wallet or RPC provides one.

### 4:15 to 4:30, close

Show: dashboard protection status or architecture diagram.

Say:

> BOUNCER gives Gno applications explicit, user-owned security rules before sensitive actions execute. The vault proves the enforcement path, and other applications can integrate the same authorization flow.

End without claiming deployment, users, statistics, or audit status unless each claim has been verified for the exact version shown.

## Exact local demo sequence

Use this sequence on a local chain when testnet or wallet access is unavailable:

1. Start the local Gno environment used by the project and deploy both realms locally.
2. Fund a local demo account with enough local coins for gas and a vault deposit above 510 GNOT.
3. Open the frontend against the local RPC endpoint, or use the rehearsed `gnokey` commands if the frontend cannot reach the local chain.
4. Deposit through the vault deposit function. Do not send coins directly to the vault realm address.
5. Create and activate the 50 GNOT policy scoped to the local vault path and `transfer` action, with the local vault path trusted.
6. Transfer 10 GNOT with a fresh request ID. Confirm ALLOW, balance change, and history record.
7. Transfer 500 GNOT with a fresh request ID. Confirm BLOCK, violated policy reason, and no 500 GNOT balance drop.
8. Activate emergency pause.
9. Transfer 10 GNOT with a fresh request ID. Confirm BLOCK and no balance change.
10. Open audit history and confirm the allowed, blocked, pause, and blocked-during-pause records that the local realm exposes.
11. Turn emergency pause off only after recording, unless the closing shot needs the resumed state.

Label the recording as a local demo if any part ran locally. Do not present local records as testnet records.

## Exact testnet demo sequence

Use this sequence only after deployment links and realm paths are verified live:

1. Confirm the BOUNCER and Protected Vault realm paths on the chosen testnet.
2. Confirm the frontend RPC endpoint and network label match that testnet.
3. Connect the wallet and verify address and network before signing anything.
4. Deposit through the vault deposit function so available balance remains at least 500 GNOT after the first 10 GNOT transfer.
5. Create and activate the 50 GNOT policy scoped to the verified vault path and `transfer` action, with the verified vault path trusted.
6. Transfer 10 GNOT with a fresh request ID. Confirm ALLOW and history.
7. Transfer 500 GNOT with a fresh request ID. Confirm BLOCK by maximum amount policy and no 500 GNOT balance drop.
8. Activate emergency pause.
9. Transfer 10 GNOT with a fresh request ID. Confirm BLOCK during pause.
10. Open audit history and confirm records, block height, and timestamp. Include a transaction hash only when provided by wallet or RPC.
11. Save screenshots and links only from the verified live pages used in the recording.

## Fallback plan

| Problem | Fallback | Required honesty |
| --- | --- | --- |
| Testnet RPC unavailable | Run the exact local sequence. | Say the demo is local. Do not show testnet links as proof. |
| Wallet extension unavailable | Use GnoConnect or gnoweb action links if supported by the deployed version, or rehearsed `gnokey` commands. | Show the exact function and arguments being signed. Never ask for or display a seed phrase or private key. |
| Not enough testnet funds for a 510 GNOT deposit | Use a funded local chain for the full sequence, or use read-only simulation for the 500 GNOT policy evaluation. | Do not claim a 500 GNOT testnet transfer was blocked by policy if it failed for balance or was only simulated. |
| Frontend cannot read realm data | Show the unavailable state briefly, then switch to local demo or realm read commands. | Do not invent balances, policies, decisions, or history. |
| Wallet prompt shows wrong realm, function, recipient, or amount | Reject the prompt and stop. Fix configuration before recording. | Do not sign through a mismatch to save time. |
| Request ID replay error | Use a fresh request ID for a genuinely new attempt. | Explain replay protection only if it appears on screen. Do not reuse IDs. |
| Emergency pause cannot be turned off | Stop the recording plan and debug with the owner account. | Do not claim recovery works until it is demonstrated. |
| Audit history missing a record | Check owner, target path, request ID, network, and RPC freshness. | Do not narrate a record that is not visible or verifiable. |

## Recording checklist

- [ ] Amounts read clearly as 50, 10, 500, and 10 GNOT in the right places.
- [ ] ALLOW and BLOCK states are visually distinct and explained.
- [ ] Violated policy is named on the 500 GNOT block.
- [ ] Emergency pause state is visible before the final blocked attempt.
- [ ] Audit history is shown from real realm data.
- [ ] Local versus testnet status is stated accurately.
- [ ] No seed phrase, private key, unrelated balance, or personal notification appears.
- [ ] No deployment link, hash, user count, statistic, or test result is stated without verification.
- [ ] Final video length is between 3 and 5 minutes.
