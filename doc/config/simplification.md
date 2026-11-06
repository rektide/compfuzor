---
type: SimplificationPlan
title: Simplifying Compfuzor configuration internals
description: Delete transitional renderers and compiler rewrites while preserving the working context, delivery, status, and domain contracts.
resource: /doc/config/simplification.md
tags: [compfuzor, config, zim, block-in-file, vite-plus, simplification]
status: draft
generated: { by: model:unknown, at: 2026-09-13 }
modified: { by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-11-06 }
verified: { by: unverified }
stale_after: 2026-10-13
sources:
  - resource: opencode://ses_e509da877ffeYq3fM5EX3ClEXo
    title: Implement upstream render-input and remove Zim temporary projection blocks while preserving paired preflight and direct-template installation
  - resource: opencode://ses_e53aca82fffevaNEXyE5i6VBwu
    title: Replace Zim token substitution with upstream block-in-file projection and verify both loader variants
  - resource: /tests/zim/activation.test.ts
    title: Real block-in-file and Zsh projection, quoting, health, and failure fixtures
  - id: toolkit
    resource: /doc/config/consumer-toolkit.md
    title: Current consumer configuration contract
  - id: deployment
    resource: /doc/config/log.md
    title: Live deployment and runtime packaging evidence
  - id: block-in-file
    resource: https://github.com/jauntywunderkind/block-in-file/blob/main/README.md
    title: Managed block read, envsubst, validation, and additive capabilities
---

# Simplifying Compfuzor configuration internals

## Position

The current implementation works, is tested, and is live. It is also harder to
understand than it should be. Several rounds solved real behavioral problems by
adding layers before the final shape was visible. The next work should remove
those transitional layers—not introduce another generalized framework.

Preserve these product contracts:

- one configuration recipe can bind to different user/system contexts;
- `user` is the ordinary default and playbooks may choose another;
- one fixed action-command set, with runtime context and strategy selection;
- linked or copied inputs, local assembly, and whole-output publication;
- status accepts healthy copies and links and explains local/weird states;
- explicit operations are permissive; directories and donor aliases remain the
  small essential refusal cases;
- no automatic pruning or ownership database;
- LINKS owns its durable declaration lifecycle while sharing delivery effects;
- Zim's dual channels/caches/loaders remain Zim behavior;
- Mise's independent blocks remain independent.

Everything else is open to deletion.

## 1. Delete the custom Zim substitution engine

**Custom renderer deleted on 2026-11-05; temporary projection eliminated on
2026-11-06. Repository verification only; no live deployment in either pass.**
[`activation.ts`](/files/zim/activation.ts) no longer implements the custom
`@@ZIM_*@@` language: token scanning, cardinality checks, replacement loops,
unknown-token checks, and template-newline normalization are deleted.

The promoted [`zim.opt.pb`](/zim.opt.pb) loader templates use ordinary unbraced
`$COMPFUZOR_ZIM_TEMPLATE_*` placeholders. Compfuzor supplies five
Zsh-quoted values (cache home, config output, legacy pattern, controller, and
emergency module) through the child environment. `block-in-file
--envsubst=non-recursive` expands only those exact supplied names, using its
exclusion regex as an allow-list. Runtime `$ZIM_*` expressions remain untouched,
even if defined in the installing process. Unbraced template references avoid
the upstream implementation's braced-then-unbraced replacement stages revisiting
literal dollar expressions inserted inside quoted paths.

Install and status share the same upstream arguments and environment. Projection
now captures `block-in-file --render-input` stdout and passes those exact bytes
to `zsh -n` stdin. Both channels finish render/syntax preflight before installation
can touch either loader. The temporary directory, managed-block staging, readback
subprocess, and cleanup are deleted. Actual installation still reads the template
file directly with the same arguments/environment, not a rendered payload over
stdin: upstream stdin line reading normalizes line endings and drops the final
separator. Status compares projected bytes with `--read` and never rewrites the
live loader. Startup/cache behavior is unchanged.

This requires the upstream render-input implementation, prepared as block-in-file
**1.3.0**, before deploying the rebuilt runtime. The operation shares install's
preparation function; Compfuzor has not acquired another renderer. The
[upstream contract](file:///home/rektide/src/block-in-file/doc/render-input.md)
documents target-free behavior, option restrictions and native stdin semantics.
Upstream ticket: `bif-render-input`.

[`tests/zim/activation.test.ts`](/tests/zim/activation.test.ts) covers both actual
channel templates, quote/space/backslash/dollar-bearing paths, hostile inherited
variables, channel overrides, anonymous zimenv cleanup, emergency and legacy
paths, install/status byte agreement, newline boundaries, and missing/malformed
templates leaving both loaders unchanged. It also verifies the two render-only
invocations precede installation and proves install/status need no writable
projection temporary directory. The real-Ansible
[consumer lifecycle fixture](/tests/integration/zim_consumer.test.py) exercises
user and explicit system contexts and the packaged runtime.

## 2. Stop emitting an old command model and rewriting it

**Completed in the repository on 2026-09-14.** `config_compile.py` now emits
the final internal runner, processor, processor leaves, and recipe links
directly. `config_context_compile.py` no longer contains
`_internalize_config_bins()` or string/path rewrite knowledge. Legacy
per-recipe and toggle wrappers are not emitted; canonical enable/disable remains
available through the fixed `config-inputs.sh --context canonical` interface.

### What is wrong now

[`config_compile.py`](/library/filter_plugins/config_compile.py) still emits the
old runtime surface (`config.sh`, processor wrappers, per-recipe commands, and
per-recipe status commands). Then
[`config_context_compile.py`](/library/filter_plugins/config_context_compile.py)
calls `_internalize_config_bins()` to:

- rename old paths;
- remove obsolete public commands;
- rewrite command strings;
- neutralize bypass on the renamed internals;
- emit the actual fixed action surface.

That is a migration adapter running inside every compilation. It makes both
files lie slightly: the first does not describe final output, and the second
must know exact strings produced by the first.

### Better shape

Split responsibilities directly:

```text
compile_config_recipes()
  -> normalized recipes, remotes, required dirs/packages

compile_config_runtime()
  -> final internal runner/processors, built JS bundle, fixed action symlinks,
     status record, and canonical/default contexts
```

`config_compile.py` should stop emitting legacy BINS entirely.
`config_context_compile.py` (or a renamed final-runtime compiler) should emit the
current shape directly. Delete `_internalize_config_bins()` and every string
replacement it contains.

This does **not** mean porting Python to TypeScript. These are Ansible controller
filters. The simplification is removing a translation step, not changing the
controller language.

### Evidence before removal

- exact generated bin/spec snapshots before and after;
- fixed action symlinks and internal processor links are unchanged;
- context-free canonical CONFIGS still assemble during playbook execution;
- remote/toggle rebuilds use the fixed command bundle;
- bypass remains only at typed ordinary-install boundaries;
- no per-context/per-recipe wrappers return.

## 3. Finish the Vite+ deployment boundary

CONFIG, Zim, LINKS, and config-remote now dispatch through one built
`compfuzor-runtime.mjs` artifact while retaining domain-grouped source and
stable command aliases.
Remaining raw TypeScript deployments are separate legacy surfaces:

- kernel status reporters;
- Repart/Mkosi runtime;
- MCP drop-in adapters (removed in favor of JSON input placement and
  `config-remote.mjs`; previously deployed copies are not pruned automatically).

Move the remaining ones one domain at a time into the existing Vite+ multi-entry build. Each
slice should replace raw BINS records with one built executable and prove its
embedded/imported use case. Do not create another package, bundler, or build
configuration per domain.

The target-side rule should become simple and testable:

> Compfuzor deploys shell scripts, data/spec files, and built JavaScript—not
> Python plugins or TypeScript source.

## 4. Reduce specification overlap only after the first two deletions

`config.spec.json`, `zim.spec.json`, and `links.json` are separate because they
express different contracts. Do not merge them into a universal plan.

Custom substitution and compiler rewriting are now deleted. A separate
reassessment can inspect duplication again. Likely safe improvements include:

- one public compiled path-selector module on the controller;
- one runtime context-selection helper (already shared by CONFIG and Zim);
- Zim references to config-context outputs instead of repeated resolved values
  where no independent Zim meaning exists.

Do not generalize Zim channels, systemd scopes, Rust installs, or status rows to
make the JSON documents look symmetrical.

## 5. Keep user-facing output concise

The source modules were recently split into coherent responsibilities and all
Node CLIs now use `node:util.parseArgs`. Preserve that improvement.

Further usability work should be observational rather than architectural:

- one-line synopsis before detailed status tables;
- action-specific examples in `--help`;
- `list` output that names context, recipe, destination, and current
  representation without requiring JSON;
- errors that name the selected context/action before the stack trace;
- a generated-command inventory available without reading `bin/` manually.

Avoid aliases for every combination and avoid an omnibus interactive wizard.

## 6. Deliberately prune proven migration residue

No-prune remains the automatic policy. A human may still deliberately remove
artifacts proven unreachable after a successful migration. The residue found
during this migration is recorded in
[`log.md`](/doc/config/log.md#migration-residue-observed-before-the-explicit-prune).

Before manual removal:

1. verify no current command symlink or generated compositor references it;
2. run current direct and aggregate status successfully;
3. remove only the enumerated files/directories;
4. rerun status and command help;
5. record the exact deletion in the deployment log.

This is a migration operation, not a precedent for automatic reconciliation.

The enumerated 2026-09-13 Zim/Mise residue has now been removed following this
procedure. See the [deployment log](/doc/config/log.md#deliberate-migration-prune).
The automatic no-prune policy remains unchanged.

## Recommended order

1. Zim projection now delegates to `block-in-file`; retain the shared managed-block
   provider as a separate inquiry, not a prerequisite for this completed deletion.
2. Use the attributed read-only runtime catalog to inspect current actions and
   flow order; legacy shell compositors remain execution authority.
3. Introduce native plural `composition` declarations through ordinary tracer
   cases, beginning with global-bin LINKS.
4. Migrate remaining TypeScript domains into the one Vite+ runtime one domain
   at a time.
5. Reassess spec duplication after the completed renderer/compiler deletions and
   relevant tracers; do not infer authorization for a universal spec.

The test for every step is the deletion test: if removing the layer merely moves
the same complexity elsewhere, stop. If it eliminates a language, translation,
or interface that callers had to understand, keep the simplification.

## Cross-references

- [`README.md`](/doc/config/README.md) is the short entry point this plan was
  missing.
- [`consumer-toolkit.md`](/doc/config/consumer-toolkit.md) defines behavior that
  simplification must preserve.
- [`log.md`](/doc/config/log.md) records the live proof and stale artifacts.
- [`command0-review0.solx.md`](/design/config-context/command0-review0.solx.md)
  records transaction, bypass, status, and stdout corrections that must not be
  accidentally removed as “complexity.”
- [`systemd-links0.solx.md`](/design/install-context/systemd-links0.solx.md)
  explains why shared copy/link delivery does not justify universal context or
  install machinery.
