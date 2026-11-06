---
type: Index
title: CONFIG receiver registry corpus
description: Reviewed MCP receiver design, handoff and implemented direct-fanout evidence.
resource: /design/config-registry/README.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-06}
sources:
  - resource: opencode://ses_e51cfb7f9ffei4Dc8FpjNBo9Gn
    title: Connect reviewed design to implemented slices 1–2 and maintained usage
---

# CONFIG receiver registry

## Current use and evidence

- [MCP registry guide](/doc/mcp/registry.md): declarations, public commands,
  guards and publication boundaries.
- [First usable build](./implementation0.gpt61sol.md): commissioned slices 1–2,
  verification and checkpoint before generated action cutover.

## Reviewed predecessor

- [Receiver design](./receiver0.gpt61sol.md): paired collections, exact CONFIG
  bindings, compatibility, fixed admission and later slices.
- [First-build handoff](./readiness0.gpt61sol.md): source seams and proof.

## Shared foundations

- [Registry library](/runtime/registry/README.md): common topology/administration.
- [Administration checkpoint](/design/registry-discovery/administration0.gpt61s.md):
  landed layer-local controls reused by MCP.
