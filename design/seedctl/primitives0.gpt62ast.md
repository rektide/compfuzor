---
type: Design
title: Seedctl from a booted seed, and as a kit of storage primitives
description: Implementation handoff for offline clone identity, verified local Btrfs replication, writable slots, paired boot selection and a short first-install path with reviewable stops.
resource: /design/seedctl/primitives0.gpt62ast.md
status: draft
generated: {by: 'model:openai/gpt-6.2-astra#high', at: 2026-11-19}
sources:
  - resource: 'opencode://ses_e0c3b0f3bffew8YAC9mn9j33Oj'
    title: Commissioned design wave; inspected the current implementation and consumers, selected increments and acceptance gates
  - resource: /files/seedctl/provision.ts
    title: Mounted blank-target contract, stream validation, state transitions and v1 reuse receipt
  - resource: /files/seedctl/boot.ts
    title: Type-1 entry closure, EFI architecture and artifact verification, blank ESP staging and publication
  - resource: /files/seedctl/devices.ts
    title: Mountinfo, whole-disk and same-device partition identity checks
  - resource: /files/seedctl/firstboot.ts
    title: Catalog and descriptor-anchored offline guards
  - resource: /files/mkosi/identity.sh
    title: Two distinct historical operations and the in-place machine-ID contract
  - resource: /files/mkosi/target-sync.ts
    title: Host-side marker, incremental send, active slot, copied policy and root-only flip
  - resource: /files/repart/repart.ts
    title: Format draft and write, definition renderer, loop and mounted-slot surfaces
  - resource: /mkosi.src.pb
    title: Installed tool entrypoints, mkosi profiles, generated kit documentation and payload ownership
  - resource: /pivot-bdr.srv.pb
    title: Standalone clone-reset payload and consumers of the repart kit
  - resource: /doc/mkosi/toolkit.md
    title: Build/runtime boundaries and prior A-to-B OVMF qualification
  - resource: /doc/mkosi/firstboot.md
    title: Audited Debian first-boot behavior and deliberate reset exclusions
  - resource: /design/mkosi-kernel-sync/pipeline0.gpt62sol.md
    title: Resume evidence, kernel bridge constraint, failure history and retention policy
---

# Seedctl: install a seed, or use one piece

**Ship offline identity and local RO replication first.** A rescue operator should be able to arm one clone without owning a disk layout. A backup job should be able to deliver a Btrfs snapshot without owning an OS image. An installer can use both and add the policies that make a particular disk bootable. Test each primitive by leaving out everything it should not need.

At checkout `02c68eae`, the [mounted first-install path](/files/seedctl/provision.ts) already installs A → B. It checks the four-partition seed GPT, accepts an immutable snapshot or retained receive, counts a full proto-2 stream, snapshots a writable slot via `repart`, configures it, stages a type-1 UEFI bundle and changes both selectors. It journals under `.seedctl-first-install/` and refuses to retry. `status --live`, the selective `firstboot` catalog and `--tag` exist. The [prior qualification](/doc/mkosi/toolkit.md#first-install-from-a-booted-seed) actually booted B without A; it was a minbase fixture with the interactive service masked. That is the behavior to preserve. The outstanding problems are the long input list from a booted seed, the inability to stop and use the pieces separately, and two implementations of parts of the same delivery process.

The command examples below are **proposed interfaces** unless marked *today*. Keep the existing explicit mounted invocation working while factoring its implementation. Do not silently change its blank-target scope to updates or formatting.

## The short road: choose a disk, review, install

From a seed A with a committed pair and retained parent, to an already laid-out but empty B:

```sh
seedctl discover                         # identify A and possible destinations; no mounts
sudo seedctl inspect --disk "$B" --from live --tag workshop --save-plan
# Read the printed effects, exclusions, plan ID P, and target GPT UUID G.
sudo seedctl provision --plan "$P" --confirm "$G"
```

`$B` is an **operator-selected whole disk**, preferably `/dev/disk/by-id/...`. No default target, even if exactly one USB disk is attached. `inspect --save-plan` is the convenience spelling for a foreground **scoped read-only access + plan** operation. `plan` itself never acquires mounts. With explicit mounted inputs, use `seedctl plan … [--save]` directly; with insufficient visibility return the useful inventory and exact missing facts, **no applicable plan ID**. Both interfaces use the same planner. Saving writes small host-side state only when requested. Stop after reading the plan, disconnect, and return later; no mount or lock is the durable handoff.

**If B needs a layout**, explicitly do this first. Today the equivalent is `repart format "$B" --profile seed` then `repart write "$DRAFT" --confirm "$B"`. Proposed:

```sh
sudo seedctl layout plan --disk "$B" --profile seed --save
sudo seedctl layout apply --plan "$L" --confirm "$B"
# STOP: reviewed partitions/filesystems exist; B intentionally has no bootable OS.
```

Keep `layout plan` (irreversible replacement proposed), `layout apply` (replacement performed), `plan` (deployment proposed), and `provision` (execute deployment) distinct. The two ID types are disjoint. Layout prints old table/fingerprint, bytes lost, proposed map, profile and fixed seed; `provision` can never invoke `layout apply`, even for an empty disk. Reuse `universal.d + seed.d` (BIOS reservation, 640 MiB ESP, swap default 6G, arch-root Btrfs, initially default 5); no claim to install BIOS GRUB. After write, settle/re-read the kernel table and measure the new identities. A failed or partial format is a new inspection, never an implicit retry. Store the before/after evidence on A, outside B.

For someone who wants **only a copy** or **only a staged slot**, the standalone commands below are preferable. For a whole-install plan allow `provision --plan "$P" --confirm "$G" --until received|ready|selected` (default `selected`); it returns only at a verified boundary after releasing resources. A second invocation continues from a verified **intentional stop** of P. An interrupted attempt instead requires explicit inspection/recovery. `received` has no OS slot, `ready` has a configured RW slot and validated boot inputs but no selected new pair, `selected` has read-back selectors and boot is **untested**. On blank B neither earlier stop is boot-ready. Never offer a pause between selector changes.

### Resolve `--from live` without guessing

1. Use [live evidence](/files/seedctl/live.ts) and Linux mountinfo/sysfs/lsblk to trace `/` to its Btrfs filesystem, the **actual running** subvolume and its one backing disk. Report running vs default root, current loader entry vs default (unknown if unavailable). Exclude the backing disk, its partitions/holders, source bundle and any active host storage from destination selection. Reject duplicate FS/PART/GPT UUIDs and unresolvable stacks. A different `/dev/...` spelling is not a different disk.
2. Find the **source** top level (ID 5) and matching ESP on that disk. Prefer the existing receipt's relative `reuse.sourceRelativeToTop`, `bootOnEsp`, `entry`; never reuse `plan.source.path` (it can be on the *grandparent* disk). Treat paths as untrusted hints, confine each to its mount, and rebind retained received UUID/RO, slot UUID/ID and kernel, entry and payload hashes to observed facts. A seed's writable `/` is never the portable send input. The current source label and dest `--generation` need not match.
3. Automatically choose only a unique, fully verified source for the running pair. If running/default differ, receipt is absent/stale, multiple RO parents or entries compete, a source ESP is not identifiable, or the only tree is an RW root, print candidates with IDs and reason. Require explicit `--source SNAPSHOT --boot BUNDLE --entry EXACT.conf` or an explicit preparatory snapshot from a trusted quiescent build tree. Don't use lexical `latest`, newest mtime, first partition named `root`, query-sorted first BLS entry, or host kernel release as a tie breaker. Valid upstream-created inputs need no seedctl ancestry.
4. Inherit flavor/arch from verified image metadata/receipt, choose the destination date once when planning (display it; allow `--generation`), and preserve `root/FLAVOR/ARCH/YYYYMMDD[-TAG]`. A tag affects only the RW slot. A name collision blocks; never choose a new tag during apply. Firmware variables, Secure Boot trust, the generic initrd's fitness, free-space sufficiency and actual boot are separate observations.

### Access is scoped; paths are handles, not identities

`discover`, `status`, and plain `plan` inspect existing views only; avoid path lookups that activate `/efi` autofs. The explicit mounted lane validates caller-owned mounts, and never unmounts or stacks on them. `inspect` and short-form apply instead own a foreground private mount namespace with private propagation. Validate disk/loop backing identity and uniqueness, partitions by GPT type and parentage, holders, live source/target overlap, active swap and mounts **before** acquisition. Reject foreign destination use; don't unmount it to make it eligible. Acquire into private empty paths. Inspection mounts target Btrfs top RO with log replay disabled and ESP RO, or refuses if non-mutating inspection can't be established. Treat source top as a read-only view even when another subvolume on A is running RW; never remount A or alter its filesystem-wide options. Apply reacquires destination top RW with the reviewed receive-time compression and ESP RW (only for steps needing it). Verify what the kernel actually mounted, including subvolid/rootid, exact mount IDs, options and unique device membership; a requested option isn't evidence. Separate mounted identity checks from the current `observeTarget` requirement for RW so planning can inspect RO.

Register cleanup before mount/attach; record every owned acquisition immediately, recheck identities before writes and release in reverse order on success, exception or signal. Don't detach a reused loop number, recursively unmount someone else's tree, lazily detach a busy target, or hide teardown failure behind a success receipt. Show residual use distinctly from installation success. Kernel-released locks and mount namespace lifetime help after process death; check backing file/attachment/ownership again before deliberate cleanup. No shared mountpoint naming convention, process left waiting at a prompt, or persistent loop needed. Start with disk nodes and caller-provided mounts; explicit `--image FILE` scoped loop support follows proof of cleanup on attach/partition-discovery failures. A quiescent trusted source/target is an operator precondition; the visible namespace cannot prove absence of another VM writing the device.

### What the plan ID means

Use a versioned, strict **data** schema with `kind` (`layout` or `first-install` initially), policy revision and a canonical intent+preconditions section. `P` is `install-v1-<sha256>` of its deterministic serialization, not a date, attempt UUID, filename passed through to a shell or digest of pretty output. Persist `plans/P.json` exclusively under a trusted operator state directory on the initiating system (privileged apply uses a root-owned, non-group-writable store, default `/var/lib/seedctl/`; run saved-plan review under the same owner). Display/store path and complete ID; `seedctl plan show "$P"` requires no connected disk. Reject unknown schemas, unsafe paths, bad ownership and digest mismatches. IDs detect change; they do not authenticate a file from a stranger, grant authority or bypass confirmation. Ingest typed facts, never a saved list of arbitrary native commands/options.

Bind stable disk selector **and** identity (hardware by-id/serial where available, size, GPT and exact partition type/size/PARTUUID/FS UUID map; for a file, backing file identity), source FS/local UUID/stream UUID, parent relation, expected RO, generation/tag/slot, transport/required compression, boot manifest including entry/loader hashes, exact config policy and expected selector `from`/`to`. Layout binds the **pre-format** fingerprint, definitions/args digest and per-draft random repart seed. Keep timestamps, mount paths/IDs, device nodes, diskseq and free-byte observations as evidence separate from canonical intent. Reacquired mount IDs should differ; verify against stable bindings at reacquisition, pin attachment/mount identities *during* each run. A weak hardware identity plus a new attachment is reason to demand a new review, not to trust a recycled `/dev/sdb`. Compare under the writer lock, re-hash small boot files, recheck closures, current use, name occupancy, parent RO, available space/policy and selectors. Except for postconditions owned by this plan, changed bindings require a new plan. Record estimates and skipped checks; `streamBytes: unknown` is valid. Never send a stream to size a preview.

## Primitives and the boundaries they enforce

Implement typed TS operations with observation, validation and execution functions. CLI dispatch parses options and formats reports; `provision` calls the functions, not `seedctl …` subprocesses. Use trusted native executables with argv, checked exits and C-locale machine-readable evidence where possible. `mkosi` still builds trees/disk images (including its native Btrfs profile); `systemd-repart` lays out storage, `btrfs` owns subvolume/stream operations, `bootctl` supplies loader observations/appropriate offline operations. Don't implement GPT, the Btrfs wire format, EFI-variable logic or an image builder in TS. Seedctl owns **what is being changed, what must match before and after, and what is left to the caller**.

### 1. Arm an offline clone

```sh
seedctl identity plan --root /mnt/clone --json
sudo seedctl identity arm --root /mnt/clone
# Independent, optional, existing command:
sudo seedctl firstboot reset --root /mnt/clone --include timezone
```

`identity.ts` is the one library callable by `configureSlot` and this CLI. Extract shared offline-root/mount/descriptor checks from [firstboot.ts](/files/seedctl/firstboot.ts); leave its catalog (locale/vconsole/timezone/hostname), selectors, skipped leaves and exit contract intact. `identity arm` has a fixed policy; never delegate to `systemd-firstboot --reset`, prompt, run guest executables, start units, generate a key or generate a machine ID. A clone arms PID 1; regenerating SSH keys depends on the image's boot services. Firstboot settings removal neither clears identity nor triggers first boot.

| Object | Successful `arm` postcondition |
| --- | --- |
| `/etc/machine-id` | Exact bytes `uninitialized\n`. Empty is **not** `ConditionFirstBoot=yes`. Preserve dev/inode and existing owner/mode if present: open without following or truncating, `fstat` pinned regular single-link file and match inspected identity, then truncate/write/sync via **that fd**. Missing: exclusive no-follow create, mode 0644 subject to safe mask; verify pinned and named identity/readback. Never unlink, rename over, write through a symlink/hardlink, or replace a mounted ID. |
| `/var/lib/dbus/machine-id`, `/etc/ssh/ssh_host_*`, `/var/lib/systemd/random-seed`, `/var/lib/systemd/credential.secret` | Absent, including private/public host-key siblings. Enumerate exact leaf names only in the pinned SSH directory. The usual D-Bus symlink is unlinked *as a link*, not followed. Unlink expected regular leaves and safe leaf links only; refuse unexpected types rather than report a false successful scrub. No values, IDs, secret bytes or key contents in evidence. |
| `/var/log/journal` | If present, retain directory and empty its contents (including hidden/old-ID dirs). Traverse beneath held real directories, unlink symlink leaves without following, reject nested mounts/subvolumes, filesystem crossings, special objects and unsafe aliasing. No unbounded `rm -rf` on a constructed pathname. Missing optional dirs/leaves are OK. |
| Everything else | Preserve passwd/shadow/groups, authorized_keys, client SSH/config, hostname, locale, timezone, cloud-init policy, creds supplied by the operator, fstab/kernel cmdline and all block IDs. Existing journals are lost, remote SSH fingerprints will change and host-secret-encrypted credentials may need reissue. Report this before action. |

Require an explicit canonical offline system root with ordinary `/etc/passwd` and `/var`; reject `/`, symlink components, aliases of live roots/trees (including `/etc` and `/var`), stacked ancestors, mounted descendants including machine-id binds, unsafe parent directories, Btrfs ID 5 or retained RO subvolume and RO mounts on apply. Recognize RO subvolumes even on RW mounts. Ordinary offline directory fixtures/images needn't be Btrfs. Pin each mutated parent using Linux no-follow directory FDs; match path, inode, link counts, mount identity and leaf type at preflight and just before each effect. Preflight **all** branches before any removal, including potential journal escapes. Keep `arm` strict where selective reset may skip. Prefer removing the stale leaves first and writing the marker last; if it was already armed, that marker alone never certifies completion. Return bounded per-class counts/action results and first failed path/errno, verify postconditions, exit nonzero on partial work. Repeating on the same quiescent *offline* tree is harmless, but never use a retry to de-identify a slot that might have since booted.

### 2. Replicate one immutable snapshot

```sh
# No ESP, GPT layout, OS files, target label, kit, generation or host marker required.
seedctl replicate --source /mnt/source-ro/nov18 --top /mnt/backup --into archive --full
seedctl replicate --source /mnt/source-ro/nov19 --top /mnt/backup --into archive \
  --parent /mnt/source-ro/nov18 --received-parent /mnt/backup/archive/nov18
```

Input is a trusted local immutable RO snapshot/retained RO receive. If starting from a quiescent RW build tree, create a distinct RO snapshot first (`btrfs subvolume snapshot -r TREE SNAP`); no implicit snapshot of `/`. `--into` is a validated target-relative ordinary directory below an exact Btrfs ID-5 mount, separately usable outside `replication/`. Require absent output basename, no source overlap, nested mounts/subvolumes or unsafe components. First cut supports distinct single-device filesystems, local trusted peers only. No bootable-image checks. Plan/preview (`--dry-run`) verifies these facts without receiving. Apply returns explicit source/destination facts, usable receive path and a JSON report.

For full send require `--full`; for incremental require both parent paths. No quiet fallback from delta to full. Verify source and parent on same FS, distinct and RO; verify destination parent on the target FS is RO, unchanged, and its **received UUID** matches the sender parent's effective stream UUID (received UUID if re-sending a receive, else local UUID). Check matching send/receive transaction identity where available; refuse ambiguous matching parents on the target. A common parent is required, not every historical date, and two sibling snapshots of a build tree can be valid (`child.parentUuid == parent.uuid` is **not** the test). Native `send -p`/`receive` still decides whether the stream applies. No marker can substitute for the objects.

Extract the existing `transfer`, proto-2 counter, `parseSubvolume` and `sourceSnapshot`; parameterize send args/target directory. Plain `btrfs send --proto 2 [-p P] S | btrfs receive -m TOP DIR` by default; required effective compression on the *receiver* (`any` meaning some configured compression, exact `zstd:3` for the seed profile, explicit `none` to waive). No `--compressed-data` by default; encoded transfers preserve sender frames and must be separately selected/tested before retiring legacy support. Receive exit zero alone is insufficient. Check header, bytes, both child exits including signal/spawn errors, forward with backpressure, kill/reap peer on failure, re-observe target FS, verified output RO and exact `receivedUuid == source.sendUuid`, flush before receipt. Retain partial output and attempt evidence on failure; no automatic delete, no success pointer or writable slot. Successful receive is a final product. An optional host lineage pointer can advance *here* after durable verification; no marker write needed for these explicit calls.

### 3. Install a slot; configure it only by request

```sh
seedctl slot install --top /mnt/dest --from /mnt/dest/archive/nov19 \
  --generation 20261119 --flavor superbfowle --arch amd64 --tag workshop
# Result: /mnt/dest/root/superbfowle/amd64/20261119-workshop, RW and unselected.
```

Default this limited verb to a same-FS writable snapshot of an explicit verified RO subvolume. No send, ESP, fstab rewrite, machine-ID change or `set-default`; it should work for a hand-prepared RO tree on this disk too. Return parent local UUID, slot UUID/ID and exact path. Share/extract the checked mounted-slot naming, no-overlap, no-clobber and exclusive attempt semantics from [repart](/files/repart/repart.ts); use native `btrfs subvolume snapshot`. Existing `repart btrfs-install` copy/reflink/auto into new or empty prepared slots remain useful separate methods; don't regress them or require their full surface for a seed install. Keep its adjacent `.SLOT.install.json` meaningful (`complete` = populated, **not** configured or ready). Never merge into an occupied slot, and tagged slots are never selected by `latest`.

Expose `seedctl slot configure --slot PATH --disk "$B" --profile seed-first-install` as a separate operation on a verified offline, owned, unselected candidate. The profile generates the PARTUUID fstab (root via Btrfs default, ESP automount, swap), `/efi` and healer mask, and calls `identity arm`. Verify resulting files and slot parent; selective firstboot remains opt-in. For updates don't silently copy `/etc` or silently discard machine identity. Old target-sync's allowlist (`fstab`, `hostname`, `hosts`, `locale.conf`, network entries) and fresh identity are a *policy*, not transport semantics: a future explicit update profile must name config source/allowlist, validate device-specific values and say **new clone versus same machine**. Until continuity policy has tests, update users can prepare the inactive root themselves; paired activation validates a candidate, never resets it.

### 4. Stage the boot closure, then select a pair

```sh
seedctl boot stage --disk "$B" --top "$TOP" --esp "$ESP" --slot "$SLOT" \
  --source "$RO" --boot "$BUNDLE" --entry "$ENTRY"    # prints candidate ID C
seedctl activate --candidate "$C" --disk "$B" --top "$TOP" --esp "$ESP" --confirm "$G"
```

Accept an independently prepared slot with verified provenance/config and an exact compatible bundle; a seedctl replication or composite install history is not required. Start with the existing blank ESP/type-1 profile. Reuse [boot.ts](/files/seedctl/boot.ts): exact `.conf`, ordered initrds, empty cmdline for GPT auto, matching immutable kernel and slot modules, arch-checked loader, bounded file hashes, FAT case/path rules and exclusive publication. Verify the closure against the **candidate**, not only its RO ancestor. Candidate ID binds slot, disk epoch, expected selectors and boot manifest; persist outside the slot. Stage inert entry/pin names and flush. EFI fallback loader is itself discoverable at its canonical path; on first install a ready disk is still incomplete, not guaranteed invisible to firmware. For updates require unchanged shared files or disjoint paths; no blind loader replacement. Do not use a live `bootctl set-default` to mutate host NVRAM. Use bootctl for explicit-ESP inspection where it helps; only adopt an offline install mode if tests establish exact bytes, paths and no variable writes. Mkosi/kernel-install/dracut own building the bundle; seedctl doesn't repair it by regenerating an initrd during activation.

`activate` is the sole seed-profile selector writer. Record and flush pending intent (`attempt`, `from`, `to`, target epoch, staged paths/hashes) **before** changing either filesystem. On first install: ID 5/no pin → set Btrfs default, flush and read back → publish entry then pin, flush ESP → recheck both selectors/files → durably commit receipt → clear pending last. A first install has no previous bootable pair to roll back to. `repart btrfs-default` is an explicit root-only administrative tool; don't use it as a shortcut for a paired deployment.

## Durable evidence and recovery

Keep the [pipeline review's](/design/mkosi-kernel-sync/pipeline0.gpt62sol.md) three independent facts: **what can be sent next, what the disk selects, what has booted**. `status --live` still reports this boot. Add `status --disk "$B" [--top … --esp …] --json` to read the target without mounting. Report observed/recorded/unknown independently, target identity, default slot and exact disk pin, manifest/hash match, staged vs pending attempt, RO parents, last error, capacity estimates, mounts in use and next safe action. A receipt is a lead for checking the disk; “selected, not rehearsed”, “mismatch, do not boot”, “disconnected, last seen …” and “probe passed for this pair” are different answers. A now-booted slot no longer *should* have an `uninitialized` marker: check it at preparation, not as a permanent invariant of selection.

| Fact | Authority and durability | After interruption |
| --- | --- | --- |
| Layout/draft, reviewed plan | Host store and observed disk epoch. Keep definitions/fingerprint/arguments together; format destroys prior on-target evidence. | Reinspect first. A matching new layout allows a fresh installation plan, not replay of the format. |
| Verified receive | RO subvolume and matching source/receive identity; optional host pointer keyed to target FS. Target attempt record after flush. | Partial/existing name blocks. Inspect; deliberately adopt only a fully revalidated pair or explicitly remove a proven unselected partial and restart from byte zero. Never prune by filename. |
| Configured candidate | Target top, outside slots: versioned attempts and immutable candidate records, source/receive/slot IDs, profile, fstab digest, boot closure, plan ID. | Revalidate, continue intentional stops; missing config evidence isn't permission to reset identity. Retain failed candidates for diagnosis. |
| Current/previous pair | Actual Btrfs default, actual ESP entry/loader pin + hashes; only after readback publish a target pair receipt. | If pending and both still `from`, abandon explicitly or finish after validation; known intermediate: offer explicit finish/restore; both `to`: finalize after recheck; any third state: stop. Missing intent plus drift isn't inferred history. |
| Boot rehearsal | Named host QEMU run, pair identity, normal pin vs serial variant, guest boot/slot/kernel verdict and restore readback. | A zero emulator exit isn't a probe pass. A different pair's run doesn't count. |

Use a new top-level `.seedctl/` for repeatable operations with exclusive claims, per-attempt files and a small current/pending pair record. Support read-only decoding of v1 `.seedctl-first-install/{checkpoint,pending,receipt,failure}.json`; keep original bytes, block competing claims and never declare a dirty v1 target blank. During extraction keep the qualified composite writing its existing records; switch it to the new writer only once its evidence reader/ownership gates handle **both**. Don't create dual authoritative current pointers. One lock per real target/FS across aliases and per host pointer when updating it; coordinate standalone operations with the composite. On Btrfs/host use same-directory exclusive creation or temp+rename and checked file/directory/fs sync. FAT cannot atomically commit with Btrfs. IO/flush/readback error leaves evidence and failure status. Record exact attempt, last durable phase, interrupted step and owned paths, without secret contents.

Forward updates/rollback are a later extension of *the same pair selector*. Before touching an existing pair, verify and pin the old selectable entry, stage disjoint/identical bytes, verify the bridge **old kernel + new root** (dependencies and rehearsal when kernel policy changes). Forward: new root first, then new entry/pin. Rollback: verify previous complete slot **and** closure, pin old entry first, then restore old root. Use pending/readback on both paths, never rewind the RO tip. Unknown bridge, absent old modules/initrd, overwritten/shared different bytes or insufficient peak ESP capacity means refuse. Keep current+previous pair, required common RO parent(s) and pending objects; a fallback UKI alone is not a prior root/entry pair. Cleanup/GC, remote streams, boot counting, arbitrary layouts and physical firmware qualification are separate work.

## Migration without losing working tools

| Surface today | Migration decision |
| --- | --- |
| `files/seedctl/cli.ts`, rendered host `bin/seedctl`, guest `/usr/local/bin/seedctl` | [mkosi.src.pb](/mkosi.src.pb) copies the **directory** to `mkosi.toolkit/mkosi.extra/opt/compfuzor-toolkit/seedctl/`. Host resolves it with host Node; guest wrapper uses private TS-capable Node. Keep local `.ts` imports, strict option parsing and lazy help; run render/real wrapper probes for new imports (top-level help alone doesn't load them). Keep desktop, desktop-tree and disk shared include, preserve opaque payload through `image.sh` render. No Node dependency for an unrelated consumer by accident. |
| `identity.sh` | `provision` currently probes and calls the PATH binary. Switch both to the TS function in the same change. Host kit `bin/identity.sh`, guest `/usr/local/bin/identity.sh`, host `target-sync.ts` and [pivot-bdr's standalone raw `clone-reset.sh`](/pivot-bdr.srv.pb) are real packaging obligations. Freeze the standalone shell as legacy for those paths until their runtime/install contract is addressed. Migrate target-sync's offline call to the host kit's seedctl when available as an explicit packaging change. Then retire redundant first-boot shell implementation or replace its old spelling with a strict adapter **only where the TS payload/runtime is installed**; don't leave pivot depending on missing Node. Update generated README, [toolkit](/doc/mkosi/toolkit.md), [firstboot](/doc/mkosi/firstboot.md) and stale-overlay checks before removal. |
| Legacy `--generate` | This mode calls `resolve_new` even if `--new` is omitted; it can target the disk backing the root, runs userspace changes before `do_block`'s old/new guards, and carries `--force[-disks]` and reference rewrites. **Do not port, alias to arm, expose through seedctl, or test by running it on a disk.** Keep separately named/documented legacy behavior for existing installers pending a separate decision. Do not advertise generate as harmless userspace initialization. No block-rekey dependency in the new primitive. |
| Host `bin/target-sync.ts` | It's a host kit BINS payload, not one of the shared guest tools. `--seed` adopts an existing pair; it doesn't perform the initial full send. `--no-flip` still installs/configures a slot and advances `.tree-sync.last`; default flips root only and never touches ESP. Read `var/replication/NAME/.tree-sync.last` (`snapshot`, `uuid`, `target_fs`) and adjacent `.DATE-active.sync.json` as **hints**; `replicate` accepts those RO parents without conversion. Offer explicit, verified adoption to a new lineage pointer after checking both FS/RO/UUIDs; no deletion or automatic marker rewrite. Keep old writer and new pointer from concurrently owning one lineage. Migrate actual host runbooks, including `--config-from`, encoded policy and adoption; retire legacy CLI only after explicit equivalents or deliberate retirement of those modes. Never map its implicit flip to paired activation. The separate [machine-install tree-replicate](/files/mkosi/machine-install.ts) has its own naming/remote use; don't claim local parity replaces it. |
| `repart` kit | `repart.opt.pb` ships an independently useful host executable and definitions. `image.sh` calls `$REPART_DIR/bin/repart render --preserve mkosi.toolkit/mkosi.extra`; BDR preflight/format/migrate and guest paths use `/opt/repart-main`, pivot/write/default, loop and inspection remain public. `repart.ts` runs `main()` on import and roots state/defs by script location: **don't import its CLI**. Extract import-safe helpers with explicit defs/state roots, packaged with both entrypoints, one definition set (eight current files). Migrate layout preview/write and slot install to shared functions incrementally; preserve format draft fingerprint, args allowlist/digest, fresh UUID seed and slot failure records. Add swap/holder/source-use checks at the seed layout gate, beyond `rejectMounted`. No plan to move BDR, blanket token rendering, first-boot growth, machinectl or compression processors into seedctl. |

Do not turn “use native tools” into `seedctl` spawning three bespoke CLIs as its architecture. A temporary call to a working `repart` seam is fine during extraction. The long-term dependency points from each CLI to the same functions and native executors, with their own scopes. Generated kit directories are not pruned by regeneration: validate a fresh render and report obsolete payloads explicitly; never delete old rendered tools or markers as a side effect of provisioning.

## Sol's build order and acceptance

**Commission now: A and B as separate reviewable commits.** They deliver two independently usable commands, exercise the existing mounted composite as a real consumer, and need no new access manager, plan store or updater. Do not block these on the final command taxonomy.

| Increment | Deliverable and bounded proof |
| --- | --- |
| **A — offline identity** | Extract shared offline guards, add `identity plan/arm`, substitute library call + verifier in `provision`, remove its `identity.sh` PATH requirement/help, update kit/firstboot docs and probes. Run the [identity fixtures](/tests/integration/test_mkosi_identity.py) against TS parity and keep legacy tests. Check inode/mode, missing ID, exact marker, D-Bus link referent, hidden journals, all preservation sentinels, idempotence, symlink/hardlink escapes, mounted file, RO/alias guards and partial-error report. Planning has no writes. Run existing firstboot/provision Node tests, `pnpm check:type` and isolated toolkit render. No disk or live-service action needed. |
| **B — verified replication** | Move subvolume/stream checks into an OS-agnostic module, add full/explicit-parent `replicate`, reuse full execution inside `provision` with existing receipt semantics. Fixtures/fake children: split/truncated/non-v2 header, send failure despite receive exit 0, signal/EPIPE/spawn failure reaps peer, name collision, changed FS, mismatched RO/parent, partial left and neither slot nor marker created. Gated disposable single-device Btrfs pair only: full tiny non-OS tree, sibling incremental, compare contents/RO/UUIDs, full re-send of a received parent; prove selectors unchanged and no `/etc/passwd` or ESP needed. If privileged rehearsal unavailable, report fixture proof and leave kernel path unqualified. |
| **C — slot and candidate boundary** | Share slot primitive with repart and retain its existing copy/reflink interface; expose `slot install`, then `slot configure` and `boot stage`. Separate claim/postcondition at each stop. On one disposable mounted seed target verify received→slot→ready leaves default/pin unchanged, RW child of correct RO UUID, `--tag` isolated, no mutation of parent. No rebuild of mkosi. Preserve imported v1 evidence. |
| **D — planning and access** | First deliver saved plan/show/apply against explicit mounts plus target status, then device/receipt discovery, scoped `inspect`/provision, separately bound `layout`. Fixtures: stale/wrong plan kind, tampered inputs, by-id alias, duplicate identities, unsupported layout, ambiguity, missing ESP/autofs, replug and target hot-swap; no best-guess fallback. Mount-namespace test failure after each acquisition; teardown owns only its mounts and reports busy/leak. Compare saved/explicit plans across different mount paths. Validate sanitized native layout arguments with fakes before any disposable file layout run. |
| **E — release the short road** | Promote paired activation from the mounted composite and allow deliberate `--until` continuation. Fault-inject before/after each selector write, flush, receipt and pending clearance; detect known combinations and third-state drift without retry. Fresh isolated guest render; one disposable A→blank B using the proposed commands, one stop/reacquire, then B-alone OVMF: distinct machine/FS IDs, same retained stream identity, `status --live` matches, kernel/module/entry closure and named guest verdict. No physical stick; a successful selection alone isn't this test. |
| **Later — updates/rollback** | Only after a two-generation rehearsal with previous boot closure, kernel bridge, interrupted forward/restore and independent RO-tip checks. Keep identity continuity and config carry-forward explicit. No automatic update of a populated target in A–E. |

The first review question is small: can an offline-root caller and a Btrfs-only caller each consume one new operation while the proven mounted installer uses exactly that same implementation? If so, the shorter booted-seed invocation can be added by resolving inputs and managing mounts; it doesn't require a second installer.
