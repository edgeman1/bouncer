# Integration example

The Protected Vault in `realm/vault/` is the working reference integration.
It crosses into BOUNCER on every transfer, executes only on ALLOW, locks
funds on REQUIRE_APPROVAL, and moves nothing on BLOCK.

See `docs/INTEGRATION.md` for the exact interface and flow.
