# HEART and SOUL foundation

Added November 6, 2026, at William's request. Source: sections 3–4 of
Prometheus_Imaginarium_Claude_Code_Handoff.md and the November 3 SOL refresher.

The eight HEART principles are preserved in src/app/heart-soul.ts. SOUL records
the established purpose. The longer SOL reflection remains a draft, not a final
constitution or a claim of consciousness.

The prompt composer includes this foundation for both orchestrator and worker.
It has no off switch and is not an overridable team prompt part. Empty team
sections and saved shared-prompt overrides cannot remove it. Existing role
instructions, account wrappers, permission gates, and policy settings remain.

## What this enforces

Code ensures inclusion in the prompts composed through this application. Tests
check both roles and attempted prompt overrides. This is not an invisible access
mechanism or an unbreakable security boundary. A model may disobey instructions;
someone with source access can change the code. No semantic harm detector or
tool-level HEART enforcement is claimed. Independent action authorization and
isolation remain necessary. Do not describe this change as complete enforcement.

## Validation and use

Run pnpm check. Building this change does not start the service. A future approved
service update is required before an already running installation uses it.

Validation on November 6: TypeScript typecheck and production build passed.
1,199 of 1,200 tests passed, including the new foundation tests. The Feishu
malformed-event health test in tests/sources.spec.ts failed; the same test also
failed on untouched parent commit 23e35ff. The full check is therefore not green.
The prompt-size budget was increased only by the foundation's exact character
count plus its separator, preserving the previous budget for all other content.

## Recovery

Revert the dedicated HEART/SOUL commit to restore the previous prompt assembly.
Do not reset the branch or delete the original Super Agent prototype.
