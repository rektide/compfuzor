---
type: Report
title: Opening workbench — scheduler policy in a composed headless tree
description: Exercised explicit writable OS and machine subvolumes with a live Compfuzor checkout, showing role-owned rule publication, failure and retry, and the /usr/local shadowing conflict.
resource: /design/seedctl/workbench-build0.gpt62sol.md
status: draft
generated: {by: 'model:openai/gpt-6.2-sol#high', at: '2026-12-02'}
sources:
  - {resource: 'opencode://ses_dc775caabffeHAQyeF44jkf7cH', title: 'Worktree composition, shadowing refusal, scheduler failure and live retry'}
  - {resource: /design/seedctl/baseline-build0.glm53m.md, title: 'Measured immutable baseline used as the snapshot parent'}
  - {resource: /design/seedctl/unified-seedctl0.gem4.md, title: 'Proposed workbench mount layout and execution contract'}
  - {resource: /files/mkosi/seed-workbench.ts, title: 'Standalone experiment entry point'}
  - {resource: /kernel-io-scheduler.etc.pb, title: 'Role-owned persistent scheduler installation and optional live activation'}
---

# Opening workbench: scheduler policy without activation

The scheduler play published `mq-deadline` into an independent writable OS snapshot
and machine store. No post-play installer was needed: the play invoked its own
generated `install-udev.sh`. An OS-side symlink points to the rule on the machine
store; Ansible materialized that rule and its helpers from the live checkout. The
operator can enter the same composed view without rerunning Ansible.

## Poke the existing workbench

From `/home/rektide/src/compfuzor` in Bash, with native root via `sudo`:

```bash
R=$PWD
S=$R/.test-agent/seedctl-workbench0
B=$R/.test-agent/seedctl-baseline0/baseline/20261202-ro
W=(sudo /usr/bin/node "$R/files/mkosi/seed-workbench.ts" \
   --os "$S/os" --machine "$S/machine" --checkout "$S/checkout")
P=(--extra-vars '{"IO_SCHEDULER":"mq-deadline","IO_SCHEDULER_ACTIVATE":false}' \
   kernel-io-scheduler.etc.pb)
"${W[@]}" --plan "${P[@]}"       # mount and command argv, Git revision/dirty state; no nspawn
"${W[@]}" "${P[@]}"              # apply after editing $S/checkout, without committing
"${W[@]}" --exec -- /bin/bash --noprofile --norc -i
"$S/probe.sh" "$R"               # assertions with the two demo comments still in place
```

The runner uses unregistered direct-exec nspawn (systemd 262), one local Ansible
invocation per play, with private networking and no host udev socket. It refuses a writable `/sys`
before executing the guest command. Checkout and `/usr/bin/node` v26.12.0 are RO at
`/run/compfuzor` and `/run/host-node/bin/node`, respectively; Node is on guest PATH
without an on-disk stub. Use trusted roots, worktrees, and commands; do not run
concurrently. Plan validates placement/metadata, not YAML or play effects, and
prints the arguments verbatim (don't pass secrets inline).

### How the stores were prepared

`$S/checkout` is a writable local Git clone detached at `ed9b1fd52f171282a987034465234eca7a08237b`
with the current scheduler play copied in, plus two uncommitted demo comments.
On a new scratch root use separate sibling paths for `os`, `machine`, `checkout`.
The measured baseline itself stays RO.

```bash
git clone --local --no-hardlinks --no-checkout "$R" "$S/checkout"
git -C "$S/checkout" switch --detach ed9b1fd52f171282a987034465234eca7a08237b
cp "$R/kernel-io-scheduler.etc.pb" "$S/checkout/"
sudo btrfs subvolume snapshot "$B" "$S/os"
sudo btrfs subvolume create "$S/machine"
sudo install -d -m 0755 "$S/machine"/{etc/opt,opt,srv,usr/local,var/local}
"${W[@]}" --plan "${P[@]}"       # expected refusal before relocating /usr/local
sudo mv -- "$S/os/usr/local" "$S/os/usr/local.baseline"
sudo install -d -m 0755 "$S/os/usr/local"
sudo cp -a --reflink=always "$S/os/usr/local.baseline/." "$S/machine/usr/local/"
```

The baseline includes a 202,428,080-byte `bin/mise`, its 398,689-byte manual and
the Debian `/usr/local` skeleton. All would have been hidden. The runner rejected
even the first inspection plan (`logs/shadow-refusal.log`). The explicit rename
parks the original in the scratch OS for inspection; the reflink preserves mise
in the composed view. This is **workbench setup evidence**, not the desired
packaging policy. The OS mountpoints `/opt`, `/srv`, `/var/local`, `/etc/opt`,
and `/usr/local` are now all empty outside composition.

## Evidence and limits

- First ran with `--extra-vars '{"IO_SCHEDULER":"mq-deadline","IO_SCHEDULER_ACTIVATE":true,"BINS_RUN_BYPASS":true}'`
  in place of the offline vars in `P`. Publication finished; the reload
  then failed with `Failed to connect to udev via varlink: No such file or directory`
  and Ansible exited 2 after 25.6 s. Immediate sysfs apply was disabled by
  `BINS_RUN_BYPASS`; no host udev socket was shared. The two stores stayed in place.
- Inserted an `opening-workbench-live-edit` comment in `UDEV_RULES[0].content`
  and in `files/kernel-io-scheduler/apply.sh` in `$S/checkout`. A bad indent
  first failed YAML parsing (exit 4, 0.65 s). Correcting it and rerunning `P`
  on the same trees picked up **both** edits in 24.9 s; activation tasks were skipped.
  The next unchanged run took 24.8 s and reported `ok=109 changed=0 failed=0`;
  hashes of the six policy/status artifacts checked before and after were identical.
- `probe.sh` views the artifacts under composition, runs `udevadm verify`
  (syntax only), `apply.sh --dry-run` and `status-io-scheduler.sh`. The sysfs
  mount was RO. Scheduler attributes for the seven eligible host NVMe/sd disks
  read identically before and after; new loop devices in the host-wide listing
  were outside the play's selectors. The RO baseline did not acquire the
  artifacts and was rejected as an `--os` input; `--exec -- /bin/sh -c 'exit 17'`
  propagated 17. No live activation is claimed. This was not guest boot,
  networked APT, a desktop build or a test on physical media. Named sibling
  mounts, capture, spawn, RC and toolkit/dispatcher integration were out of scope.
- Also passed `node --check`, strict `tsgo` on the runner, `bash -n` on the
  scratch probe, `rkt check --okf` on this report, and guest-local
  `ansible-playbook -i 'localhost,' -c local --syntax-check kernel-io-scheduler.etc.pb`
  (`logs/syntax-check.log`).

All paths below are relative to `S` as defined above. Sizes are apparent bytes
(`du -sb` for trees). `btrfs filesystem du -s --raw "$S/os" "$S/machine"` reported
0 B and 28,672 B of exclusive file extents, respectively, not counting metadata.

| Artifact | Exact path(s) | Size / purpose |
|---|---|---|
| Writable OS snapshot | `os` | 2,131,262,958 B; Btrfs UUID `0625e2df-f47c-b74b-8587-16c91cb6fef1`, parent is G's RO snapshot |
| Parked baseline payload | `os/usr/local.baseline` | 202,826,778 B, reflinked into `machine/usr/local` |
| Writable machine store | `machine` | 204,104,091 B including copied mise; Btrfs UUID `76948453-8fcf-544a-a05b-05b80760a8b7` |
| Live checkout | `checkout` | 106,934,621 B including `.git` |
| OS publication | `os/etc/udev/rules.d/90-compfuzor-io-scheduler.rules` | 65 B absolute symlink to `/etc/opt/kernel-io-scheduler-main/90-compfuzor-io-scheduler.rules`; `readlink` on host, follow only in the composed view |
| Machine role output | `machine/etc/opt/kernel-io-scheduler-main/` | 1,277,232 B total: `scheduler.conf` (12 B), `90-compfuzor-io-scheduler.rules` (227 B), `apply.sh` (3,058 B), `env` (464 B), `env.export` (555 B), `bin/install-udev.sh` (4,257 B), `bin/apply-udev.sh` (3,963 B), `bin/status-io-scheduler.sh` (1,025 B), and generated support files |
| Evidence | `probe.sh`, `logs/{plan.json,plan.stderr,shadow-refusal.log,reload-failure.log,bad-live-edit.log,retry.log,repeat.log,negative-probes.log,probe.log,artifacts-before-repeat.sha256,artifacts-after-repeat.sha256,host-schedulers-candidates-before.txt,host-schedulers-after.txt}` | Exact argv, mounts, attempts and backing-tree checks |

The status bin is **not** linked into `/usr/local/bin`: that BINS entry does not
request global publication. Call `/etc/opt/kernel-io-scheduler-main/bin/status-io-scheduler.sh`
in the composed namespace. The rule and both probes use materialized machine
copies, not symlinks to source files in the checkout.

## Finer boundaries I would keep or change

1. **Physical stores, mount projection, authored roles.** Separate RO-parent
   branching from the configure/edit loop. A small shared table should describe
   the five paths for both nspawn and boot policy; filesystem checks and mount
   execution belong to different consumers. Today the experiment imports
   `machineTrees` from the much larger `seed-profile.ts` and shells to
   `machine-install.ts check-tree` for Debian tripwires. Those are two useful
   narrow seams to extract, not reasons to absorb either whole file.
2. **Split render, publish, activate.** Keep the play responsible for rendering
   and publishing its policy in sequence. Make runtime activation a separate,
   explicit caller decision: the failure had already published a valid rule.
   `IO_SCHEDULER_ACTIVATE` preserves the play's live default; don't encode a list
   of bypass guesses or scrape deployment `install.sh` paths in the runner. A
   single shared offline/live intent could replace per-role flags after it has
   another real consumer. A plan is a mount/argv preview, not Ansible simulation.
3. **Don't solve the shadow conflict by relaxing the check.** A literal
   `/usr/local` machine bind is incompatible with the current console mkosi
   postinst. Put build helpers in a session runtime (or in an unshadowed OS
   path when the OS actually requires them), or have the machine build own them
   explicitly. This experiment's copied mise is not an argument to distribute
   a second mise beside the toolkit. I would pick ownership first and retain
   refusal for populated mount targets.
4. **Treat the OS-side rule link as an explicit dependency.** Having the
   payload and policy in different stores doesn't make them independently
   usable. Keep transfers independent, but verify each composed destination's
   required exposure links and ordering; don't assume matching versions or
   bake machine content into the OS just to make that link resolve offline.
   In particular, this run does not prove udev will see the machine rule on early
   boot. For policy required before the machine mounts, prefer a materialized
   OS rule instead of another boot-time dependency.
