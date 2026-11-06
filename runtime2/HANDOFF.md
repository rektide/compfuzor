---
type: ImplementationHandoff
title: Runtime2 — independent native host checkpoint and fresh-session review
description: Exact second-build architecture, owned commits, executable receipts, constraints and next substantial review boundary at the commissioned context rollover.
resource: /runtime2/HANDOFF.md
status: checkpoint
generated: { by: "model:openai/gpt-6.1-sol#xhigh", at: 2026-11-06 }
sources:
  - resource: opencode://ses_e505c1b8bffeIbcdLOrOz2Sh5Q
    title: playful-knight — first implementation and preserved transaction/cancellation evidence, handed off at 249583 final measured context
  - resource: opencode://ses_e5023b12dffeoQjvNuIngxnHw7
    title: sunny-moon — independent hosts, typed services/errors, stable resources, executable entries, component images and isolated retained providers; measured 231129 before this handoff
  - resource: /design/runtime-direction/runtime2-review0.gpt6a.md
    title: Parent review and five-part commission pursued by this fresh session
  - resource: /design/runtime-direction/runtime2-commission0.gpt6a.md
    title: Original bold experiment, ownership and rollover boundaries
  - resource: /runtime2/README.md
    title: Current runnable guide and public authoring/entry contracts
  - resource: /runtime2/design/learning0.gpt61sol.md
    title: First independent learning argument, preserved unchanged
  - resource: /runtime2/design/learning1.gpt61sol.md
    title: Second construction's changes, failed assumptions, demonstrated properties and remaining costs
---

# Runtime2 handoff — ROLLOVER REQUESTED

**Parent review, then a fresh Sol xhigh session if continuing.** Do not resume this
session or redo the corpus survey. This session is `ses_e5023b12dffeoQjvNuIngxnHw7`
(`sunny-moon`); parent is `ses_e5094afe9ffebi5LDbkqt5UVmu` (`cosmic-rocket`). Latest
measured active context before this handoff: **231,129 tokens**, 27% of nominal 850k,
no compaction boundary. This is a provider-reported active request measurement,
not lifetime spend; the final return may contain a slightly later measurement.

The commissioned independent-host pursuit now has a coherent broad implementation
and **50 passing tests**, not just an API proposal. No known failing check remains.
The parent should assess the architectural costs and choose the next substantial
pressure rather than assume the whole runtime design is finished or adopted.

## Scope and predecessor

- Owned changes are **`runtime2/` only**. Original runtime, ordinary/numbered
  playbooks, live services and shell wiring were not changed.
- Existing `.beads/interactions.jsonl` and `.beads/issues.jsonl` changes remain
  unrelated and uncommitted by this session. Parent-owned design docs were not edited.
- No extra subagent, push, squash, `jj edit`, live manager call, boot/mount/disk action,
  global install, automatic prune or actual dependency-directory relocation occurred.
- The prior build's argument remains in `design/learning0.gpt61sol.md`. Its earlier
  handoff is preserved in commit `c91aa568`; original code checkpoints were
  `3ebb202e`, `b69c6b1e`, `419142de`, `38729623`. Parent review: `c3997558`.

## This session's owned checkpoints

| Commit     | Coherent result                                                                                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `5e5bed07` | Generic domain error/service channels, per-occurrence handler dispatch and reconstructed CONFIG instance tokens                                                                             |
| `ce407efa` | Independent host/module assembly; workshop as consumer; bound member/collection executables; local execution separated from offline target                                                  |
| `844abd09` | Config-fed discovered component workloads, typed child products and host-validated offline service image; corrected service inference                                                       |
| `d16680fa` | Retained bundled provider/module/resource closure, pre-import verifier, real duplicate-runtime/dependency isolation tests, provider selection and exact executable publication verification |
| `4ca8d71f` | Full publication-binding mismatch rejection before collection work; empty comparison baselines reject rather than assume unchanged                                                          |
| `a87bc86b` | Intended service account in unit material and admission-time rejection of unsupported user-audience composition                                                                             |
| `7e87c1d4` | Owner-private publication manifests and member request data, with mode checks on the actual executable path                                                                                 |

The documentation checkpoint containing this handoff follows these code commits;
its exact ID is supplied in the final return. No squash or publication is intended.

## Architecture to load next

### Kernel, services and lifetimes

- `core/program.ts`: public `Program<I,A,O,E,R>` still pairs a real Workflow with
  codecs/admission/body. `E | Fault` is the error channel. Constructor inference
  joins admission-only and body service requirements while removing managed body
  services; don't put an uninferable `Exclude<R,…>` back into admission's signature.
- `core/session.ts`: one engine lease per active session remains. Registration
  installs a dispatcher, not the first resource/service instance. Each executing
  occurrence supplies its own services/handler; parent native instance/scope keys
  are not copied into the child. Native raw `.execute` is still lower-level.
- `core/activity.ts`: typed domain errors/services work through actual Activities.
  Existing forced finite cancellation and no automatic Activity mutation retry remain.
- `config/operations.ts`: factory instances share a trusted implementation token and
  stable schemas. Same resource ID can be reconstructed with new recipes/bytes;
  per-occurrence dispatch prevents first-instance capture. Workshop resource IDs no
  longer embed occurrence strings. Arbitrary equal Program IDs still conflict when
  their implementation tokens differ. Catalog duplicates are still errors.
- `host/session.ts`: generic empty session convenience, new scoped memory engine per
  call. `host/assembly.ts`: selected module acquisition, init, catalog and memberships.
  Host/catalog/session/ticket lifetime checks reject expired use. Layer lifetime is
  still the author's responsibility for captured native callbacks.

### Modules and executable entries

- `host/contract.ts`: explicit ABI/capabilities, optional named file resources and
  actual Invocation/Effect identity checks before registration. Trusted imports can
  execute JS; this is compatibility checking, not sandboxing.
- `discovery/modules.ts`: normal source imports plus entry-byte observation. Source
  transitive imports are mutable. `Catalog.add(definition, services)` closes a typed
  service context at the heterogeneous discovery boundary only.
- **`cli/entry.ts` is executable; `cli/main.ts` is importable host logic.** Empty
  host has no workshop imports/init. Explicit modules, workload and file targets,
  tools, bound manifests, native `invoke`, member and collection calls share admission.
- `examples/workshop-host.ts` owns original workshop init and demo. Tests needing
  that personality import its convenience host, not the generic CLI session.
- `discovery/publication.ts`: retained `actions.d` JSON plus genuine `members.d/<id>`
  and broad/narrow `bin/<collection>` executables. Physical host/entry bytes/modes
  are inventoried and verified; pinned old entries still execute after redeploy.
  `host.json` is 0600; scripts 0700. Binding overrides and CLI collection retargeting
  reject. Mutable external `local.d` is separate from pinned generated selection.

### Independent unlike program and targets

- `components/repository.ts`: scoped real project file handle, typed configuration,
  late declaration/source discovery, graph closure, cycles/missing-component errors,
  typed profile lookup and source observations.
- `components/programs.ts`: stable planning/profile/build/compose definitions;
  explicit imported profile-error recovery; child workload bindings; CONFIG future
  result → real compiler; dependency product digests in settings; package/material
  handoff → offline image consumption → real host validation.
- `components/module.ts`: independently authored host consumer acquiring repository
  and image services with Layers. It imports neither example nor CLI code.
- `images/target.ts`: a domain-owned image address/service with architecture,
  audience/account, independent of the kernel's default file target. Execution remains
  local while tools validate an offline tree. Account becomes `User=` material,
  not process UID/chown authority. System-audience/native architecture only; user
  composition rejects at admission. No manager capability or activation is supplied.

### Provider profiles and selection

- `provider/source.ts`: copied source without a hardcoded list of domain dirs;
  explicitly mutable shared dependency link, retained only as a development profile.
- `provider/retained.ts`, `pack.ts`: build-time esbuild, normal resolution, observed
  source/dependency inputs and declared asset copying. Delivers no dependency tree.
- `provider/verifier.mjs`: standard Node bootstrap, checks ABI, root, inventory,
  bytes/modes and closure identity before importing any host/npm code. Not a magical
  loader. Node/tool/OS resources remain external. Relocation is not transparent.
- `provider/descriptor.ts`: explicit source/retained profiles and SHA-512 baseline.
- `provider/selection.ts`, `choose.ts`: optional changed → canonical → deployed
  probes, then **one** selected launch. A selected operation's rc 29 is preserved
  through API and executable CLI; fallback is not attempted after effects.
- Only new dependency: scoped build-time `esbuild` in `runtime2/package.json`, lock
  and scoped workspace build approval. The first install hit pnpm's explicit script
  approval policy; the final frozen install succeeded with only esbuild approved.
  Root dependencies/lock were not changed. Runtime delivery does not need esbuild.

## Verification and real retained receipts

Final commands from `/home/rektide/src/compfuzor`:

```sh
pnpm --dir runtime2 install --frozen-lockfile
pnpm --dir runtime2 check:type
pnpm --dir runtime2 check:style
pnpm --dir runtime2 test
node runtime2/examples/direct.ts
node runtime2/examples/components.ts
node runtime2/examples/retained.ts
```

Results: frozen install passed; typecheck passed; scoped formatter/type-aware linter
passed without warnings; **50/50 tests passed**. Node strip-only compatibility is
now checked by `erasableSyntaxOnly`. Owned README/learning passed `rkt check --okf`;
the handoff receives the same final explicit-file check before its commit.

Latest retained demonstrations (after `a87bc86b`; the final `7e87c1d4` privacy
correction also passed the affected host and retained-provider tests):

- **`/tmp/opencode/runtime2-demo-R9uMif`**: binary prints `Hello from native runtime2`;
  binary and offline copy digest
  `7fbc85abeb9af70949981f597926423d9f5d17d3da45838b06a6c93b6340ff11`.
  Fresh shell prints `Hello from collaboratively selected runtime2`. Receiver
  outcomes: updated, failed-before-commit, committed-uncertain, updated.
- **`/tmp/opencode/runtime2-components-XZSDc6`**: discovered database/web/unused;
  selected dependency closure database/web; distinct child workload IDs; real products
  consume generated settings. Offline system units include intended `User=root`;
  `systemd-analyze verify --root=…` accepted. `result.json` and journal retained.
- **`/tmp/opencode/runtime2-retained-DuwLcJ`**: provider with **5 retained closure
  files**, **341 observed input/baseline entries**, native asset/components/workshop
  modules. `result.json` is the component image result; `workshop.json` is a complete
  independent original workshop under another explicit target. Provider root:
  `provider/generations/46f3736b-e1bc-440b-94ba-1f9e29ff9397`; revision starts
  `646634b47cff9eef3f4ad6ee37b05c45` (full identity in its `provider.json`).

These are retained local evidence, not permanent fixtures, deployed health or live
adoption. Tests independently build disposable copied source/package fixtures, reject
actual duplicate SDK identity and incompatible fixture Effect versions, make both
fixture source/dependencies plus the original asset unavailable, then run the retained
component image, asset consumer and published member. Actual checkout dependencies
are never renamed. Corrupt retained JS rejects before import.

Other meaningful tests retain the prior CONFIG rollback/interruption, receiver slot
restoration, shell quoting, full-known-frontier guards, future-result rejection and
journal-secondary behavior. New tests cover repeated reconstructed resources, typed
Workflow/Activity recovery, service acquire/release counts, concurrent separate hosts,
late graph cycles/stale observations, image partial-validation failure, unsupported
audience admission, executable generation retention and binding mismatch rejection.

## Remaining limits and next coherent pursuit

1. **Finite profile, not durable replay.** Preserve the actual rc.118 finding:
   graceful `interrupt()` did not cancel the active process; forced `interruptUnsafe`
   with structured managed children/scoped spawner is tested. Detached workflows,
   compensation, general descendant cancellation and general concurrency are not promised.
2. **Provider retention is not hermetic/authenticated.** Interpreter, compiler,
   validator, OS libraries and workload are external. The descriptor/install owner
   is the trust anchor. Source transitive imports are mutable; retained external
   modules must be bundled into the same SDK identity. No source-global loader.
3. **Policy baseline is practical, incomplete lineage realization.** SHA-512 observed
   absolute origins and selected package manifests are useful for that source location;
   they are not a rebased relative source-set/resolver-lock manifest. Native imports
   may have trusted import-time effects. Pinned publication and editable preference
   are explicit different profiles.
4. **Domain transaction extents differ.** CONFIG's bounded commit/restoration is
   preserved. Package/image install is selected-entry publication; final validator
   failure is partial and old/unselected files remain. No automatic prune/repair,
   crash atomicity, all-writer isolation, source sandbox or blanket secret-safety claim.
5. **Public source package distribution is not settled.** Native source imports and
   same-bundle modules work. A separately packaged SDK/module ABI/dependency distribution
   deserves a real external author/consumer test, not arbitrary duplicate bundle acceptance.

The five-part parent pursuit has substantive evidence now. Recommended next gate:
parent architectural review of `learning1`, then commission an external-author/package
consumer or another genuinely different authority domain if useful. Do not simply
grow more branches in the component example or silently introduce live manager/disks.
The current boundary is coherent enough to stop and choose. Keep the new learning
argument and prior evidence independent; no acceptance or migration was implied.
