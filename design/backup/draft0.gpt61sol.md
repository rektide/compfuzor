---
type: DesignProposal
title: Shared backup jobs — capture, verify, deliver
description: Assess the k3s and OpenCode backup helpers and propose a Compfuzor backup subsystem with explicit consistency, destination, and recovery boundaries.
resource: /design/backup/draft0.gpt61sol.md
status: proposed
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-05}
sources:
  - resource: opencode://ses_e5258aa44fferj6FGQtHxF4dpc
    title: quick-eagle — inspect existing backup utilities, assess extraction boundaries, and pitch shared backup jobs
  - {resource: /k3s.srv.pb, title: Snapshot export units and inventory inputs}
  - {resource: /files/k3s-server/snapshot-sync.sh, title: Existing immutable snapshot copy and credential mirror}
  - {resource: /files/k3s-server/lib.sh, title: Instance discovery and source-read privilege}
  - {resource: /files/k3s-server/restore.sh, title: Application-owned destructive recovery procedure}
  - {resource: /opencode.src.pb, title: Backup declarations and documented deployment behavior}
  - {resource: /files/opencode/backup.sh, title: Bash mirror and SQLite backup implementation}
  - {resource: /files/opencode/backup.ts, title: TypeScript port and current execution boundaries}
  - {resource: /tests/integration/opencode_backup_bin.test.py, title: Existing rendering and help smoke test}
  - {resource: /doc/subsys.md, title: Transform and synthesis contribution pattern}
  - {resource: /tasks/compfuzor.includes, title: Actual generator and systemd ordering}
  - {resource: /tasks/compfuzor/vars_systemd_unit.tasks, title: Root rendering, inherited defaults, and install policy}
  - {resource: /files/runtime/compfuzor-runtime.ts, title: Existing multicall runtime delivery boundary}
  - {resource: /files/actions/model.ts, title: Existing prepared domain-operation restrictions}
  - {resource: /doc/config/consumer-toolkit.md, title: Bundled runtime delivery precedent}
  - {resource: /doc/k3s-drift-recovery.md, title: Operational account and root-squash motivation}
  - {resource: /files/wuuk-y0510/backup.sh, title: Private no-clobber artifact publication precedent}
  - {resource: /doc/archive-toolkit/custody.md, title: Repository custody is not runtime-state backup}
---

# Shared backup jobs — capture, verify, deliver

## Recommendation

**Build a backup subsystem, not a parameterized copy of OpenCode's script.**
`gen_backup` should synthesize declarative backup jobs into shared runtime,
specification, status, and optional timer artifacts. Reuse small capture kinds
and delivery mechanisms. Keep application recovery semantics with applications.

The payoff is larger than removing duplicated rsync calls: a successful run
would explain **what was captured, its consistency limits, where verified bytes
landed, and which recovery prerequisites accompany them**. Today those answers
are scattered across scripts, unit configuration, and operator knowledge.

This is a proposal, not an accepted schema or implementation authorization.
No backup jobs, timers, pruning, restores, or production experiments were run.

## Basis and present capability

Source baseline: Compfuzor parent commit `f0f4dc9e`, with the inspected backup
files unchanged in the starting working copy. Unrelated `.beads/` and
`sidepkg.opt.pb` work was excluded. Assessment is source-derived except for the
checks listed below; no deployed binary, mount, or restore was inspected.

| Existing surface | Useful capability to preserve | Boundary |
|---|---|---|
| [k3s snapshot sync](/files/k3s-server/snapshot-sync.sh) | Copies existing snapshot zips without clobbering, optionally mirrors credentials, scopes retention to cadence names | Exports backups; does not create the etcd snapshots |
| [k3s units](/k3s.srv.pb) | Hourly retry without restart storms; optional sink-owner UID plus read capability for root-squashed NFS | System service identity matters independently of source ownership |
| [OpenCode Bash helper](/files/opencode/backup.sh) | Multiple local/SSH targets, live mirror, DB-only/config selections, Btrfs versions, SQLite online backup and integrity checks | Several distinct backup products share one CLI |
| [OpenCode TS helper](/files/opencode/backup.ts) | Ports the same behavior into a language already used by shared runtimes | Still OpenCode-specific; not an independent backup library |

Other backup-shaped work should not be swept in automatically. The
[camera helper](/files/wuuk-y0510/backup.sh) captures hardware through a
device-specific tool; its private staging and no-clobber publication are useful
precedents, not a reason to generalize flashing. The
[archive custody toolkit](/doc/archive-toolkit/custody.md) explicitly concerns
repository custody, not application-state recovery.

## What extraction must improve

These are source-derived findings, not incident reproductions.

1. **Mirroring is not database capture.** OpenCode's normal path rsyncs a live
   directory, including DB/WAL files, then optionally snapshots the destination
   subvolume. That freezes whatever rsync obtained; it does not make the SQLite
   copy transactionally consistent. The existing `.backup` path is the stronger
   DB primitive. Its guarantee is per database, not a single transaction across
   every DB, auth file, and configuration file.
2. **A directory is not a mounted backup device.** Both helpers check path
   existence; neither proves that the expected filesystem backs it. A mount
   disappearing while leaving its underlying directory could redirect writes
   onto the host filesystem. Autofs needs a bounded access to trigger it, then
   mount validation—not a blanket requirement that the leaf be a mountpoint.
3. **No-clobber is not verified publication.** k3s copies directly to final
   names with `cp -n`. An interrupted partial destination can remain and be
   skipped forever. Source enumeration runs in process substitution, whose
   failure is not propagated by the surrounding `set -e` copy loop. The generic
   runtime must check discovery and publish only complete, checked artifacts.
4. **Success is currently too broad.** OpenCode warns and continues when
   Btrfs version creation fails. Transfer failure aborts later targets, whereas
   missing targets are accumulated. The shared runtime should attempt every
   independent destination and report capture, transfer, versioning, and
   retention outcomes separately. Required guarantees failing must fail the run.
5. **Secrets need historical association.** k3s overwrites one `creds/`
   directory and silently skips unreadable sources. OpenCode's SQLite-only
   snapshot captures DBs, not auth/config. Neither behavior establishes a
   complete fresh-machine recovery kit. Required/optional companions, sensitivity,
   and their relationship to a generation must be explicit. Precisely which
   k3s secrets are necessary for each supported recovery remains a k3s contract
   to verify; script comments alone are not that proof.
6. **Job ownership is not deployment naming.** OpenCode's deployments share
   their data root. Automatically installing one backup timer per instance would
   create competing writers for the same state and destinations. A primary-only
   job owner is the sensible initial policy; no cross-host coordination is
   implied by a local lock.

The scripts contain no shared locking protocol. Their whitespace-separated
target/SSH settings and SSH command construction are also poor inputs for a
general API. Use structured paths and argument arrays, with explicit remote
shell quoting or a fixed remote protocol. Local argv safety does not survive
SSH's remote shell automatically.

## Ownership and execution model

```text
BACKUPS + named targets
  -> sub_backup: validate/normalize -> SUBSYSTEM.backup.spec/contrib
  -> gen_backup: shared artifacts
  -> backup command: preflight -> capture -> verify -> deliver -> receipt
```

| Owner | Responsibilities |
|---|---|
| Application playbook | State paths, required companions, source identity, selected jobs, supported recovery procedure |
| Capture kind | Obtain usable bytes and state the exact consistency guarantee |
| Backup runtime | Locks, private staging, checksums, destination checks, fan-out, publication, receipts, optional explicit retention |
| Destination adapter | Local or SSH filesystem operations and declared storage capabilities |
| Systemd integration | Manager scope, run identity, capabilities, timers and bounded execution |

Start with three capture kinds, implemented only as consumers need them:

- **`artifacts`:** collect finalized immutable producer outputs. k3s continues
  owning snapshot creation and its local retention; backup owns off-box copies.
  Treat each snapshot plus its declared companions as a recoverable object,
  rather than recopying the entire historical directory each hour.
- **`sqlite`:** use SQLite's online backup mechanism, check the resulting DB,
  checksum it, and package declared companions. Capture once into a private
  local stage, then deliver those same bytes to every target. The existing
  tools capture separately per target, producing potentially different states.
- **`tree`:** copy a declared file selection, explicitly labeled live/best-effort
  unless the owner supplies a real quiescence/snapshot mechanism. Useful for
  config and auxiliary state, not an automatic DB-consistency claim.

Separate capture from destination layout:

- **Generations:** immutable completed sets on ordinary filesystems. Recommended
  default for consistent SQLite captures; no Btrfs prerequisite.
- **Append:** verified immutable objects, suited to already-produced k3s zips.
  An existing matching object is success; a same-name/different-content object
  is a conflict, not permission to overwrite.
- **Mirror:** optional explicitly mutable convenience copy. Deletion requires
  explicit policy and ownership of that subtree. It is not the sole recovery
  history. Btrfs readonly versions can cheaply version a mirror, but are an
  optional storage optimization, not a capture guarantee.

Do not start with arbitrary shell before/after hooks, a plugin framework, cloud
providers, or automatic service-stop/start orchestration. A future command
capture kind can follow a concrete consumer with a defined output contract.

Use named jobs instead of growing application-specific flags: OpenCode's
`--db-only`, `--config` and `--snapshot` become explicit DB, config and optional
live-mirror jobs. Proposed verbs for `backup.mjs` are `plan`, `run`, `status`,
`list`, `verify`, and `prune`, with named-job selection. `plan` performs no
capture or filesystem writes and states
which bounded read probes it performs; `run` is explicit execution. Do not make
a nominal dry run create staging directories, subvolumes, or completion records.

## Candidate declaration

Illustrative vocabulary, not a promise of exact field names:

```yaml
BACKUP_TARGETS:
  bitblaster:
    transport: local
    path: /mnt/bitblaster/backup/opencode
    guard:
      mount: /mnt/bitblaster
      fstype: [nfs, nfs4, cifs]

BACKUPS:
  databases:
    capture:
      kind: sqlite
      root: "{{ ansible_user_dir }}/.local/share/opencode"
      include: ['*.db']
    companions:
      - path: "{{ ansible_user_dir }}/.local/share/opencode/auth.json"
        as: auth.json
        required: true
        sensitive: true
    targets: [bitblaster]
    publish: generations
    schedule: false
    retention: false
```

This deliberately replaces the current `BACKUP_TARGETS` string-list shape
when OpenCode adopts the subsystem; do not support two implicit interpretations.
For an SSH target use distinct `host`, absolute `path`, and `ssh_args` fields.
Its guard is evaluated on that host. Reject unknown keys, duplicate identities,
path traversal, invalid counts, unsupported transports and impossible policies.

The declared `auth.json` is an example of a required recovery companion, not
evidence that it exists on every installation. Applications choose the actual
inventory, XDG roots, and optionality. Do not bake the author's home into the
runtime or infer a complete application backup from a familiar directory name.

A k3s job would instead declare its snapshot directory, zip selection and
companion inputs, plus system-manager execution as the sink owner with explicit
`CAP_DAC_READ_SEARCH` if needed. Avoid making that broad read capability a
default. Its timer can retain the current hourly cadence; agents must declare
no control-plane backup job.

## Safety and result contract

**Before capture:** acquire the local source/job lock; validate source identity
and readable required inputs; reject source/destination overlap in both
directions and aliased overlapping destinations. Locks must cover shared
OpenCode state across deployment names. A destination namespace has one
declared writer; multi-host shared writers require a separate tested protocol.

**Before destination writes:** trigger autofs with a bounded probe, then validate
the covering mount and any declared source identity/filesystem constraints.
Do not create a missing target root and accidentally mask an outage. Revalidate
before publication, while acknowledging that path-based checks cannot eliminate
every concurrent unmount race. A strict mode needs a stronger mount-reference
strategy and dedicated testing; do not advertise race-proof protection.

**Capture and publish:** private staging (`0700`, secret files `0600`), checked
enumeration/child statuses, deterministic inventory, checksums and producer
metadata. Stage destination content under a unique incomplete name on that
destination filesystem; verify it before publishing a final generation with a
completion manifest. Use same-filesystem rename where supported and document
network-filesystem limitations. Never call a visible incomplete directory a
completed backup. Crash leftovers remain inspectable; no automatic broad sweep.

SQLite staging requires space for full DB copies; preflight capacity and bound
busy waits/subprocess lifetimes. A failed or timed-out capture cannot reuse an
older stage as this run's result. On CIFS/NFS, local mode bits alone do not prove
confidentiality: target ACL/export policy must protect secret-bearing backups.
Do not log secret contents. Checksums detect changed bytes, not a malicious
backup server; encrypted/untrusted storage remains a separate backend decision.

For immutable k3s objects, companions need capture timestamps/digests and an
honest association claim. Reading today's credentials beside an old snapshot
does not prove they match. Rotation-safe historical pairing needs capture at
production time or application evidence; mark uncertain imports accordingly.

**Report:** preserve target-specific last attempt and last successful delivery,
source capture time, checksum verification and capture semantics. “Sync ran
this hour” must not conceal that the newest producer snapshot is days old.
Per-target failure should not prevent delivery of an already captured set to
other targets. Policy determines whether every target is required; default all
declared targets are required. Failed verification never advances last success.

Do not silently downgrade required versioning to an unversioned mirror. Treat
rsync exit 24 as a source-kind policy: it may be an acknowledged live-tree
warning, but is a failure for an immutable or staged artifact set.

**Retention:** disabled unless explicitly selected. Expose `prune` as a plan
and require `--apply` to delete; scheduled pruning needs a separate explicit
opt-in. Only completed owned generations/objects are candidates, with milestone
protection and retention-class metadata. Never delete arbitrary filename-prefix
matches, imported backups, or sources. Keep capture/delivery success distinct
from retention failure. Existing configured retention is a deliberate adoption
decision, not permission for the new generator to delete historical layouts.

**Recovery:** `list`, `verify`, and later explicit export-to-new-directory are
appropriate shared operations. Application activation is not. k3s's
`--cluster-reset`, topology restrictions and token handling stay in its
[restore procedure](/files/k3s-server/restore.sh). Restoring an OpenCode DB
also needs its application execution-claim policy; integrity checks do not
establish that a cloned server can safely resume sessions.

## Fit with Compfuzor

Follow [the subsystem contract](/doc/subsys.md): `sub_backup.tasks` owns
normalization and `SUBSYSTEM.backup`; `gen_backup.tasks` merges contributions,
not backup execution. Proposed outputs:

```text
etc/backup/spec.json
bin/backup.mjs
bin/status-backup.sh
optional <NAME>-backup-<job>.service/.timer
```

Keep source grouped under `files/backup/` (model, captures, delivery, runtime),
compiler code under `library/filter_plugins/`, and tests beside the matching
existing test families. My lean is TypeScript delivered through the existing
[bundled runtime](/doc/config/consumer-toolkit.md), with a backup alias and
domain-local modules—not a third independent script or raw TS copied to targets.
Use rsync, SQLite and Btrfs tools where useful instead of reimplementing them.
This introduces a Node runtime requirement to k3s backup jobs; declare/check it
explicitly. If Node-free recovery hosts become a requirement, revisit the delivery
choice rather than maintaining Bash and TS engines in parallel.

Two integration seams matter:

1. [Systemd generation currently runs early](/tasks/compfuzor.includes), before
   most `gen_*` tasks. Compile/publish backup job roots before
   `vars_systemd_unit.tasks`; merge other artifacts before artifact and status
   synthesis. Adding timer data in a late generator alone will not work.
2. Root sections still merge global service sections in
   [the renderer](/tasks/compfuzor/vars_systemd_unit.tasks). Generated backup
   roots must neutralize inherited app defaults (restart, environment,
   credentials, aliases and executable hooks), with regression tests. Reuse
   unit installation, rather than implementing another systemctl installer.

The service should be timer-activated, oneshot, `Restart="no"`, bounded, and
without the application's deployment env. The timer owns retry; running a
backup must not be part of ordinary install/build. Render/install/activation
remain distinct; a persistent timer can run immediately on activation.

Contribute a reporter to existing `STATUSES`. Default status reads local
receipts and reports never-backed-up/stale/failed states; remote validation is
an explicit bounded probe. Keep backup CLI verbs out of the install action.
The [prepared domain-operation model](/files/actions/model.ts) currently admits
config/keybindings, not backup: do not pretend that adding an alias grants a
native prepared backup operation. Extending that framework is not a prerequisite
for a standalone backup command and timer.

## Alternatives and coherent landing sequence

**Only extract a Bash library:** smaller initial diff, but retains ambiguous
products, secret association, and fragile shell configuration. Useful emergency
deduplication; not the recommended destination.

**Delegate storage to restic/Borg:** attractive encryption, deduplication and
portable retention, especially for non-Btrfs targets. It still needs consistent
application capture and recovery inputs. Keep that backend option open; do not
commission a repository/key lifecycle and a new storage dependency merely to
replace today's filesystem exports. No backend compatibility was tested here.

Recommended sequence, each independently reviewable:

1. **Shared contract and k3s exporter:** artifacts, guarded local target,
   verified publication, companion declarations, locking, receipts/status and
   existing timer/identity behavior. Keep snapshot production and restore native.
   Prove interrupted copy retry and root-squash access before replacing the
   current exporter; preserve historical sink contents untouched.
2. **OpenCode consistent generations:** SQLite capture once plus declared
   companions, fan-out to filesystem targets and primary-only ownership. Make
   the consistent DB product the recommended recovery path. Add SSH through the
   same target interface with real remote quoting/path tests.
3. **Convenience parity where still wanted:** tree selection, explicit mutable
   mirrors, Btrfs versions and opt-in retention. Retire both bespoke OpenCode
   implementations after acceptance and parity checks. No automatic old-file
   cleanup or compatibility engine is proposed.

Arrival evidence must include a live-WAL SQLite fixture; partial/truncated
destination recovery; discovery/read failure; wrong/unmounted destination;
spaces/quotes in local and SSH paths; one failed target with another succeeding;
concurrent manual/timer runs; required-secret failure; interrupted publication;
strict Btrfs policy failure; disabled pruning and protected milestones; inherited
unit isolation; and absence of duplicate instance owners. Unit/fake-command
tests alone cannot establish NFS root-squash, autofs, Btrfs privilege or remote
filesystem semantics. Those need disposable integration environments, not the
operator's backup sinks. A recovery rehearsal is the final evidence for a
recovery-kit claim, separate from successful copy/checksum tests.

## Checks and coverage

Performed in this assessment:

- `ansible-playbook k3s.srv.pb --syntax-check` — passed.
- `ansible-playbook opencode.src.pb --syntax-check` — passed.
- `python3 tests/integration/opencode_backup_bin.test.py` — passed: rendered
  Node bin/shebang and `--help`, **not** transfer, capture or restore behavior.
- `rkt check --okf README.md design/backup/draft0.gpt61sol.md` — passed:
  document structure, local links/anchors and session provenance.
- Direct inspection of both scripts, k3s privilege/recovery helpers, pipeline,
  systemd renderer, contribution patterns and shared-runtime delivery.

Not established: deployed configuration, actual backup freshness, mount identity,
historical credential sufficiency, root-squash operation, or successful restore.
Checks on the existing code are not verification of this unimplemented design.

## Connections and next decision

- [Toolkit map](/README.md#developer-storage) points here as a proposed direction,
  not an installed backup capability.
- [k3s drift recovery](/doc/k3s-drift-recovery.md#the-toolkit-filesk3s-server-deployed-to-dirbin)
  supplies operational requirements worth preserving; the native
  [cluster rebuild runbook](/doc/k3s-cluster-rebuild.md) owns recovery action.
- [CONFIG runtime delivery](/doc/config/consumer-toolkit.md) is packaging
  precedent, not a proposal to make backup an instance of configuration assembly.
- [Camera publication](/files/wuuk-y0510/backup.sh) supplies an existing private,
  no-clobber capture example. Its hardware validation stays device-owned.

The decision to accept first is the ownership boundary: **shared capture and
delivery jobs, application-owned recovery**. Next choose whether Node-based
delivery and generation-first SQLite backups are desirable. Exact schema names,
storage backend expansion and automatic retention can remain open without
blocking that architectural choice.
