---
type: DesignBrief
title: Audience policy grain and named-family authoring
description: Operator-directed resolution of the Oct-31 user-only availability erasure — cap kept as a deliberate statement, mixed-scope playbooks widened, build/install authored as named subsystem families.
resource: /design/action-audiences/composition0.glm53m.md
status: draft
generated: { by: "model:zai-coding-plan/glm-5.3#max", at: 2026-11-02 }
verified: { by: unverified }
sources:
  - resource: opencode://ses_e66a9bccdffewi14kZRkTLK5tB
    title: Operator ruling on the cap, bare-verb default and named-leaf authoring; research and landing
  - resource: /design/action-audiences/intent0.gpt61sol.md
    title: Original audience intent, including the unresolved availability-policy question
  - resource: /doc/actions/README.md
    title: Maintained action contract gained the composition-tiers section
  - resource: /library/filter_plugins/action_audiences.py
    title: "Compiler: offered = policy ∩ plans; root grammar; family grouping"
  - resource: /library/filter_plugins/bin_composers.py
    title: Two-tier scope/subsystem compositor both lanes reuse
  - resource: /opencode.src.pb
    title: Widened declaration and reshaped build/install leaves
  - resource: /mcp-cli.src.pb
    title: Widened declaration and reshaped build leaf
  - resource: /kanata-dial.etc.pb
    title: The mixed-scope declaration precedent this ruling adopts
  - resource: /design/opencode-config/assembly0.gpt61sol.md
    title: Wave whose "policy appropriate to the whole playbook" guidance the declaration contradicted
---

# Situation

The Oct-31 V2-facet split added `ACTION_AUDIENCES: {available: [user]}` to
`opencode.src.pb` and `mcp-cli.src.pb`. Both playbooks also author
system-scoped build/install work, and offered audiences are computed as
`policy ∩ plans`, so fresh deploys silently lost their build and install
families. A first repair proposal (widen the declarations, add `fail()` on
authored roots outside `available`, add tests) was rejected by the operator:
guarding was a mechanical fix that dodged the intent question, and legacy
concerns were explicitly out of scope.

# Ruling

- **Keep the global cap.** `available` stays a deliberate authoring statement
  ("no system operations here"), not a guarded invariant. The silent-vanish
  failure mode remains representable and is accepted; the cure is this
  document and the README's composition-tiers section, not a louder error.
- **Widen mixed-scope playbooks** to the kanata-dial precedent
  `{default: user, available: [user, system]}`. amp keeps
  `{available: [user]}` — with pure-user work its output is identical either
  way, so the declaration is now purely a statement of intent.
- **Bare `install` means user** for opencode; the binary links stay explicit
  `install-system.mjs` / `install-opencode-system.mjs`.
- **Named composing leaves are the authoring convention** for build/install
  work: `build-opencode.sh` / `install-opencode.sh` with `subsystem: opencode`.
  Bare roots remain only for legacy body semantics (`$0`, exported state,
  `late` blocks).

# Analysis

Audience is a property of work: every leaf carries a scope (declared or
filename-inferred) and every typed domain contribution binds its own audience
through its contexts. The only global thing in the mechanism is the `available`
cap. Since offered audiences are `policy ∩ plans` and plans are ground truth,
a global cap narrower than the work can only ever be:

- **redundant** — pure-user subsystems already emit user-only families under
  the default both-audiences policy (niri/umbriel/media-keys declare only
  `{default: user}`); or
- **destructive** — mixed-scope subsystems (build/install system, config
  user) lose families silently, which is what happened.

That is the entire space, which is why the erasure happened and why no guard
was added: the cap's legitimate use is deliberate hiding/orphaning, and the
operator chose to keep that power with eyes open rather than fence it.

The desired shape — bare aggregates composing named families — already exists
in both lanes. `bin_composers` builds scope compositors that invoke subsystem
compositors; the audience compiler turns each into a family whose plan
references named families as nested `{"kind": "action"}` steps. The opencode
V2 config work already shipped one (`apply-config`, composed by bare `apply`).
What opencode lacked was not the mechanism but the authoring: its build and
install were anonymous roots, the one shape confined to the bare family.

# Landed

- `opencode.src.pb`, `mcp-cli.src.pb`: declarations widened; `build.sh`/
  `install.sh` roots reshaped as `build-opencode.sh`/`install-opencode.sh`/
  `build-mcp-cli.sh` subsystem leaves. Verified compiled shape (real
  playbook render): `build-opencode-system.mjs` and
  `install-opencode-system.mjs` entries with exec plans over the authored
  leaves; bare `build` system plan `[exec build-mise.sh, action
  build-opencode]`; bare `install` user plan bridging
  `install-credential-user.sh`, `install-zim-user.sh` and nested
  `install-systemd`, system plan `[exec install-apt.sh, action
  install-opencode]`, default `user`.
- Integration tests assert the families materialize (`opencode_config`,
  `mcp_cli_config`); `opencode_instances` updated for the rename.
- `doc/actions/README.md` gained a "Composition tiers" section documenting
  the two-tier hierarchy, that `subsystem:` (not the filename) creates named
  families, the virtual compositor shells, and the root-vs-leaf authoring
  distinction including the silent-unoffered root hazard.

# Accepted hazard and follow-ups

- A future `{available: [user]}` over mixed work will again hide system
  families silently. Known, accepted, documented.
- Existing deployments keep stale `bin/build.sh`/`bin/install.sh` (no
  pruning, by design) until deliberately removed after a re-render.
- `tests/integration/opencode_instances.test.py` fails at
  `fs_srcs_too.tasks` ("link source DIR into OPT" over a missing src dir
  under `REPO_BYPASS`) — verified identical at the pre-change commit, so
  pre-existing and unrelated to this work; its assertions now expect the
  renamed surface once that failure is fixed.

# Cross-references

- [Original intent](/design/action-audiences/intent0.gpt61sol.md): the
  "precise availability policy still needs clarification" note this document
  resolves as much as it can without removing the cap.
- [Maintained contract](/doc/actions/README.md): composition tiers and the
  root/leaf distinction.
- [Index](/design/action-audiences/index.md).
