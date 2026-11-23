---
type: ArchitectureProposal
title: CFR — named ambient agents with session-scoped allocations
description: A proposed runtime identity and admission model for discovering, creating, reusing and rebinding named domain agents with explicit capabilities and resources.
resource: /design/compfuzor-runtime/ambient-agents0.gpt62sol.md
status: draft
generated: { by: "model:openai/gpt-6.2-sol#xhigh", at: 2026-11-23 }
tags: [runtime, agents, identity, discovery, authority, allocations]
sources:
  - { resource: "opencode://ses_df5652e5dffecTQ5GGixtjdpSh", title: Draft the runtime proposal alongside the maintained Rekon practice }
  - { resource: "opencode://ses_df5659cf7ffeGULms9BTPRbvMS", title: Central commission for named ambient agents with explicit resources and allocations at creation }
  - { resource: "file:///home/rektide/src/rekon/praxis/ambient-agents/README.md", title: Maintained practice for doc, browser and additional commissioned specialists }
  - { resource: /design/compfuzor-runtime/reset-draft0.gpt6a.md, title: Prior proposal for distinct declarations, providers, occurrences and explicit admission }
  - { resource: /doc/opencode/config.md, title: Current configuration and separate activation of OpenCode facilities }
---

# Named ambient agents in Compfuzor

**Design only.** Make a named domain partner a first-class, discoverable piece
of the central session, with an explicit allocation at creation. Today
[Rekon's ambient-agent practice](file:///home/rektide/src/rekon/praxis/ambient-agents/README.md)
tracks the names and continuation IDs manually. This proposal does not install
agents, enable browsing, or authorize runtime implementation.

## Identity, discovery and authority

- **Role declaration:** a reusable description of a named domain, expertise
  paths, required and optional capabilities, and requested resources and limits.
  `doc` and `browser` are well-known declarations; the central session can
  found further named roles within the human's commission as domains emerge.
  A template never creates an agent or supplies permissions by itself.
- **Binding:** at most one current binding for `(central session identity,
  role name)`. The central identity is qualified by its backend/store where
  necessary, not derived from host, project path, or tab title. The binding
  records the actual child continuation ID, admitted agent/model route,
  effective grants and allocations, and generation. A single assignment has
  its own outcome; neither a model route nor an assignment is the role's identity.
- **Discovery:** show available declarations separately from current bindings
  (`absent`, `starting`, `ready/idle`, `busy`, or `blocked`) and from retired
  history. Report missing capabilities or allocation rather than passing off a
  discoverable name as ready. Lookup is read-only and scope-filtered; it does
  not spawn a worker, expose credentials, or authorize addressing another
  central session's agents.
- **Authority:** the human commissions the scope. The central session creates
  and continues its own children within it; the runtime admits only rights
  allowed by both the commission and effective backend policy. Children return
  attributed results by the ordinary channel, not human-shaped steer prompts.
  A known name or continuation ID grants no rights to message peers, control
  another session, use a credential, or widen a role's allocation.

## Declarations and allocation at creation

Record intent separately from what was actually bound. **Capabilities** are
actions such as read, edit, fetch, or interact with a browser. **Resources**
are the scoped objects those actions use: approved roots, artifact space,
tool backends, or an isolated browser context. **Allocations** are bounded
assignments of those resources: a workspace, context lease, concurrency share,
or model/time budget and its lifetime. For example:

| Role | Capabilities and resource request | Allocation example |
| --- | --- | --- |
| `doc` | Read named expertise roots, edit explicitly owned docs, run doc checks | Scoped workspace and edit paths, artifact space, context/model budget |
| `browser` | Fetch permitted sources; request interactive browser capability separately | Fetch allowance; isolated browser context and navigation budget only if granted and available |

At admission, record requested versus effective capabilities, resource
handles (not secrets), limits, owner and expiry. An unavailable required item
blocks readiness; an unavailable optional item is reported distinctly.
WebFetch-only work can proceed if the brief allows it, but that allocation
cannot substantiate a browser interaction. This applies the [CFR reset's
distinction between discovery, provider selection and admission](/design/compfuzor-runtime/reset-draft0.gpt6a.md#terms-and-ownership).
The [OpenCode deployment configuration](/doc/opencode/config.md) can declare
facilities; assembling that configuration does not prove a usable live
capability or grant it to a particular role.

## Creation, reuse and rebinding

An authorized, explicit create-or-reuse request reserves the role key before
admission and launch so racing requests cannot create two current occupants.
Report a failed or incomplete creation, release partial allocations promptly,
and do not expose a ready binding before the child and required resources are
confirmed. Commissioned startup admits `doc` first and then `browser`, without
waiting for the first assignment's completion; actual evidence dependencies
remain explicit joins.

Reuse a healthy binding through its native continuation ID; assignment completion
makes it idle, not retired. Check that its effective grants and leases still
cover the new brief. If the child is stale, over its useful context, or cannot
meet the brief, make rebinding explicit: quiesce the old generation, preserve
receipts and a bounded handoff, revoke or release its allocations, and admit
the new generation without silently transferring extra context or authority.
Attribute late results to the old generation. Closing the central scope ends
its live bindings and releases their resources; provenance remains, not a
machine-global worker or an inherited authorization.

Keep backend selection, persistence and enforcement details open. A future
prototype should demonstrate single-owner creation, scope-isolated lookup,
reuse of the same child, truthful blocked/degraded reporting, and a rebind that
releases the previous allocation without widening permissions. No such runtime
checks were performed for this note.
