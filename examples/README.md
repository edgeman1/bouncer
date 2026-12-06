# Integration example

The Protected Vault in `realm/vault/` is the working reference integration.
It crosses into BOUNCER on every transfer, executes only on ALLOW, locks
funds on REQUIRE_APPROVAL, and moves nothing on BLOCK.

See `docs/INTEGRATION.md` for the exact interface and flow.

## Tip Jar example

`examples/tipjar` is a second integration: tips attached to a call are forwarded only when BOUNCER allows them under the tipper's policies. Blocked tips abort, so coins never leave the tipper. Run its test with `gno test ./examples/tipjar`.
