---
type: Proposal
title: Unified seedctl — one monolithic Btrfs-native workstation lifecycle tool
description: An opinionated, integrative architecture that collapses the mkosi, workbench, toolkit, replication, and disk-installer sprawl into one cohesive Btrfs send/receive system.
resource: /design/seedctl/unified-seedctl0.gem4.md
status: draft
generated: {by: 'model:google/gemini-4', at: '2026-11-30'}
sources:
  - {resource: /design/seedctl/reimpl-reading-guide0.gpt62sol.md, title: 'Reading guide and four-job trace requirements'}
  - {resource: /design/seedctl/workstation-handoff0.gpt62ast.md, title: 'Settled workstation replication decisions and open cuts'}
  - {resource: /design/seedctl/workstation-roadmap0.gpt62ast.md, title: 'Concrete provisioning, capture, toolkit, and home-fork cuts'}
  - {resource: /design/seedctl/replicating-workstation0.gpt62ast.md, title: 'Whole-workstation state ownership and replication model'}
  - {resource: /design/seedctl/lineage0.glm54.md, title: 'Typed Btrfs directories, rotating generations, and derived ESP payloads'}
  - {resource: /design/seedctl/shape0.glm54.md, title: 'Assessment of seedctl core strength vs command-surface and composite sprawl'}
  - {resource: /design/seedctl/io0.glm54.md, title: 'Structured output envelope, refusal codes, and target-relative records'}
  - {resource: /design/seedctl/primitives0.gpt62ast.md, title: 'Storage primitive boundaries and paired selector safety'}
  - {resource: /design/seedctl/seedbuild-assessment0.gpt62ast.md, title: 'Host builder assessment and incremental editing loop'}
  - {resource: /design/seedctl/findings0.glm54.md, title: 'Real USB validation findings and November 28 rulings'}
  - {resource: /files/seedctl/cli.ts, title: 'Current 27-command dispatcher'}
  - {resource: /files/seedctl/seed-profile.ts, title: 'Current mount policy and state-volume layout'}
  - {resource: /files/seedctl/provision.ts, title: 'Current first-install composite'}
  - {resource: /files/seedctl/update.ts, title: 'Current same-machine update composite'}
  - {resource: /files/seedctl/machine-rotate.ts, title: 'Current tarball-based machine toolkit rotation'}
  - {resource: /files/mkosi/seedbuild.ts, title: 'Current mkosi graph executor'}
  - {resource: /files/mkosi/machine-install.ts, title: 'Current multi-call nspawn/machined provisioner'}
  - {resource: /files/mkosi/seed-clean-build.sh, title: 'Current shell clean-build preparation and mkosi wrapper'}
  - {resource: /files/mkosi/seed-clean-install.sh, title: 'Current shell snapshot, raw-image, and OVMF gate wrapper'}
---

# Unified `seedctl`: one monolithic, Btrfs-native workstation lifecycle tool

## Thesis and opinion

**Keep the storage core; collapse the sprawl into one monolithic tool built around one transport (`btrfs send | receive`) and one data model (a typed Btrfs volume set).**

Reading the codebase alongside the November design wave reveals a striking asymmetry:

1. **The bottom layer is genuinely exceptional.** The pair writer ([`pair.ts`](/files/seedctl/pair.ts)), Btrfs verifier ([`btrfs.ts`](/files/seedctl/btrfs.ts), [`replicate.ts`](/files/seedctl/replicate.ts)), hardware/mount binder ([`disk.ts`](/files/seedctl/disk.ts), [`devices.ts`](/files/seedctl/devices.ts), [`access.ts`](/files/seedctl/access.ts)), offline identity armer ([`identity.ts`](/files/seedctl/identity.ts)), and OVMF bridge rehearsal ([`bridge-rehearse.ts`](/files/seedctl/bridge-rehearse.ts)) solve the hardest problems in Linux system deployment—non-atomic root/ESP commits, exact attachment binding, and honest crash recovery—more rigorously than `bootc`, `rpm-ostree`, or `transactional-update`.
2. **Everything above that core is fragmented across six overlapping tools.** Today, building, configuring, sealing, installing, and updating one workstation crosses:
   - shell/Python run-directory wrappers ([`seed-clean-build.sh`](/files/mkosi/seed-clean-build.sh), [`seed-clean-install.sh`](/files/mkosi/seed-clean-install.sh), `seed-clean-resolve.py`, `seed-clean-evidence.py`) with inline Node and Python heredocs;
   - a single-verb mkosi wrapper ([`seedbuild.ts`](/files/mkosi/seedbuild.ts));
   - a 772-line busybox-style provisioner ([`machine-install.ts`](/files/mkosi/machine-install.ts)) that guesses targets by name, omits the machine store mounts, runs `bin/install.sh` by filename heuristics, sweeps Zim into `/root`, and leaves a 0-byte `/usr/local/bin/node` stub;
   - a sibling disk tool ([`repart.ts`](/files/repart/repart.ts)) that ships *copies* of five `seedctl` modules under `etc/slot-lib/` and writes mutable state into its own install directory;
   - a 27-command `seedctl` CLI ([`cli.ts`](/files/seedctl/cli.ts)) backed by **three separate candidate pipelines** (`provision.ts`, `prepared.ts`, `update.ts`), two ESP stagers, three record conventions, and a **tarball detour** (`machine-seed.tar` + nested package subvolumes + destructive rotation surgery in [`machine-rotate.ts`](/files/seedctl/machine-rotate.ts)) sitting in the middle of an otherwise Btrfs-native system;
   - legacy overlaps (`target-sync.ts`, `identity.sh`).

Previous design notes tried to respect those historical boundaries by keeping `seedbuild`, `machine-install`, `repart`, and `seedctl` as separate peers—or by proposing a workflow-task DSL (`tasks0.glm54.md`) to glue a 27-command CLI together from outside.

**That is the wrong direction.** Once the product requirement is *"put this workstation on that disk so the child can do it again"* (A → B → C, where B can edit, capture, and spawn C offline), the sharp wall between "builder tools" and "installed tools" is an artifact of history, not of the domain.

### Five architectural commitments

1. **One monolithic `seedctl` program, two internal dependency tiers.** One codebase, one CLI, one volume model, one mount policy, one release format. Its `core/` modules depend only on Node builtins and native Linux storage tools (so B spawns C completely offline). Its `host/` modules live in the exact same package and are dynamically imported only by authoring/media/verification commands (`build`, `configure`, `media`, `verify`), sharing 100% of `core/`'s mount tables, layouts, boot inspection, and capture logic.
2. **Replication is pure `btrfs send | receive`—zero tarballs cross machine boundaries.** OS generations, the `seedctl` toolkit itself, the populated machine store (`/usr/local`, `/opt`, `/srv`, `/var/local`, `/etc/opt`), named mounts (such as `/opt/compfuzor`), and `systemd-homed` user home forks all travel as read-only Btrfs subvolumes via one verified receiver. The **only** non-Btrfs exceptions are physically unavoidable: the FAT32 ESP (always derived from the received OS generation's `/boot`, never replicated as a separate bundle), optional LUKS-encrypted `.home` files, and build-time upstream fetches (Debian packages, verified Node/mise archives when assembling a new toolkit).
3. **One candidate pipeline, not three.** First install (`spawn`), same-machine update (`update`), and standalone primitives (`replicate`, `slot`, `boot`, `activate`) are profiles and stops of **one** internal pipeline and **one** ESP stager, writing one `.seedctl/` record family and committing through the sole `pair.ts` writer.
4. **Composed provisioning shares the booted disk's exact mount table.** `seedctl configure` mounts `os-work` + `machine-work` + named mounts into `systemd-nspawn` from the exact same `profile.ts` table that `seedctl spawn` writes as systemd mount units. Transient host tools (Node, live checkout) bind under `/run`, never into `/usr/local` or `/opt`. Plays run their own install actions in-play while they still know `DIR` and `BINS_DIR`.
5. **Keep structured I/O; skip the workflow-DSL meta-layer.** Adopt a declarative command table, one versioned JSON result envelope, stable refusal codes, exit codes `0/1/2/130`, and target-relative record paths (the best of [`io0.glm54.md`](/design/seedctl/io0.glm54.md)). Do **not** build a task-graph registry or `$`-binding DSL (`tasks0.glm54.md`): a cohesive monolithic CLI with real high-level verbs (`configure`, `capture`, `spawn`, `update`) and explicit `--until` boundaries makes external pipeline choreography unnecessary.

---

## 1. The unified object model: everything is a typed Btrfs volume

Stop treating OS images, toolkits, machine state, named checkouts, and homes as five unrelated packaging formats. Every replicable artifact in the system is a **named Btrfs subvolume** living under an ordinary typed directory below Btrfs top-level (ID 5).

### Subvolume taxonomy and on-disk layout

Every disk—builder, workbench, live workstation A, spawned child B, or golden raw image—speaks the exact same top-level vocabulary:

```text
/ (Btrfs subvolid=5)
  image/<flavor>/<arch>/
    <version>-ro                 # RO OS generation (includes complete /boot)
    <version>                    # RW boot slot (snapshot of <version>-ro)

  toolkit/<arch>/
    <version>-ro                 # RO self-contained seedctl + repart + mount-options + Node + mise
    current -> <version>-ro      # root-owned relative symlink; mounted RO at /run/seed-toolkit

  machine/<flavor>/<arch>/
    <version>-ro                 # RO machine baseline(s): received original + any local captures
    <version>                    # RW machine store: usr/local, opt, srv, var/local, etc/opt
    current -> <version>         # root-owned relative symlink; mounted RW at /run/machine

  mount/<name>/                  # Optional named sibling subvolumes (e.g. name = compfuzor)
    <version>-ro                 # RO baseline / capture
    <version>                    # RW working copy (mounted after parent, e.g. /opt/compfuzor)
    current -> <version>

  home/<flavor>/<arch>/
    <version>                    # RW /home container; holds per-user <login>.homedir subvolumes

  homed/<flavor>/<arch>/
    <version>                    # RW /var/lib/systemd/home (machine-local homed keys & records)

  backup/home/<origin>/<login>/
    <version>-ro                 # RO home fork origin or peer backup (OUTSIDE /home auto-discovery!)

  .seedctl/                      # Ordinary root-owned 0700 directory (never a subvolume)
    origin.json                  # Binds this machine's initial RO machine & mount baselines ("original")
    pair/                        # Sole root+ESP selector journal (current, pending, retire)
    candidates/<id>/             # Unified candidate records for spawn, prepared stops, and updates
    replicate/<attempt>/         # Standalone replicate receipts/failures
```

### Why this layout dissolves four old problems at once

| Old problem | How this layout eliminates it |
|---|---|
| `machine-seed.tar` + 3 nested subvolumes + `machine-rotate.ts` surgery | `toolkit/<arch>/<version>-ro` is one flat RO subvolume mounted RO at `/run/seed-toolkit`. Rotating the toolkit is `btrfs send \| receive` + swapping `toolkit/<arch>/current`. It never reads, snapshots, or modifies `machine/`. |
| No way to deliver B's populated `/usr/local` and `/opt` to C | `machine/<flavor>/<arch>/<version>-ro` sits alongside its RW sibling just like `image/`. `spawn` receives it via `btrfs send \| receive`, records it in `.seedctl/origin.json` as C's `original`, and snapshots a RW working child for `current`. |
| Nested subvolumes silently vanish during Btrfs snapshots | Named mounts (starting with `mount/compfuzor` → `/opt/compfuzor`) live as **top-level siblings**, never nested inside `machine/`. Btrfs parent snapshots stay flat and predictable; `seedctl` enumerates and transfers each declared volume explicitly. |
| Separate `machine-base/` vs `machine/` naming drift | `-ro` consistently means immutable baseline/relay source across **every** family (`image/`, `toolkit/`, `machine/`, `mount/`, `backup/home/`). Bare `<version>` consistently means writable working child. `ls` tells the truth. |

### Naming and self-describing metadata (`seed-release.json`)

- **Version spelling:** `YYYYMMDD` or `YYYYMMDD-HHMM` (24-hour UTC) with optional `[-TAG]` for writable slots or named branches. No `g1`/`g2` counters.
- **Minimal embedded descriptor:** Right before taking a final `-ro` snapshot, `seedctl` writes `<root>/seed-release.json` (mode `0644`):

```json
{
  "format": 1,
  "kind": "os",
  "flavor": "desktop",
  "arch": "amd64",
  "version": "20261130-1430",
  "sourceRevision": "e3fcbf0a"
}
```

Valid `kind` values: `"os"`, `"toolkit"`, `"machine"`, `"mount"`, `"home"`.

- **What `seed-release.json` is—and is not:** It is a label stamped into the bytes so `seedctl inspect` and `status` know what an artifact claims to be without a builder-side database. It is **never** a security claim, a delta-parent proof, or a mandatory partner lock. Btrfs `uuid`, `received_uuid`, and `stransid` remain the sole authority for incremental transfers; disk GPT/PARTUUID/boot hashes remain the sole authority for installation and boot. Missing descriptors on ad-hoc/legacy subvolumes are accepted when the operator supplies explicit `--flavor`/`--version`.

### Pure Btrfs send/receive and its honest exceptions

Every volume crosses from donor to target through one verified proto-2 plain stream (`btrfs send --proto 2 [-p PARENT] SRC | btrfs receive -m TOP INTO`), verified after `sync -f` for RO mode, exact `received_uuid == source.sendUuid`, and stream transaction identity:

- **Per-volume incremental negotiation:** Before sending each volume in a set (OS, toolkit, machine, mounts, homes), `seedctl` checks whether the sender and receiver share an exact `(send_uuid, send_transid)` parent for **that specific volume**. If yes, send incremental `-p`; if no (fresh disk, pruned parent, or relay through a peer whose local `stransid` differs from the original builder's), send full. A matching release label never implies a valid delta parent, and an OS delta never requires a machine delta.
- **Exception 1 — The ESP (FAT32):** UEFI firmware cannot read Btrfs. Every OS generation is sealed complete with its own `/boot` (kernel, ordered generic initrds, systemd-boot binary, native Type-1 entry). The ESP is always **derived** from the received OS generation on the target—never shipped as a separate bundle directory.
- **Exception 2 — Encrypted LUKS `.home` files:** `systemd-homed` supports native Btrfs subvolumes (`DefaultStorage=subvolume`, our default, replicated via `btrfs send | receive`) and LUKS2 `.home` image files (which are opaque files, not subvolumes). If a user chooses LUKS, `seedctl home` handles it as an explicit closed-file copy rather than pretending it is a Btrfs stream.
- **Exception 3 — Build-time upstream assets:** `mkosi`/APT downloads `.deb`s, and `seedctl build toolkit` unpacks digest-verified Node and `mise` archives into a fresh writable toolkit subvolume. Once sealed as `toolkit/<arch>/<version>-ro`, no archive ever enters the replication path again.

---

## 2. Killing the sprawl: one monolith, layered capabilities

Instead of maintaining `seed-clean-build.sh`, `seed-clean-install.sh`, `seedbuild.ts`, `machine-install.ts`, `target-sync.ts`, `repart`'s copied `slot-lib`, and `seedctl` as separate tools with drifting contracts, unify them into **one TypeScript package** shipped inside `toolkit/<arch>/<version>-ro`:

```text
files/seedctl/
  cli.ts                 # Declarative command table, unified JSON/text envelope, exit codes 0/1/2/130
  schema.ts              # Closed codecs for records, plans, and result envelopes
  core/                  # ZERO host build dependencies — runs offline on every spawned seed
    btrfs.ts             # Subvolume inspection, proto-2 send|receive, parent matching, snapshot ops
    disk.ts              # Whole-disk, LUN-instance, GPT, partition, mount, and lock binding
    access.ts            # Scoped private mount namespace acquisition & verified teardown
    profile.ts           # Single mount table (machineTrees, toolkit, home, homed, named mounts) & fstab/units
    volume-set.ts        # VolumeSet resolution (live donor or explicit paths) & seed-release.json reader/writer
    identity.ts          # Offline clone identity arming (uninitialized\n) & firstboot catalog
    boot.ts              # Unified boot-closure inspection & ESP stager (blank and populated ESP)
    pair.ts              # Sole journaled root+ESP selector writer, recovery, and retirement
    candidate.ts         # Unified candidate pipeline (receive -> materialize -> configure -> stage -> activate)
    layout.ts            # Shared systemd-repart seed layout policy (zero duplicated slot-lib)
    capture.ts           # Staged private-snapshot generalization, installer-binding unwind, RO seal
    home.ts              # systemd-homed subvolume deactivation, snapshot, fork/backup send|receive
  host/                  # Dynamically imported ONLY by authoring/media/test commands
    build.ts             # Effective mkosi graph executor + Btrfs toolkit subvolume assembler
    workbench.ts         # Composed OS+machine+mounts nspawn runner for live-checkout Ansible
    media.ts             # Sparse raw creation + private loop + core/layout + core/candidate
    verify.ts            # OVMF bridge rehearsal & cold-image / A->B->C guest proof driver
```

### What stays native outside `seedctl`

Monolithic integration means **owning the orchestration, state, and policy in one place**—not reimplementing Linux system tools in TypeScript:

| Native binary | What it continues to own |
|---|---|
| `mkosi` + `apt` | Constructing base Debian trees and optional `BaseTrees=` package refreshes |
| `ansible-playbook` (Debian package) | Declaring package sets, site configuration, and role-owned system install actions |
| `systemd-nspawn` | Entering a composed writable workbench (`os-work` + `machine-work` + mounts) with native UID/GID ownership |
| `btrfs` | Subvolumes, snapshots, and proto-2 send/receive wire streams |
| `systemd-repart` | Partition table and filesystem creation from the shared `universal.d + seed.d` definitions |
| `homectl` / `systemd-homed` | User account records, deactivation, signing keys, and adoption |
| `qemu-system-x86_64` + OVMF + `guestfish` | Cold-disk bridge rehearsal and first-boot qualification |

### Disposing of legacy overlap cleanly

- **`seed-clean-build.sh`, `seed-clean-install.sh`, `seed-clean-resolve.py`, `seed-clean-evidence.py`:** Retired. Seed OS defaults (split boot, `KernelModulesInitrdIncludeHost=no`, locked root, `homed.conf`, disabled apt-cacher) move into the mkosi profile in `mkosi.src.pb`. Effective-graph building moves to `host/build.ts`; `senders` moves to `core/capture.ts`; `make_image` moves to `host/media.ts`; `verify` moves to `host/verify.ts`.
- **`seedbuild.ts`:** Absorbed directly into `host/build.ts` (`seedctl build`).
- **`machine-install.ts`:** Its seed/workstation provisioning lane moves to `host/workbench.ts` (`seedctl configure`). Local `machinectl` import/list convenience becomes either a thin `seedctl local` helper or stays a tiny standalone wrapper around `machinectl` without duplicating nspawn provisioning logic.
- **`repart.ts`:** Stops shipping copied `etc/slot-lib/` modules. `repart` and `seedctl` live in the same `toolkit/<arch>/<version>-ro` subvolume and import the same `core/layout.ts` and `core/btrfs.ts` modules. `repart`'s writable state (`DIR/var`) moves to `/var/lib/seedctl/repart` (or `--state-dir`) so the toolkit mount stays strictly read-only. Standalone `repart` CLI entrypoints remain intact for non-seed consumers (`pivot-bdr.srv.pb`, general disk formatting).
- **`target-sync.ts` and seed-side `identity.sh`:** Retired once `seedctl update` supports full/incremental receive and `seedctl identity` / `capture` covers all seed paths. (`pivot-bdr.srv.pb`'s standalone `clone-reset.sh` stays untouched until that playbook gets its own runtime decision.)

---

## 3. One candidate pipeline and one I/O contract

### Unifying the three composites (`S4`)

Today [`provision.ts`](/files/seedctl/provision.ts), [`prepared.ts`](/files/seedctl/prepared.ts), and [`update.ts`](/files/seedctl/update.ts) are three separate implementations of the same progression, with three record directories, two freshness rules, and two ESP stagers (`boot.ts` vs `update-esp.ts`).

Collapse them into **`core/candidate.ts`**:

```text
  [1. Receive]  --->  [2. Materialize]  --->  [3. Configure]  --->  [4. Stage ESP]  --->  [5. Rehearse]  --->  [6. Activate]
  (btrfs send/recv)   (RW snapshots of        (policy:              (one unified          (required for        (sole pair.ts
   OS, K, M, mounts)   OS slot, M, mounts)     fresh-seed OR         ESP stager)           same-machine;        writer: root
                                               same-machine)                               optional for         default + ESP
                                                                                           fresh-seed)          pin)
```

| Mode | Target state | Volume set | Slot policy | Rehearsal | Stops |
|---|---|---|---|---|---|
| **`spawn`** (first install) | Blank GPT/Btrfs/ESP | OS + toolkit + machine (`current` or `original`) + selected mounts (+ optional home forks post-core) | `fresh-seed`: write fstab + mount units + mask healer + `identity arm` (`uninitialized\n`) | Optional (`seedctl verify`) | `--until received \| ready \| selected` |
| **`update os`** (same machine) | Committed pair | New OS generation only (reuses existing `machine`, `toolkit`, `home`, `homed` untouched) | `same-machine`: carry declared identity/hostname/network from current slot, regenerate fstab/units, never arm first boot | Mandatory OVMF old-kernel/new-root bridge | `--until received \| ready \| rehearsed \| selected` |
| **Standalone primitives** | Explicit caller handles | Single volume or single slot | Explicit `--profile` | Explicit | Single step |

Unifying the ESP stager is straightforward: a blank ESP is simply an ESP with zero existing entries and no conflicting shared files. One `stageBoot()` handles both first install and update, enforcing byte-identical loaders and version-named entries (`debian-<version>.conf`).

### One CLI dispatcher and result contract

Replace the 479-line if-chain in [`cli.ts`](/files/seedctl/cli.ts) with a **dependency-free declarative command table** (~250 lines) that drives option parsing, handle-bundle validation (`--disk --top --esp --confirm`), `--help` generation, and output emission.

Every command obeys four uniform rules (distilled from [`io0.glm54.md`](/design/seedctl/io0.glm54.md)):

1. **Exit codes:** `0` for `completed` or deliberate `stopped` (`--until`); `1` for operational `refused` or `failed`; `2` for usage/schema error (nothing touched); `130` for signal interrupt.
2. **One JSON envelope on `--json` (stdout only; narration on stderr):**
   ```json
   {
     "format": 1,
     "command": "spawn",
     "status": "completed | stopped | refused | failed",
     "changed": true,
     "result": { "...command-specific closed record..." },
     "records": [
       { "on": "target", "under": "top", "path": ".seedctl/pair/current.json", "sha256": "..." }
     ],
     "error": { "code": "state | identity | closure | capacity | busy | privilege | usage | io", "message": "...", "hint": "..." }
   }
   ```
3. **Target-relative record paths:** Every record on a target disk is reported as `{ on: "target", under: "top" | "esp", path: "..." }`. Transient private mount paths (`/run/seedctl-mnt-...`) never escape into JSON or receipts.
4. **No task-registry DSL:** Do not add `seedctl task`, `seedctl request --kind`, or `$` binding templates. High-level commands (`spawn`, `update`, `capture`, `configure`) already express the real operator workflows cleanly in TypeScript, while `--json` + `error.code` + `--plan ID` give shell harnesses, Python tests, and agents everything they need.

---

## 4. The command surface

Two levels maximum. Help output visibly separates **Operator commands** (the paved road) from **Primitives** (standalone/rescue plumbing).

### Operator commands (paved road)

| Command | Purpose |
|---|---|
| `seedctl status [--live \| --disk DEV ...]` | Observe live boot or offline disk selectors, closures, retained volumes, and recovery state (no mounts). |
| `seedctl discover` | Inventory attached disks, live backing disk exclusions, and sendable volumes on this host (no mounts). |
| `seedctl build os [VARIANT] [--from RO-OS]` | Build a base OS tree via `mkosi` effective graph (`host/build.ts`). |
| `seedctl build toolkit [--checkout DIR] --into DIR` | Assemble a flat, verified, read-only `toolkit/<arch>/<ver>-ro` Btrfs subvolume (zero tar). |
| `seedctl configure --os DIR --machine DIR [options] <plays...>` | Enter composed `systemd-nspawn` with live Compfuzor checkout and run plays + their own system install actions (`host/workbench.ts`). |
| `seedctl capture [options]` | Snapshot → generalize/unwind on private RW copy → validate → seal final named RO snapshot(s) (`core/capture.ts`). |
| `seedctl layout plan\|show\|apply` | Explicitly preview and apply destructive blank-disk GPT/Btrfs/ESP geometry (`core/layout.ts`). |
| `seedctl spawn [options]` | Preview/save plan or install a complete workstation volume set onto a blank target (`core/candidate.ts`). |
| `seedctl update os\|toolkit\|rollback [options]` | Update OS (with bridge rehearsal), rotate RO toolkit independently, or roll back OS one step. |
| `seedctl home fork\|sync [options]` | Fork a deactivated `systemd-homed` user subvolume to a child, or run reciprocal incremental Btrfs backups. |
| `seedctl retire [mark-boot] [options]` | Record a normal boot and explicitly reclaim an old OS generation + slot + unshared ESP payload. |
| `seedctl recover finish\|restore [options]` | Explicitly finish or restore an interrupted paired root/ESP switch. |
| `seedctl media create` / `seedctl verify` | Build a sparse bootable raw image via `layout` + `spawn`, or boot/prove a cold image under OVMF (`host/`). |

### Low-level primitives (standalone / rescue)

Preserved on the exact same `core/` functions for rescue, backups, and testing:

- `seedctl replicate` — Verified full or incremental local Btrfs RO snapshot transfer (OS-agnostic).
- `seedctl slot install | configure` — Snapshot a single RW slot or apply a slot policy.
- `seedctl boot stage | activate` — Stage a verified boot closure on ESP or commit a prepared candidate.
- `seedctl identity plan | arm` — Preview or arm `uninitialized\n` + scrub fixed clone identity set.
- `seedctl firstboot list | plan | reset` — Selective offline settings reset catalog.

---

## 5. Tracing the four core jobs

Following the [reimplementation reading guide](/design/seedctl/reimpl-reading-guide0.gpt62sol.md#what-to-bring-back-from-a-reimplementation-pass), here is how each job behaves end to end.

### Job 1: Configure this workbench

```sh
# Optional: branch from an existing RO OS and RO machine baseline into a writable workbench
sudo seedctl configure \
  --branch-os /var/builds/image/desktop/amd64/20261130-0900-ro \
  --branch-machine /var/builds/machine/desktop/amd64/20261130-0900-ro \
  --work /var/builds/work/portal-fix \
  --checkout "$HOME/src/compfuzor" \
  xdg-desktop-portal-umbriel.src.pb noctalia-greeter.src.pb noctalia-greeter-dm.etc.pb

# Edit a role or source file in ~/src/compfuzor, then re-run directly against the same writable workbench:
sudo seedctl configure \
  --os /var/builds/work/portal-fix/os \
  --machine /var/builds/work/portal-fix/machine \
  --mount compfuzor=/var/builds/work/portal-fix/compfuzor \
  --checkout "$HOME/src/compfuzor" \
  xdg-desktop-portal-umbriel.src.pb
```

- **Inputs:** Explicit writable `--os` and `--machine` subvolumes (or `--branch-*` RO origins + `--work` dir), optional `--mount NAME=DIR` sibling subvolumes, live `--checkout` (resolved before sudo: `--checkout` → `COMPFUZOR_CHECKOUT` → `$PROJECTS_DIR/compfuzor` → `$HOME/src/compfuzor`), and ordered playbooks or a profile name.
- **How it executes:** Binds `machine/{opt,srv,var/local,etc/opt,usr/local}` from `core/profile.ts`'s `machineTrees`, binds declared named mounts *after* their parent, binds the live checkout RO at `/run/compfuzor`, binds host Node RO at `/run/host-node` (on `PATH`, never touching `/usr/local/bin/node`), and runs Debian's `ansible-playbook -i 'localhost,' -c local` inside `systemd-nspawn --private-users=no`. Each play runs its own declared system install action before the next play runs.
- **Read-only preview vs write:** `--plan` validates the checkout, playbooks, Debian tree metadata (`assertTreeMetadata`), empty underlying OS mountpoints, and prints exact bind mappings and resolved git status/dirty state without entering nspawn or writing bytes. Apply mutates only the named writable workbench; on play failure, the writable workbench stays intact for immediate inspection and retry.
- **Owner of lasting state:** The operator's explicit workbench directory (`os`, `machine`, named mount subvolumes) and live Compfuzor checkout. Zero host database; zero collision with `/var/lib/machines` names.
- **Actionable error:** `error.code = "state"` — *"underlying OS mountpoint `/usr/local` in `os-work` is non-empty (contains `bin/foo`); remove or relocate shadowed files before mounting machine store."*

### Job 2: Capture this workstation

```sh
# Capture from a workbench:
sudo seedctl capture \
  --os /var/builds/work/portal-fix/os \
  --machine /var/builds/work/portal-fix/machine \
  --mount compfuzor=/var/builds/work/portal-fix/compfuzor \
  --into /var/builds \
  --flavor desktop --version 20261130-1430

# Or capture only the modified machine store from a running installed workstation:
sudo seedctl capture --live --what machine --into /mnt/top --version 20261130-1500
```

- **Inputs:** Explicit writable OS/machine/mount subvolumes (or `--live` to resolve the running workstation's active volumes), destination root `--into`, and `--version` (defaulting to UTC `YYYYMMDD-HHMM`).
- **Internal 3-step dance (never mutates donor):**
  1. Take a private writable Btrfs snapshot of the OS source into `<into>/.seedctl-stage-<uuid>/`.
  2. On that detached copy only:
     - If the source is a previously installed OS slot, compute its exact installer policy via `existingPolicy` and remove **only byte-for-byte matching** installer-owned `/etc/fstab`, `mountUnitNames`, enablement symlinks, and healer mask.
     - Run `identity('arm', staging)` + `verifyIdentity(staging)` (`uninitialized\n`, clear D-Bus ID, SSH host keys, random seed, credential secret, persistent journals).
     - Remove only the bounded empty skeleton directories and `/usr/local/man -> share/man` link; verify `validateImage` (empty persistent mountpoints) and `inspectGeneration` (complete `/boot` closure).
     - Stamp `seed-release.json`.
  3. Freeze via `btrfs subvolume snapshot -r` to `<into>/image/<flavor>/<arch>/<version>-ro`, flush, re-verify the RO result, and delete the private staging snapshot.
  - For `machine` and each named `mount`: verify no unexpected nested subvolumes, stamp `seed-release.json` on a private staging snapshot (never mutating the live writable store), freeze RO to `<into>/machine/<flavor>/<arch>/<version>-ro` (or `mount/<name>/<version>-ro`), and remove staging.
- **Read-only preview vs write:** `--plan` inspects the donor volumes, reports which installer-owned disk bindings would be unwound, flags any operator-edited `/etc/fstab` or mount units, checks for nested subvolumes, and reports final RO paths without creating snapshots.
- **Owner of lasting state:** The resulting named immutable `-ro` Btrfs subvolumes under `<into>`. No build-run database or `senders.json` is required to consume them later.
- **Actionable error:** `error.code = "state"` — *"`/etc/fstab` in the donor slot differs from installer-owned seed policy (line 4: custom NFS mount); review the diff, generalize a manual copy, or pass `--reset-fstab` to replace it in staging."*

### Job 3: Spawn onto that disk (A → B, then offline B → C)

```sh
# 1. Inspect available disks (no mounts):
seedctl discover

# 2. If the destination disk is not yet laid out (destructive, always separate):
sudo seedctl layout plan --disk /dev/disk/by-id/usb-TARGET-0:0 --profile seed --save
sudo seedctl layout apply --plan layout-v1-... --confirm /dev/disk/by-id/usb-TARGET-0:0

# 3. Preview and save the whole-workstation spawn plan:
#    Default: running retained OS + running RO toolkit + donor's CURRENT machine setup
sudo seedctl spawn --from live --disk /dev/disk/by-id/usb-TARGET-0:0 \
  --machine current --mount compfuzor --save-plan
#    (Or --machine original to relay B's pristine machine baseline with zero donor writes;
#     or explicit --os ... --toolkit ... --machine ... on a builder.)

# 4. Execute against the reviewed plan and target GPT UUID (optionally stopping at received|ready):
sudo seedctl spawn --plan install-v1-... --confirm <TARGET-GPT-UUID> [--until received|ready|selected]

# 5. Separately fork a personal homed user onto the newly installed disk:
sudo seedctl home fork --user ada --disk /dev/disk/by-id/usb-TARGET-0:0 --confirm <TARGET-GPT-UUID>
```

- **Donor capture rule for `--machine current`:** Read-only planning (`spawn --save-plan`) **never** secretly creates snapshots on the donor. Either the operator runs `seedctl capture --live --what machine` first and passes `--machine <captured-ro>`, OR `spawn --from live --machine current --save-plan` explicitly prints that `machine/current` will be captured to a named RO snapshot on apply—Wait: better yet, **keep plan binding strictly immutable!** Have `spawn --from live --machine current` either:
  - take an explicit `--capture` flag (making the donor RO capture an acknowledged pre-plan step that produces a concrete RO subvolume bound into the saved plan), or
  - resolve the latest captured RO snapshot when `--machine latest-capture`, and require `--capture` when capturing live `current`.
  That way, **every single volume in a saved `install-v1-...` plan is already an immutable, UUID-pinned RO snapshot at review time!**
- **What crosses and what the child retains:**
  - Receives `image/<flavor>/<arch>/<ver>-ro` (RO) → creates writable boot slot `image/.../<ver>`.
  - Receives `toolkit/<arch>/<kver>-ro` (RO) → sets `toolkit/<arch>/current -> <kver>-ro`.
  - Receives `machine/<flavor>/<arch>/<mver>-ro` (RO) → records it as `original` in `.seedctl/origin.json` → creates writable `machine/.../<mver>` and sets `machine/.../current -> <mver>`.
  - Receives any selected `mount/<name>/<ver>-ro` (RO) → records in `origin.json` → creates writable child and sets `current`.
  - Creates fresh empty `home/` and `homed/` state volumes.
  - Configures the OS slot (`fstab`, mount units including `run-seed-toolkit.mount` RO and `run-machine.mount` RW and named mounts ordered after `/opt`, healer mask, `identity arm`).
  - Derives and stages the ESP from the received OS `/boot`.
  - Commits Btrfs default + ESP pin via `pair.ts`.
  - Result: **B now holds the exact retained RO OS, RO toolkit, RO machine baseline, and writable working copies needed to boot standalone and spawn C completely offline.**
- **Owner of lasting state:** Target disk's Btrfs subvolumes, ESP, `.seedctl/origin.json`, `.seedctl/pair/current.json`, and (on the host, if `--save-plan` was used) `/var/lib/seedctl/plans/<id>.json`.
- **Actionable error:** `error.code = "identity"` — *"disk `/dev/disk/by-id/usb-TARGET-0:0` already contains a Btrfs subvolume (`image/desktop/amd64/20261126-ro`); `spawn` targets blank media only. Use `seedctl update` to update an existing seed, or `seedctl layout` to reformat explicitly."*

### Job 4: Update this machine

```sh
# 4a. Same-machine OS update (offline target, explicit handles or managed disk):
sudo seedctl update os --disk "$DISK" --source "$NEW_OS_RO" --confirm "$GPT" --until ready
seedctl update rehearse --disk "$DISK" --confirm "$GPT" --candidate "$CAND" --work-dir "$WORK"
sudo seedctl update select --disk "$DISK" --confirm "$GPT" --candidate "$CAND" --proof "$WORK/bridge.json"

# 4b. Independent toolkit update (zero touch to OS, ESP, or machine site files):
sudo seedctl update toolkit --disk "$DISK" --source "$NEW_TOOLKIT_RO" --confirm "$GPT"

# 4c. OS rollback (1 step back; machine store, toolkit, and homes untouched):
sudo seedctl update rollback --disk "$DISK" --confirm "$GPT"

# 4d. After normal boot of new OS, mark boot and explicitly retire the oldest (4th) generation:
sudo seedctl retire mark-boot --top "$TOP"
sudo seedctl retire --disk "$DISK" --version 20261124 --confirm "$GPT"
```

- **Inputs & result:**
  - `update os` receives the new OS generation (delta if exact `(uuid, transid)` parent exists on target, else full—never silently failing because of a missing delta parent if `--full` or auto-negotiated policy permits), creates a writable slot, carries declared `same-machine-v1` identity/hostname/network from the current slot, stages the version-named entry inertly on the ESP, requires an unprivileged OVMF old-kernel/new-root bridge rehearsal, and commits through `pair.ts`.
  - `update toolkit` receives `toolkit/<arch>/<ver>-ro` via Btrfs send/receive, verifies its layout and entrypoints, and atomically flips `toolkit/<arch>/current` + flushes. Previous toolkit RO snapshot remains retained until explicitly retired.
- **What survives boot and rollback:** `machine` (all of `/usr/local`, `/opt`, `/srv`, `/var/local`, `/etc/opt`), `toolkit/current`, `mount/*`, `home`, and `homed` are never touched or rewound by OS updates or OS rollback.
- **Owner of lasting state:** Target disk's `.seedctl/pair/` journal (current, previous, pending switch, retire intent) and `.seedctl/candidates/<id>/`. Rehearsal receipts live in the operator's private `--work-dir` until bound into `.seedctl/pair/` on commit.
- **Actionable error:** `error.code = "closure"` — *"incoming OS generation `20261130-1430-ro` lacks kernel modules for currently booted kernel `7.3.5+deb14-amd64`; bridge boot (`old kernel + new root`) cannot succeed. Include the previous kernel package in the new generation before preparing."*

---

## 6. Hard seams and explicit design rulings

### 6.1 Running `seedctl` from a read-only toolkit mount

- Mount `toolkit/<arch>/current` read-only at `/run/seed-toolkit` via `run-seed-toolkit.mount` (`RequiredBy=local-fs.target`), parallel to `run-machine.mount`.
- Inside `toolkit/<arch>/<ver>-ro`:
  ```text
  seed-release.json
  bin/seedctl              # exec /run/seed-toolkit/runtime/bin/node /run/seed-toolkit/seedctl/cli.ts "$@"
  bin/repart               # exec /run/seed-toolkit/runtime/bin/node /run/seed-toolkit/repart/repart.ts "$@"
  bin/mount-options        # exec /run/seed-toolkit/runtime/bin/node /run/seed-toolkit/mount-options/cli.ts "$@"
  bin/mise
  runtime/                 # Verified private Node
  seedctl/                 # Unified TS sources (core/ + host/)
  repart/                  # Thin CLI + defs/, importing ../seedctl/core/*
  mount-options/
  ```
- Place stable OS-owned symlinks in `/usr/bin/{seedctl,repart,mount-options}` → `/run/seed-toolkit/bin/...` (and `/usr/bin/mise` or site PATH as desired). Putting the public entrypoints in OS-owned `/usr/bin` rather than machine-owned `/usr/local/bin` guarantees:
  1. Site additions in `/usr/local` never conflict with toolkit rotation.
  2. Root deployment and `bridge-rehearse` always invoke the exact selected `/run/seed-toolkit/bin/seedctl`.
  3. Both [`bridge-rehearse.ts`](/files/seedctl/bridge-rehearse.ts) and [`bridge-rehearse-guest.sh`](/files/seedctl/bridge-rehearse-guest.sh) are updated in the same cut to spell `/run/seed-toolkit/bin/seedctl`.
- `repart`'s writable state (`var/`) moves to `/var/lib/seedctl/repart` (overrideable via `--state-dir`).

### 6.2 Capturing a used OS without turning `seedctl` into a config-diff guesser

Capturing a fresh mkosi workbench is easy; capturing a booted/used OS slot is the hardest boundary. The rule must be crisp:
- `core/capture.ts` knows the **exact** files and links `core/profile.ts` (`configureSlot`) writes: `/etc/fstab`, `mountUnitNames`, their `local-fs.target.requires/` symlinks, and the `xfs_healer@-.service` mask.
- On the private writable staging snapshot, `capture` computes `existingPolicy` for the donor disk and checks each file byte-for-byte. Exact matches are removed cleanly so the captured OS passes `validateImage` and is ready for a fresh child disk's bindings.
- **Any operator modification to `/etc/fstab` or a seed mount unit causes an immediate refusal naming the exact path.** The operator decides whether to strip it on a branch or pass `--reset-disk-bindings`. Generalization never silently discards operator edits, and never runs arbitrary playbooks to "clean" a tree.

### 6.3 Personal homes: independent forks, separate machine authority

- Ship Debian's `systemd-homed` + PAM/NSS + `DefaultStorage=subvolume` in the workstation OS image recipe (`mkosi.src.pb` / `vars/pkgs.yaml`).
- `seedctl home fork --user <login> --disk <target>` runs **after** core `spawn`:
  1. Queries `homectl` on donor; verifies native Btrfs subvolume storage; requires deactivated home (never snapshots an active dirty home without explicit quiescence).
  2. Checks for nested subvolumes beneath `/home/<login>.homedir` and inventories them explicitly (never silently drops nested subvolumes).
  3. Snapshots `<login>.homedir` itself read-only, sends via `btrfs send [-p]` into target's `backup/home/<donor-name>/<login>/<ver>-ro`, and creates a writable snapshot at target's `/home/<login>.homedir`.
  4. Never copies the donor's `/var/lib/systemd/home/local.private` signing key. On C's first boot, C generates its own machine ID and signing authority, trusts the donor's public signing key per policy (or re-signs at adoption), and adopts `/home/<login>.homedir`.
- Later, `seedctl home sync --user <login> --to <peer>` performs reciprocal incremental Btrfs send/receive into `backup/home/<origin>/<login>/`, keeping peer backups strictly out of `/home` so both machines can diverge freely in files and passwords while retaining fast incremental backups of each other.

### 6.4 Where software belongs (OS vs `machine`)

Both placements work naturally without a compatibility matrix:
- **OS (`image`):** Debian base, kernel + generic initrds, `systemd-homed`, boot/hardware drivers, and any desktop/system software the operator wants to advance and roll back atomically with Debian.
- **Machine (`machine`):** `/usr/local`, `/opt`, `/srv`, `/var/local`, `/etc/opt`—Compfuzor-installed software, source builds (like `umbriel` and `xdg-desktop-portal-umbriel`), and site configuration. Because `machine` is now captured and replicated via `btrfs send | receive` (with `current` as the spawn default and `original` retained in `.seedctl/origin.json`), B's working software travels to C automatically and survives OS updates/rollbacks on C.
- **Authoring profile (`/opt/compfuzor`):** Optional named sibling subvolume `mount/compfuzor`, mounted after `/opt`. Captured and sent independently when selected; omitted on non-authoring machines.

---

## 7. Cut plan and retirement table

Every cut leaves the system working, adds targeted proof, and **deletes the superseded path in the same wave**—no permanent dual implementations.

| Cut | Deliverable | Proof | Superseded code deleted |
|---|---|---|---|
| **1. Pure-Btrfs toolkit (`K`)** | `seedctl build toolkit` renders `seed-machine.opt.pb` into a flat Btrfs subvolume and seals `toolkit/<arch>/<ver>-ro`; `seed-profile.ts` adds RO `run-seed-toolkit.mount`; `repart` moves state to `/var/lib/seedctl/repart` and imports shared modules directly; `install-plan.ts`, `provision.ts`, `prepared.ts`, `managed.ts`, and `bridge-rehearse*` consume RO `K`; `update toolkit` becomes receive + symlink swap. | B boots with RO `/run/seed-toolkit`, rotates to `K2` without touching a site file in `/opt` or `/usr/local`, and relays `K2` to C via `btrfs send`. | Tar writer in `seed-clean-build.sh`; `machine-seed.ts` tar reader/extractor; nested 3-package surgery in `machine-rotate.ts`; `repart`'s copied `etc/slot-lib/`. |
| **2. Composed workbench (`build` + `configure`)** | Absorb `seedbuild.ts` into `host/build.ts`; implement `host/workbench.ts` (`seedctl configure`) binding `os-work` + `machine-work` + named mounts from `core/profile.ts`, live checkout at `/run/compfuzor`, host Node at `/run/host-node`. Run role-owned system installs in-play. Move seed OS defaults into `mkosi.src.pb`. | Uncommitted edit in `xdg-desktop-portal-umbriel.src.pb` + `noctalia-greeter-dm.etc.pb` lands apt deps in `os-work`, portal in `machine-work/usr/local`, leaves underlying OS mountpoints empty, and does not touch any `/var/lib/machines` instance. | `seedbuild.ts`; `machine-install.ts`'s name-guessing target search, guessed `install.sh` loop, `/root` Zim sweep, and `/usr/local/bin/node` stub cleanup; `seed-clean-build.sh` config-patching hacks. |
| **3. Staged capture (`capture`)** | Implement `core/capture.ts`: detached private writable snapshot → `identity arm` + exact installer-binding unwind + bounded skeleton/boot normalization + `seed-release.json` stamp → named RO snapshot for OS, `machine`, and named mounts. | Capture a fresh workbench, capture a booted/used OS slot (refusing on modified `/etc/fstab`, succeeding on clean policy), and capture live `machine/current` without altering donor. | `seed-clean-install.sh senders`. |
| **4. Unified candidate pipeline & `spawn` / `media`** | Merge `provision.ts`, `prepared.ts`, and `update.ts` around `core/candidate.ts` and one unified ESP stager (`core/boot.ts`); add `origin.json` binding for `original` vs `current` machine; expose `seedctl spawn`, `seedctl media create`, `seedctl verify`. | Full A → B spawn with OS + K + `current` M + named mount; deliberate `--until received` / `ready` resume; `update os` + bridge rehearsal + rollback through the exact same candidate engine. | `seed-clean-build.sh`, `seed-clean-install.sh`, `seed-clean-resolve.py`, `seed-clean-evidence.py`, `target-sync.ts`, duplicated ESP stager `update-esp.ts`. |
| **5. Declarative CLI, I/O envelope & `home`** | Replace `cli.ts` if-chain with declarative command table, uniform JSON envelope, refusal codes, exit codes `0/1/2/130`, and target-relative record paths. Add `systemd-homed` to workstation pkgset and implement `core/home.ts` (`seedctl home fork \| sync`). | Unprivileged round-trip envelope/schema/refusal tests; deactivated `ada.homedir` forked A → B with distinct machine signing authority and reciprocal incremental backup. | Hand-written `cli.ts` dispatch; stderr regex matching in harnesses. |
| **6. Offline A → B → C workstation proof** | Extend [`seedctl-guest-proof.py`](/tests/integration/seedctl-guest-proof.py): A spawns B; B adds a `/usr/local` artifact and user home data; A is detached; B captures & spawns C offline; C boots independently, activates Umbriel portal + forked home, updates OS, and rolls back OS with machine artifact and home intact. | End-to-end OVMF verdict across two hops (A → B → C) and post-rollback persistence check. | Outdated clean-build runbooks replaced by unified `seedctl` guide. |

---

## 8. Decisions left for the operator

Only four policy choices remain genuinely open before Cut 1 starts:

1. **CLI name:** Keep `seedctl` as the single monolithic command name (recommended—already established across docs, tests, and guest paths), or adopt a shorter top-level name?
2. **Toolkit public symlinks:** Put stable symlinks (`seedctl`, `repart`, `mount-options`) in OS-owned `/usr/bin` pointing to `/run/seed-toolkit/bin/*` (recommended—completely decoupled from writable `/usr/local`), or add `/run/seed-toolkit/bin` to default system `PATH` only?
3. **Donor capture during `spawn --from live --machine current`:** Require an explicit `--capture` flag (or separate `seedctl capture`) so `spawn --save-plan` stays strictly read-only on both donor and target and binds an immutable RO snapshot UUID at plan time (recommended), or allow `spawn --save-plan` to create the donor RO capture automatically?
4. **First-user enrollment policy on a fresh child:** When spawning a personal profile without an existing `--home` fork, should `spawn` stay account-neutral (operator runs `homectl create` / `seedctl home fork` explicitly), or accept a declarative user-record seed?
