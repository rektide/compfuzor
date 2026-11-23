---
type: Design
title: Seedctl scope — folding in target-sync and the room to grow
description: What target-sync does beyond seedctl, what folding it in requires and should refuse, which neighbouring scripts overlap, and the growth the data-driven model should leave room for.
resource: /design/seedctl/scope0.glm54.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-23}
sources:
  - resource: 'opencode://ses_df5e89bbaffe4HyBYrSx2HWE01'
    title: Parent scope note; synthesis of the target-sync research lane with the shape and I/O designs
  - resource: /design/seedctl/io0.glm54.md
    title: The data-driven model this note fits the growth into
  - resource: /design/seedctl/primitives0.gpt62ast.md
    title: The ruling that the host sync policy is a policy, and that its flip never maps to paired activation
  - resource: /doc/mkosi/seedctl-roadmap.md
    title: The retirement gate for the host sync command
  - resource: /design/mkosi-kernel-sync/pipeline0.gpt62sol.md
    title: The earlier review of the host sync path and its findings
  - resource: /tests/integration/seedctl-native.sh
    title: The one test that exercises target-sync
---

# Seedctl scope: folding in target-sync and the room to grow

**Folding `target-sync` into seedctl is three additions, not a port.** The operator asked to look at it and at the wider scope of seedctl's growth. `target-sync` overlaps seedctl in most of what it does. What it has that seedctl lacks is common-parent adoption, a carry-forward policy for a clone that keeps its settings but not its identity, and a host-side record of what was sent to which target. What it does that seedctl should refuse to take over is automatic cleanup of a partial receive, and an implicit root-only flip. In the [data-driven model](/design/seedctl/io0.glm54.md) the fold-in is a named sequence of requests, which makes it the first example of a contributed task.

Facts about `target-sync` in this note come from a research lane and were not re-read by the parent; they are marked "per the lane".

## What target-sync is

Per the lane, it is a root-only script installed only by `mkosi.src.pb` as a host-kit binary. Its interface is `--name LABEL --target MOUNT` with `--source`, `--date`, `--config-from`, `--no-flip`, `--transport plain|encoded` and `--compress`, or `--seed SNAPSHOT` to adopt an existing pair without sending.

Its steps: check the target mount's compression; validate a host-side marker; snapshot the source read-only; send incrementally and receive; on any failure delete the partials; make a writable active slot; copy an allowlist of configuration; arm a fresh identity through `seedctl identity arm`; set the Btrfs default unless `--no-flip`; rewrite the marker and a receipt. It never touches the ESP.

Its state is the piece seedctl has no counterpart for. The marker `var/replication/<name>/.tree-sync.last` lives on the host and names the last snapshot sent to a given target filesystem. seedctl's lineage lives on the target (`.seedctl/transport/tip.json`) or in the operator's head (`update receive --parent`).

## Three additions

1. **Adoption.** `--seed` registers a host and target pair that already exists as the chain tip, with no transfer. seedctl's `replicate` accepts such parents but has no verb that records them, and `readTip` trusts only tips seedctl wrote (`update.ts:34-43`).
2. **A carry policy for a new clone.** `target-sync` copies `fstab`, `hostname`, `hosts`, `locale.conf` and the systemd network configuration from the current slot, then clears the identity. seedctl has two tested policies: `seed-first-install`, which generates the fstab and arms first boot, and `same-machine`, which preserves everything. This is a third: carry settings, reset identity. `primitives0:138` calls it "a policy, not transport semantics" and says it needs a decision about new clone versus same machine.
3. **A host-side lineage record.** A per-target pointer in the host store saying which snapshot was last delivered. With it, `next` can fill a receive's parent instead of the operator carrying it between commands.

## Two things not to absorb

- **Automatic cleanup.** `target-sync` deletes a partial receive on failure. seedctl keeps every partial as evidence and refuses to retry. For boot media, keeping the evidence is the tested choice, and the one its qualification rests on.
- **An implicit root-only flip.** `--no-flip` is the opt-out; the default changes one selector alone. `primitives0:175` rules that the flip is never mapped to paired activation, and `repart btrfs-default` remains the explicit tool for it. A folded-in sequence leaves the flip as a separate, explicit step.

One extra is optional: `--transport encoded` sends compressed frames. It is untested in `target-sync` itself, and no seedctl path needs it. The saved plan already models transport as data (`encoding: 'plain'` in `install-plan.ts:30`), so adding an encoding later is a compatible enum value, not a format change.

## What the fold-in would have to fix on the way in

Per the lane, the earlier pipeline review (`pipeline0.gpt62sol.md:36`, `72`) found that `target-sync` does not verify that the target is a `subvolid=5` mount, does not cross-check the host parent's UUID and read-only state, can collide signal exits with its own sentinel, and advances its marker under `--no-flip`. The fold-in should close these with seedctl's existing checks rather than carry them.

Coverage today is thin: one test, the tail of `seedctl-native.sh`, covers adoption, a plain incremental send, `--config-from` and `--no-flip`. The encoded transport, the flip itself and the compression guard refusals are not tested anywhere (per the lane).

## The shape of the fold-in

In the I/O model, `target-sync` becomes a task: a named sequence of request kinds with the operator's checkpoints kept explicit.

| `target-sync` step | Request kind in the model |
| --- | --- |
| marker validation | read the host-side lineage record |
| `--seed` adoption | a new adoption request, writing that record |
| snapshot, send, receive | `seed-replicate-request` or `seed-update-receive-request`, with the parent taken from the lineage record |
| active slot | `seed-slot-install-request` |
| configuration and identity | `seed-slot-configure-request` with the carry policy, or `seed-identity-request` |
| flip | left to `repart btrfs-default`, as a separate explicit step |
| marker and receipt | the lineage record and the result envelope's `records` |

That retires a bespoke marker format and a second implementation of send and receive. It follows the roadmap's gate: "retire the host sync command only once its common-parent adoption, config carry-forward and transport modes have tested equivalents" ([what can graduate together](/doc/mkosi/seedctl-roadmap.md#what-can-graduate-together)).

## Wider growth

**Neighbouring scripts, per the lane:**

- `machine-install.ts` overlaps seedctl but is independent: `tree-replicate` can send over ssh and `tree-install` writes to an arbitrary path. `primitives0:175` warns not to claim local parity replaces it. It is the place a remote target would come from.
- `seed-clean-install.sh` and its siblings are thin wrappers over the seedctl command line, and also import `boot.ts` for a manifest no command prints. They become shorter when the manifest is in the result.
- `identity.sh` is partly superseded by `seedctl identity arm`; its `--generate` mode is explicitly not portable.
- `image.sh` wraps mkosi and the repart renderer, and `depsolve.ts` does something seedctl does not. Neither overlaps.

**Room the I/O model leaves:**

- **More tasks.** A task is a sequence of request kinds. First install, same-machine update and the folded-in host sync are the first three. The [side document](/design/seedctl/tasks0.glm54.md) discusses how other scripts could assume them.
- **A remote target.** Where a request reaches its target is the `access` field. A managed mode over ssh is a new `access` mode, not a new command.
- **Another transport encoding** is an enum value.
- **Cleanup** stays explicit: a request that classifies and removes retained generations would be a command of its own, never a side effect.
- **arm64 rehearsal** is a gap in the updater, not in the model.

## Lean

Fold `target-sync` in, in this order: adoption and the host-side lineage record first, because nothing else depends on reading the old marker; then the carry policy as an explicit profile, after the operator decides whether its users want a new clone or the same machine; then the task definition, with the flip left explicit. Drop the encoded transport unless a use appears. Retire the script when its one test has moved.

What would change this lean: if `target-sync` is in use on machines whose boot pair seedctl does not own and should not own. Then it is a separate lane with a real reason to exist, and only adoption and the lineage record should move.

## Related reading

- [The shape assessment](/design/seedctl/shape0.glm54.md#how-it-ships) lists the concerns that exist twice in the toolkit.
- [Btrfs image delivery and root slots](/doc/btrfs/README.md) and [USB deployment](/doc/btrfs/usb-deployment.md) describe the flows `target-sync` serves, including adoption on the physical stick.
- [The transport review](/design/mkosi-kernel-sync/transport0.gpt62sol.md) records the evidence for plain over encoded delivery.
