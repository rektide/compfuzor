---
type: Index
title: CONFIG receiver registry corpus
description: Reviewed MCP receiver design, implemented direct-fanout evidence and passive CONFIG file declarations adopted by tmux.
resource: /design/config-registry/README.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-06}
updated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-11-06}
sources:
  - resource: opencode://ses_e50b545f2ffeyg1TXcCL6XtVnO
    title: Connect the narrowed both-sides tmux declaration implementation and shared reuse boundary
  - resource: opencode://ses_e51cfb7f9ffei4Dc8FpjNBo9Gn
    title: Connect reviewed design to implemented slices 1–2 and maintained usage
---

# CONFIG receiver registry

## Current use and evidence

- [MCP registry guide](/doc/mcp/registry.md): declarations, public commands,
  guards and publication boundaries.
- [First usable build](./implementation0.gpt61sol.md): commissioned slices 1–2,
  verification and checkpoint before generated action cutover.
- [File contract authoring](/doc/config/file-contracts.md): exact file ownership
  and receiving CONFIG bindings, with passive registry publication only.
- [Tmux declaration checkpoint](./tmux-declarations0.gpt61sol.md): real managers
  and independent persistence producers, reuse boundary and verification.

## Reviewed predecessor

- [Receiver design](./receiver0.gpt61sol.md): paired collections, exact CONFIG
  bindings, compatibility, fixed admission and later slices.
- [First-build handoff](./readiness0.gpt61sol.md): source seams and proof.

## Shared foundations

- [Registry library](/runtime/registry/README.md): common topology/administration.
- [Administration checkpoint](/design/registry-discovery/administration0.gpt61s.md):
  landed layer-local controls reused by MCP.
