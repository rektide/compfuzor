---
type: Design
title: A prepared seed slot you can walk away from
description: Mounted candidate contract, ownership of evidence, failure boundaries and qualification for increment C.
resource: /design/seedctl/prepared0.gpt62ast.md
status: draft
generated: {by: 'model:openai/gpt-6.2-astra', at: 2026-11-20}
sources:
  - resource: 'opencode://ses_e0beb1e55ffeJ20lDaEciOpJeK'
    title: Operator commission, current-code trace and implementation handoff
  - resource: /design/seedctl/primitives0.gpt62ast.md
    title: Primitive contracts and the later paired selector
  - resource: /doc/mkosi/seedctl-roadmap.md
    title: Milestone and acceptance order
  - resource: /files/repart/repart.ts
    title: Existing slot claim and prepared-empty copy/reflink behavior
  - resource: /files/seedctl/provision.ts
    title: Mounted first install and v1 commit sequence
  - resource: /files/seedctl/boot.ts
    title: Bundle checks and the actual ESP staging effects
  - resource: /files/seedctl/devices.ts
    title: Whole-disk and mount binding
  - resource: /mkosi.src.pb
    title: Guest and host toolkit packaging
  - resource: /repart.opt.pb
    title: Independently installed repart executable
---

# A prepared seed slot you can walk away from

On a booted seed, a full install currently passes through a `ready` checkpoint on the way to selecting a boot pair. Returning early there would strand the caller: a second `provision` rejects that very checkpoint, and starting it originally required a blank target and another send. Instead, start where the operator already is: **I have a read-only tree on the destination. Make a writable child. Let me decide separately whether to personalize it for this disk and stage its boot files.** Each command returns its evidence, releases the lock and exits. The end of any successful command is useful.

## Which operation owns which fact?

| Operation (explicit mounted inputs) | Writes and durable success evidence | What the next caller must check |
| --- | --- | --- |
| `slot install --top T --from RO --generation DATE --flavor F --arch A [--tag TAG]` | Native writable snapshot at `root/F/A/DATE[-TAG]`; adjacent repart-compatible completion record. Return filesystem UUID, source local UUID and relative path, slot UUID/ID/path and observed default before/after. A plain RO subvolume is sufficient. | Actual same-FS RO parent and RW slot with that `parentUuid`; a unique completed snapshot install for this slot. An old path or `receivedUuid` alone cannot prove local parentage. |
| `slot configure --disk D --top T --esp E --slot SLOT --profile seed-first-install` | On a fresh, unselected seed candidate only: create `/efi`, mask healer, replace fstab, arm offline identity, verify, flush. Persist configuration evidence outside the slot tied to actual disk/partition IDs, slot and policy. | Re-observe disk, slot, parent, effective fstab and mask, identity and mount restrictions before accepting configured state for staging. |
| `boot stage --disk D --top T --esp E --slot SLOT --boot BUNDLE --entry EXACT.conf` | From configured slot and its RO parent, hash and validate the Type-1 entry, kernel, initrd list and architecture-specific loaders. Stage on a **blank ESP**, flush, verify all destination hashes plus temporary entry/pin. Publish a ready record outside the slot and print its ID/path. | Ready means boot files and config checked at this time. Both actual selectors and files must be re-read for any later selection. |

For the mounted seed profile, requiring explicit `--top` and `--esp` even at configure is an intentional compromise: [observeTarget](/files/seedctl/devices.ts) already proves both belong to the reviewed offline GPT disk and excludes foreign mounts/holders. Configure only reads the ESP. Derive arch/parent from checked slot facts, or accept them explicitly and require an exact match. No directory scanning for a plausible parent. Standalone snapshot installation needs neither a disk profile nor any boot files. Reuse real validators (including valid calendar dates); neither CLI environment defaults nor `latest` can silently pick seedctl's candidate.

## One shared implementation, two levels of policy

Extract an import-safe mounted slot operation from [repart](/files/repart/repart.ts). Keep its CLI as an adapter for name/environment resolution, printing and reporting errors; importing the operation must neither run a CLI nor probe paths relative to argv. Repart's `snapshot` may accept a local RW source; seedctl explicitly requires RO. Repart's `auto`, `copy` and `reflink` may populate an empty **subvolume**, and `latest` continues to skip tags. Keep existing version-1 adjacent records and refusal on partial/occupied slots. Add seed-specific binding facts where needed; missing fields in historical records do not grant permission to configure. Package **one source** at whatever relative imports both installed layouts require; test the independently installed repart, the rendered guest kit and host wrapper, including a real dispatch that imports the module.

`provision` calls the shared install, config and stage operations under its existing lock with an in-memory verified context. It still owns its v1 checkpoint, pending and selected receipts; it must not fabricate a standalone candidate or open its own lock twice. Reuse its activation sequence and public receipt format. Factor policy helpers out of the CLI/composite, rather than using `seedctl` to spawn `repart` or the other way around. No dependency on formatting, `systemd-repart` state, or mkosi build trees for a Btrfs-only caller.

## Custody, interruption and scope

* **Serialize by real target.** Reuse the existing flock on the open ID-5 directory, not a global mountpath string. Re-bind the open mount and target facts after acquiring the lock and across effect/verification boundaries. Share the adjacent exclusive slot claim with repart. The operator supplies quiescent, trusted trees and devices; unrelated root tools do not honor advisory locks. Constrain paths to the top; parent directories and record leaves must not be symlinks, aliases, nested mounts/subvolumes or writable by an untrusted user. Do not construct privileged write paths from unchecked JSON. Check snapshot output and selector before publishing success.
* **Separate population from permission to personalize.** A `complete` copy/reflink record, an arbitrarily named subvolume or a previous configure attempt is insufficient. A standalone fresh-install configure/stage requires observed default ID 5, no selected entry/pin, no conflicting legacy `.seedctl-first-install` state, no other use of the target, and a candidate whose ownership and filesystem lineage can be verified. Validate target, offline root and proposed writes before the first config edit (including the mask/fstab parents, not just `/etc/machine-id`). State changes after install must not let a substituted slot, moved parent or now-selected slot pass. Never infer that an offline installed machine should be re-identified.
* **One exclusive claim per phase and candidate.** A narrow implementation is an owned, private directory under the top keyed by slot UUID, with separate records for configure and stage. Flush exclusive attempt intent **before** effects. After effects and readback, durably publish completion for that attempt. An unfinished/failed attempt blocks a rerun of that phase; report paths and retain partials. Prevent duplicate work even if two commands start with the same observed state. Expose read-only inspection via the returned records and documented native probes; full target `status` is the next milestone. A record is evidence, never an executable plan. Use top-relative paths and stable UUID bindings across calls; an attempt may record mount IDs for diagnostics but only pins them during that invocation.
* **Inspect what will boot.** Today's `inspectBundle(source, ...)` checks an immutable source. Also check the *writable slot* still contains the corresponding modules directory, matching kernel and loader; compare the two manifests by relative paths, hashes and lengths rather than absolute source strings. Recheck after stage. A missing module tree or changed kernel must refuse readiness even when the immutable parent and external bundle match. Capture the exact temporary entry/pin paths and payload hashes for a future selector. Bound the ESP capacity preflight. The canonical fallback EFI executable is firmware-discoverable on a blank disk: the guarantee is **unchanged Btrfs default, no published BLS entry, no loader pin, no EFI variable write**, not invisibility to firmware or a boot test.
* **Be explicit about how to continue.** C stops at a prepared candidate on a mounted disk. The current all-in-one `provision` is still for a *different, blank* destination; rerunning it is not a way to adopt the candidate. A later paired selector can consume the ready evidence after full revalidation. No root-only flip masquerading as activation, saved plan ID, automatic cleanup, update identity policy or `--until` resume protocol in C.

## Release checks for Sol

1. Existing repart prepared-empty/copy/reflink/auto, partial record refusals and `latest` tests stay green. Exercise imports from actual rendered locations. Typecheck; use CLI help and a non-help dispatch to catch missing payloads.
2. On **new disposable loop-backed files only**, install from a non-OS RO tree with neither GPT nor ESP. Read back RO parent and distinct RW child with `parentUuid` equal to the local parent UUID; compare bytes, observe unchanged default, and inspect completion. Reject RW source, preoccupied slot/record, unsafe parent and same slot replay.
3. On a formatted disposable seed target, use an actual receive and tagged slot; record default and empty pin before and after each stop. Confirm config and identity changed in the child only. After stage compare all boot bytes and confirm no published `.conf` entry, no `loader.conf`, ready evidence names the real slot. Run the existing v1 composite on its own fixture and verify its selected receipt.
4. Demonstrate fail-closed boundaries: stale/substituted slot or record, selected slot, legacy state, dirty ESP, changed candidate kernel, repeated or interrupted config/stage, changed mount/lock contention as feasible. Check no false success record or selector change. Report exactly which tests ran, any unqualified kernel/render path, and residual paths after injected failure. Do not format host storage or refresh a physical USB.
