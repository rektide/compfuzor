---
type: Log
title: Seedctl validation log
description: Dated record of the seedctl validation effort, one entry per step, newest first; what was tried, what happened, what was learned and what stays open.
resource: /design/seedctl/validation-log.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-25}
sources:
  - resource: 'opencode://ses_de9002d93ffefmdhxT82C27yBj'
    title: The session that took the lane over from the handoff and ran its steps; entries for 2026-11-26 from step 0 onward
  - resource: 'opencode://ses_de726b227ffeVHJnQWXJXAdRH8'
    title: Independent review of the LUN instance commit f20acaee; no blocker, six low-severity items
  - resource: 'opencode://ses_dec2d2142ffeBOruLx3LTVF33X'
    title: Parent session; ground research, operator decisions, and the 2026-11-25 entry
  - resource: /design/seedctl/validation0.glm54.md
    title: The plan this log records
---

# Seedctl validation log

Newest first. One entry per step, naming what was tried, what happened, what was learned and what stays open. The plan is [validation0](/design/seedctl/validation0.glm54.md).

## 2026-11-26 — Step 4, fresh build and VM gate

**Tried.** Build from the refreshed pins, check the built tree's file metadata before anything ships, make the golden image and its two read-only parents, record the evidence, boot a copy under OVMF, and adopt the results into `var/replication/`.

**Happened.**

- The first complete build was run `kGy7hk`. Its tree passed the check that matters and failed another: across 170,632 files from 2,119 packages no setuid or setgid bit was lost and every group that maintainer scripts set was present, but thirteen files generated during the build were readable by root alone: `/usr/lib/os-release`, which `/etc/os-release` points at, and twelve kernel module metadata files. The tree of 2026-11-22 has the same `/usr/lib/os-release`. The recipe's `umask 077` is inherited by root's mkosi; files unpacked from packages keep their modes and generated ones take the mask.
- The build now runs with `umask 022`, and the evidence step compares every regular file that an installed package's archive ships with the tree. It refuses to write `handoff.json` when a file the archive ships readable has become readable by its owner alone, or has lost a setuid or setgid bit. Tried first on `run.kGy7hk`: it refused, naming `usr/lib/os-release` (`8e22631d`). A change to the second kernel's chroot install was reverted after the same gate showed that kernel's indexes readable (`257284ab`).
- Run `/usr/local/src/mkosi-git/var/builds/run.McTV6g` then built in 7 minutes 24 seconds. `os-release` and the module indexes are `0644`; the one root-only regular file left under `/usr` is the hashed root password. The install took 9 minutes 33 seconds and the evidence step passed: `fileMetadata` records 170,634 files compared for G1 and 4,254 for G2, none owner-only and none with a lost privilege bit. The full receive is a 7,172,950,374-byte stream and the incremental G2 receive 120,208,346 bytes against it.
- `handoff.json` names source commit `afc78053`, kernels `7.3.5+deb14-amd64` and `6.12.117+deb13-amd64`, and a 32 GiB golden image whose slot is `root/desktop/amd64/20261126-clean` with Btrfs id 257.
- VM gate: a reflinked cold copy of each image was booted under OVMF with `seedctl-guest-proof.py probe` and compared with the pair recorded at install. Both passed in under six minutes, with the guest's own `status --live` equal on all seven fields and a clean guest power-off: the defective image as `a-before-umask-fix` and the fixed image as `a-g1`.
- The golden image's GPT disk id and partition ids are the same as the 2026-11-22 image's: `systemd-repart --offline=yes` uses a fixed seed, so every clean-built image shares them.
- Adoption into `var/replication/` did not happen. A read-only Btrfs subvolume cannot be renamed: `mv` returned `Read-only file system` for both parents, while the image and the boot bundles moved. Everything was put back and the run directory is whole. I did not make the parents writable to force the move.
- The harness needs `losetup` on `PATH`; this shell had no `sbin` directory on it.

**Learned.** The metadata check the plan asked for did not exist in the recipe, and the defect it exists for had been in every clean build. The VM harness works from a cold copy with a hand-built expectation. The golden images are not distinguishable by disk id.

**Open.** Where the retained parents should be created so that no move is needed. Whether two golden images will ever be attached at once.

## 2026-11-28 — The shape implemented, and the session offboarded

**Happened.** The implementation phase landed fifteen commits through `4fc15f52`: the uniform `<type>/<flavor>/<arch>/<YYYYMMDD-HHMM>` naming for image slots and their `-ro` generations, `machine` shaped the same way and seeded by install — each package rendered into its own sub-volume from a compfuzor archive, `/usr/local` the fifth mount, the image baking nothing under a machine-mounted path — explicit boot-gated `retire` at depth three with four mid-update, the boot bundle cut in favour of deriving the ESP payload from the generation with version-named entries, `clean` and `from-previous` build modes, and the builder publishing only a versioned `-ro` link and the handoff, with no lineage state file. Compatibility-only counters went to their floor: install `policyRevision` back to 1, receipt formats back to 1, one decoder each; what is genuinely 2 — switched pair journals against the initial-pair shape, and the Btrfs send protocol — stays 2 and the reasons are recorded. A scratch run booted the typed names on a real guest with all ten mount units active and the machine binds from the dated store, then was removed clean. The stale hand-made floating links under `var/builds/desktop/` were removed at offboarding; the publication scheme is per-run now.

**Learned.** The floating-newest question settled mechanically as relative links, not renames — a read-only generation cannot be renamed, and a competing publication for the same minute is refused. No pre-mount compfuzor wrapper was needed: the initrd, remount, mount and udev paths all run distribution tools.

**Open.** Unverified, in priority order: a boot of the final pinned revision with the version-named ESP entry and a complete second kernel; `retire` exercised after a fourth-generation boot, with its journal steps interrupted; two real builds to measure the `from-previous` delta; homed account activation, and the `systemd-homed` package installed so the storage default means anything. The session is offboarded with [recap0.glm54.md](/design/seedctl/recap0.glm54.md), the operator's requested recap and coverage: every thread's disposition, the counters, the unverified list, the open decisions, the fstab-options reminder and its reconciliation suggestion, and where every artifact lives.

## 2026-11-28 — The persistent stores became mount units

**Happened.** A delegate moved the persistent stores off fstab and onto systemd units, grounded in this host's man pages, two loop-image probes and a green boot (`eb29aad5`, `d50054ed`, `fb69cae`, `a636c74`, `e6d9973`, `e936ccc`). `systemd.mount(5)` itself says tooling should prefer units, and `/etc/` units outrank the generator's `/run/` output, so the translation layer is gone, not the mechanism. The `machine` sub-volume is staged once at `/run/machine` and bind-mounted at `/opt`, `/srv`, `/var/local` and `/etc/opt` — btrfs has no `subdir=`, the probe confirmed — with compression riding the binds; `/home` and `/var/lib/systemd/home` are hard mounts (PAM and homed want them present, and a failed mount must block login rather than look like missing homes); `/efi` alone is lazy, an automount preserving the old semantics. Everything is `RequiredBy=local-fs.target`, so a missing store fails the boot loudly instead of presenting an empty directory. What stays in fstab is documented with its reason: the root line, which the initrd mounts before the manager runs and `systemd-remount-fs` then re-reads, and swap, where the generator's mapping is already exact. The plan schema moved to `policyRevision: 2`; provision and `slot configure` lay out and seed the stores; the fstab tools learned the new scope; the guest-proof harness reads the units out of a booted guest. The boot verification passed: nine units loaded, active and mounted in the guest, with `findmnt` showing every store on its sub-volume and compression inherited.

`homed.conf` ships `DefaultStorage=subvolume` through the image seam (`a636c74`) — and the honest gap: **the `systemd-homed` package is not installed in this image**, so the setting is inert until it is; Debian's preset enables the service on installation. The var-in-place selector exists and always did: `VAR: "{{DIR}}/var"` skips the `/var/lib/<NAME>` link; the README now recommends it for `/opt` subsystems with the reason that matters — `/opt` is the persistent machine store while the slot's `/var/lib` is replaced by every slot change (`fb69cae`).

**Learned.** A policy-version break comes with the units: disks configured by the old fstab policy — the parked 64G stick, the retained images — are refused by the new `verifyConfig`, and the legacy `target-sync` carries the fstab forward but not the units, which is now part of its retirement question. The machine seeding that landed is a first cut — copying the slot's shadowed trees — and the lineage lane replaces it with the installed seed.

**Open.** The pins' `render_commit` predates these commits; the next run must move it. The homed package must join the image for the storage default to mean anything. The naming lane reconciles the seeding.

## 2026-11-28 — The lineage redesigned to the operator's corrections

**Happened.** The operator answered the open questions and rejected the cruft, and the design was revised in place (`65faca44`, first version `4e174086` in history). Decisions: typed **directories** — `image/<flavor>/<arch>/<version>`, `machine/`, `home/`, `homed/` — not colon-typed flat names; **no ordinals** — generations are named by version, the build date by default, and listing the directory shows the sequence, so no `lineage.json`, no `tip`, no renamed bundles; **no legacy name support anywhere** — a clean break, the stick gets re-laid; **depth 3 at rest, 4 mid-update**; retirement stays explicit; and the **toolkit lives in `machine/opt`**, installed at seed time and regenerable from a compfuzor render — seeding is an install into fresh sub-volumes per package, not a reflink copy, and "fall behind, bring forward" is running that install again from a newer checkout.

The **bundle is cut**: the boot payload is derived from the generation at provision time — the kernel and loader already come from it, the entry is a few lines seedctl writes, and the initrds are the only bundle-only files, with the condition that a generation is complete before it is read-only, which mkosi's builds satisfy and the second-kernel step does not. Boot entries must be named by version rather than kernel. A correction to my own account: the two snapshots of one build are **siblings, both snapshots of the same tree** — the delta is small because they share files, not because one descends from the other — and the smallness of a cross-build delta is inference, unmeasured.

**Learned.** Moving the toolkit into `machine` changes a rule nobody had noticed: the machine's toolkit runs in every slot, so the update lane's "the candidate's own toolkit runs the probe" no longer holds, and there is no version to check the machine's toolkit against yet — the image would keep only thin `/usr/local/bin` wrappers.

**Open.** The operator's questions on the revision: the build date as version; whether rollback moves one step or two with three kept; whether the other in-machine additions under `/opt` move to the seed install rather than hiding under the mount; whether thin wrappers in the image are acceptable; how new the machine's toolkit must be before an update is prepared; whether each day's tree keeps being built from nothing — a full receive every day — or starts from the day before's generation so updates become deltas; and whether `files/compress` becomes `files/fstab-options`.

## 2026-11-28 — The lineage designed

**Happened.** The commissioned wave wrote [lineage0.glm54.md](/design/seedctl/lineage0.glm54.md) (`4e174086`): `replication/` is absorbed into a rotating sequence of read-only generations, `image:<flavor>:<arch>:g<N>-ro`, beside the writable slot `image:<flavor>:<arch>:<date>`. One type in two states — `parent:` was rejected for naming a relation, and bare `g<N>-ro` for being the one untyped object in a typed top level. A target keeps two generations at rest and three while an update is in flight; deletion is an explicit, journaled `retire` that removes slot, generation and ESP entry together, run once the new generation has booted — `receive` and `select` never delete. The builder's `var/builds/<flavor>/` holds only names: `lineage.json`, `tip`, one `g<K>-ro` and `bundle-g<K>` per generation, with ordinals unique across runs. A lineage is made of segments: siblings inside a run delta in 120 MB, and crossing between runs starts a chain needing a full receive. `machine` is seeded at install from the installed generation's own four trees by reflink, then drifts; add-only bring-forward without touching the slot is real, a machine delta like an image delta is aspiration — `btrfs receive` cannot apply onto a diverged sub-volume. The map for a single-user machine and the seven-step migration are in the document, ordered to start after the mount-unit work lands.

**Learned.** An incremental parent is identified by received UUID and send transaction — pruning strands any downstream still at the pruned generation, and a relayed downstream can only be served by its relay, so the rule is to update the downstream before the relay rotates. And a consequence nobody had named: mounting `/opt` from `machine` shadows the slot's own toolkit payload, so no image update would ever refresh it — the design recommends moving the toolkit under `/usr`.

**Open.** The operator's seven questions: explicit `retire` or automatic rotation in `select`; whether depth two is right and what happens to a generation rolled back from; colon-typed flat names or typed directories; where the toolkit lives once `/opt` is `machine`'s; whether `/opt` is the machine's territory or the image's; what a builder or relay owes a downstream; and whether existing disks keeping legacy names until they rotate is acceptable.

## 2026-11-27 — The recipe restructured: unpinned, on the rolling mirror, golden image optional

**Happened.**

- A delegate landed the operator's direction in seven commits. The build fetches from the rolling Debian mirror — `http://deb.debian.org` through a proxy, `https` without — and the snapshot pin is commented out but still works if set (`10029505`). Pinning became a capability: `seed-clean-resolve.py` derives each absent pin at `prepare` and records every value, origin and digest in `inputs/resolved.json`; only `render_commit` stays pinned, and the guide says why (`4828836d`). The golden image and its boot gate became optional, isolated steps — `senders`, `image`, `verify`, with evidence after whichever ran and `handoff.json` honest either way (`83daeadb`). The image carries Debian's own apt sources plus a switched-off cacher file at `/etc/apt/apt.conf.d/20apt-cacher-rs`, and the evidence step refuses any other `/etc/apt` (`0f9cb869`). Two bugs in the delegate's own commits were caught by the scratch run and fixed (`9e1b4506`, `4b07922f`); the guide records the run (`01ffc1c4`).
- The end-to-end scratch run, 20:18–20:55Z with the cacher: `prepare` 2 min 30 s and again 2 min 12 s with nothing fetched; `build` 9 min 08 s; `senders` 2 min 41 s; a throwaway boot PASS in 6 min 00 s without an image; evidence 54 s with `A` null; `image` 1 min 25 s, and 4 min 40 s again after its receipt was removed, with the same seed and disk id; a golden boot PASS in 4 min 23 s; evidence 2 min 03 s with `A` present. Complete steps return at once; interrupted ones remove their own partial products and remake them. The metadata gate compared 170,614 files for G1 and 4,254 for G2, none owner-only and none with a lost privilege bit. Teardown: nothing mounted, no loop device, no QEMU or mkosi process, and the two retained runs kept their timestamps.
- The cacher served the whole build from the rolling mirror: 2,138 downloads, 1,707 MB in 2 min 20 s, and a later `prepare`'s four Debian files all came from cache — the cross-build payoff the snapshot archive could never give, since every snapshot timestamp was a fresh set of URLs.
- Unpinned, the run resolved: no snapshot (rolling mirror), `http://deb.debian.org`, date `20261127`, render commit `afc78053` (the one pin), Node `26.13.1` with its digest from the signed checksum list, mise `2026.11.14` with GitHub's asset digest, and the second kernel `linux-image-6.12.117+deb13-amd64` `6.12.117-1` from the signed Trixie index.

**Learned.** The iterate level is real: `prepare`, `build`, `senders` and light evidence take about fifteen minutes, nine of them the build, with the image and the boot only when wanted. mkosi takes `-debug` and `-security` over plain http from `deb.debian.org` whatever the recipe does.

**Open.** A second build's cache hit rate, unmeasured. `seed-clean-prefetch.py` was adapted to the mirror but not exercised. The resolver's tests are a plain script — ten checks, all passing — not pytest-shaped.

## 2026-11-27 — The cacher build, verified

**Happened.** A verification run through this host's apt-cacher-rs: the profile set `APT_PROXY: 'http://127.0.0.1:3142/'`, the build's mirror followed the proxy to plain http, and mkosi accepted the `SandboxTrees` entry carrying `Acquire::Retries "10"`. The build is green. The cacher's journal shows 12,867 lines for the build window, "Encountered new mirror: snapshot.debian.org" — this was its first pass at that snapshot, so the 1,651 MB took 10 minutes 27 seconds instead of the direct seven — and every archive "Served downloading … from mirror snapshot.debian.org". The built tree carries no proxy anywhere in `/etc/apt`, and the retries file did not reach the image: `SandboxTrees` is a sandbox setting. `os-release` is `0644`, so the umask fix held. The scratch run was removed afterwards; nothing was mounted, no loop device, no worktree.

**Learned.** The first pass through the cacher is slower than a direct fetch, because the cacher fetches upstream itself; a warm cache is the payoff. The retries setting's effect is not observable without a failure, only its placement.

## 2026-11-27 — The user-land design wave

**Happened.** The commissioned wave wrote [skel0.gpt62ast.md](/design/seedctl/skel0.gpt62ast.md) (`5878c8b3`): the two designs the operator asked for — installing a relocatable `/etc/skel`, and a first-login script that runs ordered installers as the authenticated user — plus a third it prefers, preparing the real user's home after the installer commissions the account and before the greeter opens, so the first desktop session does not race its own setup. The document carries an installation inventory of what an account should receive, an input-lock and offline rule for the chain, a comparison with three further alternatives, and a readiness checklist. Prerequisites for every design: an enrolled account on the destination with a stated rollback policy for identity and credentials, and the build lane turned into an installation contract.

**Learned.** Design A's hard part is proving that Zim loaders, mise shims, Umbriel registrations and symlinks survive a different home path, and a skeleton update does nothing for existing users. Design B needs the desktop to wait for the installers and a plain repair shell if they fail. Design C needs the installer to commission the account first.

**Open.** The operator's decisions: persistence — a home outside the replaceable slot and a policy that preserves account identity, credentials and revocations across rollback; how enrollment is authorized; which users receive the desktop; which services and personal defaults activate; and the size and redistribution budget for offline toolchains and models. No regeneration until then.

## 2026-11-27 — The recipe's second pass, and two corrections

**Happened.**

- A delegate landed four fixes, each its own commit. The render tree is now a `git archive` extraction of the render commit, checked for the playbook's presence and refused if it is a checkout, so no git worktree is registered any more and the two git checks are gone (`0512d9aa`). `prepare` can run again in one run directory, with `mkdir -p`, a guard so the environment block is appended once, and a repart copy that no longer nests (`46c10cd5`). Each run's golden image is partitioned with a seed drawn from the kernel, kept in `inputs/repart-seed` and recorded in `handoff.json` as `A.repartSeed` beside the disk id read back from the image (`f819f42b`). `discover` reports a disk's table id as `ptuuid`, with a new test (`943dd1b7`).
- The proofs are in `.test-agent/seedctl-validation/g2/`. The archive of `afc78053` has exactly the 2,860 blobs of the commit. Two `prepare` runs in a scratch directory both exit 0 with one appended block, and the old script was shown failing at `mkdir`. Two repart dry runs with different seeds propose different partition ids and the same seed twice is byte-identical; the disk id is the HMAC of `"disk-uuid"` under the seed, shown with real tables written into blank files. `discover`'s JSON has `ptuuid` and no `gpt` on all six whole disks of this host.
- Two earlier statements of mine were wrong, and this entry corrects them. The shared disk id of the two images was not a fixed seed: `systemd-repart --offline=yes` with no seed takes the build host's machine ID as its seed, and both images of 2026-11-26 were built on this host. And apt did retry: the failed transaction shows three `Ign:` retries before the `Err:` on `kitty` — apt's default of three, spent inside seven seconds.
- The delegate's apt answer: mkosi's sandbox reads only the `apt.conf` mkosi writes plus an empty `apt.conf.d`, and the recipe-controlled seam is `SandboxTrees=` in the main `mkosi.conf`. Retries can be raised there; the build step can be retried on the fetch-failure signature; and a persistent package cache would save the 3 minutes 39 seconds of downloads but is not safe as it stands — apt accepts a cached archive after a name-and-size check only, verified by changing four bytes and watching the next run keep them, so verification would move to the evidence step, after maintainer scripts have run as root. A shared read-only store reflinked into each run and digest-checked before the build, or the host cacher over plain HTTP with the snapshot mirror, would keep each run's own verified archives.

**Learned.** The old clean-tree check could never have passed twice in one worktree: the render writes 59 untracked bytecode caches into it. With a persistent cache, the evidence step would be the only place a cached archive's bytes are checked.

**Open.** The apt decision, `compfuzor-mkosi-seedctl-apt-retry`. Five stale worktree registrations remain for deliberate removal. `inputs/source-commits` is declared by the recipe now, not observed; keeping the archive tar would let `git get-tar-commit-id` restore the observation. A second `prepare` re-downloads about 210 MB of inputs.

## 2026-11-27 — The in-machine provisioning chain, researched

**Happened.** A delegate researched the additions the operator named — umbriel, greeter, zim, mise, and the rest — from the playbooks, the rendered trees of 2026-11-11 and 2026-11-26, `~/src` and the scratch records, and wrote a section into the README that `mkosi.src.pb` embeds (`b245d9ba`). The finding that changes the picture: none of those playbooks runs at first boot or at build time. They run through `machine-install-provision` in `files/mkosi/machine-install.ts`, an operator-run lane on the builder that executes each playbook inside the built tree with systemd-nspawn and then each deployment's `bin/install.sh`. The clean recipe never calls it; the old sticks had these things because their trees went through that lane. The clean seed is not bare — the pkgsets give it Plasma, Sway and Weston with sddm — but `/opt` holds only the toolkit, and `/etc/opt` and `/usr/local/src` are empty. The lane's own gaps are recorded: no compfuzor-authored units land, user wiring goes to `/root`, inputs are loosely pinned, and it bakes root's `authorized_keys` where the clean recipe locks root.

**Open.** Where the chain belongs, which account is the desktop user, and whether noctalia joins the list. Wiring it is `compfuzor-mkosi-seedctl-provision-chain`.

## 2026-11-27 — The operator's review, and the shape under var/builds

**Happened.**

- The operator reviewed the lane. Decisions and directions: all images live under `var/builds`; a floating `-ro` name moves forward for the snapshots; golden images need distinct ids; `prepare` must be safe to run again; the git worktree has to go; the in-machine provisioning additions (umbriel, greeter, zim, mise and more) are a large missing piece and the playbook's README must discuss them; the `discover` table id should be fixed; and apt's retry behaviour needs an answer.
- The shape under `var/builds`: each run stays immutable, and `var/builds/desktop/` holds six floating names — `g1-ro`, `g2-ro`, `golden.raw`, `bundle-g1`, `bundle-g2`, `handoff.json` — as relative symlinks to `run.McTV6g`. Repointing a name moves the lineage without moving any subvolume, which no move of the read-only parents could do.
- `sourceSnapshot` now resolves a floating name to the subvolume it names and records the resolved path. A plan pins that subvolume's identity and apply re-checks it, so a name that moved between review and application is caught rather than silently followed. Verified by hand: `btrfs subvolume show` and `sourceSnapshot` through the link return the same subvolume, and the golden image, bundles and handoff read through the links. A root-only test covers it.
- Two delegates were dispatched at the operator's request. One researches the in-machine provisioning additions and writes them into the README that `mkosi.src.pb` embeds. The other replaces the git worktree with a `git archive` extraction, makes `prepare` safe to run twice, seeds distinct ids into the golden image, renames `discover`'s table id, and researches apt's retry behaviour.
- Answers for the operator, recorded in the findings: a retained parent is the read-only subvolume an install receives and keeps — the base the next update's delta is computed against, which is why it is never deleted while the chain lives. seedctl's identity work clears machine identity (machine-id, host keys, first boot), not partition ids. The clean line uses a fresh run-local package cache and no apt proxy, so each run re-downloads its archives; a retry within a run is what the cache makes cheap.

**Learned.** A read-only subvolume cannot be renamed, but its parent directory and anything pointing at it can move freely. The pinned identity is what makes a floating name safe.

**Open.** The delegates' results. Wiring the floating names into the recipe is `compfuzor-mkosi-seedctl-adopt-parents`. The names are proposed, not yet confirmed.

## 2026-11-26 — Step 5, provisioning: from the fresh build to the stick

**Tried.** With the gate green on run `McTV6g`, provision the blank layout on the stick from the host through the explicit mounted lane, stop by stop, verify it read-only, and tear down.

**Happened.**

- The managed lane, `inspect --from live`, needs a booted seed, and this host is a builder, not a seed. From the host the only route is the explicit mounted lane: the caller mounts the stick's empty root and ESP, `plan --save`, then `provision --plan`.
- A saved mounted plan takes five handles, not three: `--disk`, `--top`, `--esp`, `--source` and `--boot`, the current paths of the recorded source and bundle. The command's help text does not say so; the guide's example does. A first attempt refused with `missing --source` and wrote nothing.
- Plan `install-v1-e8e90bc7c10a0217227f55831a68880475943e78c4685df3b2bfb65c9d6c8f0a` records the data LUN with instance `0:0:0` and GPT `965a256b-4d62-4bb4-8207-279369901f26`, the source `g1-ro` with stream identity `0c9330aa-6c05-fe4a-abb3-b271f2859b2c`, the retained parent `replication/g1-ro`, the slot `root/desktop/amd64/20261126`, kernel `7.3.5+deb14-amd64` with three initrds, and what it does not verify: that the source initrd is generic and matches the kernel, that the receive fits, firmware, Secure Boot and actual boot.
- `received`: 7,172,950,374 bytes in 1 minute 43 seconds, the byte count the golden image's receive recorded and the same stream identity; the parent is read-only as subvolume 256. `ready`: 11 seconds, the slot as subvolume 257, neither selector changed. `selected`: 5 seconds.
- After: the Btrfs default is ID 257 and `loader.conf` pins `debian-7.3.5+deb14-amd64.conf`. The ESP holds systemd-boot, a fallback binary, the kernel and three initrds at the sizes the plan recorded. `status` with both views reports the pair matching, no notes, and that the boot was not rehearsed.
- The property the 2026-11-18 stick lost is intact on the physical stick. 170,632 files were compared with their package archives: none absent, no setuid or setgid bit lost, `os-release` and the module indexes `0644`, and `sudo`, `passwd`, `su`, `pkexec` and `fusermount3` are `4755 root:root`.
- Teardown audit: both mounts released, nothing of the stick mounted, no loop device, no virtual machine left. The stick's root is at Btrfs generation 30 with `log_root 0`. The companion was not touched.

**Learned.** On real hardware the receive runs at about 70 MB per second. The host can provision a physical disk with seedctl from the checkout, with no host render and no installed `bin/seedctl`.

**Open.** The boot test, `status --live`, an update and rollback cycle, `recover` after an interrupted write, and a replug all need the operator at a machine. `/` has 197 GB free: two runs with their images, trees and package caches are retained.

## 2026-11-26 — Step 5, layout: over the old seed, then from a blank disk

**Tried.** With the operator's go for the step, and at their suggestion to clean up the existing partitions first: preview the layout over the old seed, apply it, wipe every signature, then plan and apply again on a blank disk.

**Happened.**

- The first `layout plan` refused at once with `invalid /proc/self/mountinfo record`, before anything was read from the stick. Every lane that scans peers reads each other mount namespace, and one on this host, the sandbox of Steam's web helper, shows an empty table to readers outside it. The scan now enters such a namespace with `nsenter` and reads it with this host's own `cat`, opened before entering and executed by descriptor, so nothing from the sandbox runs. As root the hidden namespace read as 320 mounts, none naming the stick, and the full scan ends idle in 92 ms (`74169bbc`). A namespace that still cannot be read stays a refusal that names the process.
- Over the old seed, a preview and a saved plan proposed four fresh partitions. `layout apply` erased the old layout in three seconds and left a new GPT disk id, an empty ESP, swap and an empty Btrfs root of exactly the old root's size. The tool erases an existing layout by itself, so a cleanup first is not a prerequisite.
- After that apply, udev moved the shared `ata-S-Talent…` alias from the companion to the data disk. It had named the companion since 2026-11-18. The alias names either LUN and must never be used to select one; the [toolkit guide](/doc/mkosi/toolkit.md) and the by-id test now say so (`204e1ff3`).
- The cleanup: `wipefs --all --backup` on the four partitions and then on the disk erased the btrfs, swap and vfat signatures, both GPTs and the protective MBR. `lsblk` shows the disk alone, `wipefs --no-act` prints nothing and `blkid -p` exits 2. The eight signature backups were written under `/root`, not in the shell's directory; they are now in `.test-agent/seedctl-validation/step5/wipefs-backup/`.
- On the blank disk a saved plan and `layout apply` took two seconds and produced exactly the four partition ids the plan proposed. The stick holds an empty seed layout: GPT disk id `965a256b-4d62-4bb4-8207-279369901f26`, root filesystem `d4b5b61c-08f4-4471-8444-7917b991fb76`, ESP `47C7-4EDA`, Btrfs generation 9 with `log_root 0`.
- The companion was not touched. Nothing is mounted and no loop device is attached. Attempt and completion records are under `/var/lib/seedctl/layouts/`, the plans under `/var/lib/seedctl/plans/`.

**Learned.** Both layout paths work on real hardware, and each plan recorded `instance: 0:0:0`. Two host conditions had to be met before the lane would run: a namespace the tool can inspect, and a by-id link that means one LUN.

**Open.** Provisioning is recorded in the entry above. The boot test, an update and rollback cycle, and a replug remain.

## 2026-11-26 — Step 3 again: fewer pins, Node 26

**Tried.** The operator asked for fewer pins and chose Node 26. Reduce the pins to one file, take the second kernel's version and digest from the signed index, read G1's kernel from the built tree, and build again.

**Happened.**

- `files/mkosi/seed-clean.pins` holds every pin: the snapshot, the build date, the render commit, Node and mise with their digests, and the second kernel's package name. The build, install, evidence and prefetch tools read it, and file names and URLs are derived. The unused `baseline` pin is gone and `seed-clean-evidence.py` takes the run directory only.
- The toolkit's Node default moves to 26 in the playbook (`afc78053`). The render is at that commit, so the pins file is committed after it (`f499f8c9`).
- The private profile carries no version any more. `prepare` passes the Node pin and the locked root password to the render and checks that both arrived.
- Node `26.13.1` (LTS Lithium, 2026-11-10): its checksum list is signed by the same Node release key, the tarball matches, and seedctl's unit tests pass under it unchanged.
- The build that had been started with Node 24 was stopped by an interrupt at package 1577 and its run removed. No loop device or mount was left behind.
- Run `/usr/local/src/mkosi-git/var/builds/run.kGy7hk`: `prepare` exits 0, with `inputs/g2.txt` read from the signed Trixie index. The first build fetched 1634 MB and failed on one archive, `kitty`, with a connection reset from the snapshot server; apt abandons the whole transaction. The second attempt reused the 2129 cached archives and completed in 5 minutes 13 seconds: a 7.0 GB desktop tree whose boot entry is `debian-7.3.5+deb14-amd64.conf`, whose toolkit holds Node 26.13.1 and the step 1 matcher.

**Learned.** One reset among two thousand archives costs the whole transaction; nothing asks apt to retry, and the run's package cache is what makes a second attempt cheap. The Node version in a hand-written profile was a fifth copy of a pin that no script could see.

**Open.** Whether the recipe should ask apt to retry.

## 2026-11-26 — Step 3, refresh pins

**Tried.** Resolve a new Debian snapshot and new kernel, mise and Node pins from their publishers, each digest-checked; render at the revision under test; run `prepare` in the canonical location.

**Happened.**

- Snapshot is `20261126T000000Z` (Forky index dated 2026-11-25 20:21 UTC, Trixie 2026-11-21; both `InRelease` files verify with `gpgv`). Forky's `linux-image-amd64` now resolves to `7.3.5+deb14-amd64` (`7.3.5-1`); `7.3.4` is no longer in the index. Trixie's newest signed kernel is `6.12.117+deb13-amd64` (`6.12.117-1`); `6.12.107` is still indexed.
- The G2 digest `ca712d36790184f6ac125ce2b20ea4e2202ae6bb7817b7de268f1f0115ccda73` is equal in the signed Trixie index and in the downloaded file. The package depends only on `kmod` and `initramfs-tools`.
- mise moves to `2026.11.14` (published 2026-11-24). Its digest `42a3ff51c24b4315d679a07bbc598e299dda12fea0dfc0d6f90a543495834831` is the one GitHub records for the release asset, and the download matches.
- Node does not move. `24.22.3` is still the newest release of the 24 line; Node 26.13.1 is the current LTS line and was not taken, because changing lines is a separate decision. The checksum list is signed by Node release key `5BE8A3F6C8A5C01D106C0AD820B1A390B168D356`, fetched by fingerprint from keys.openpgp.org, and the tarball matches the existing pin.
- The render is at `7a7c0de4b5d5b34d1ac003b9d6c5abb2698ebbbc`, the step 2 commit, so the guest toolkit carries the step 1 disk matcher. The build date is `20261126`.
- A pin is copied by hand into four scripts: the kernel name, version and digest into `seed-clean-build.sh`, `seed-clean-install.sh` and `seed-clean-evidence.py`; the snapshot into those and `seed-clean-prefetch.py`; the build date into `MKOSI_DATE` and `--generation`. The pin table is in [the clean-build guide](/doc/mkosi/seedctl-clean-build.md).
- The first `prepare` failed in input verification. The second-kernel check built a regular expression from the package filename without escaping it, so the `+` in `+deb13` was a quantifier and no valid pin could match. It now compares the whole line; by hand the pinned and the older kernel pass, a wrong digest and an absent kernel fail.
- `prepare` cannot be run twice in one run directory, because it creates its directories without `-p`. The half-prepared run was removed and `/usr/local/src/mkosi-git/var/builds/run.AfhIYa` made instead. `prepare` exits 0 there: indexes verified, the private render reports 108 ok and 0 failed, `var/builds` exists in the private copy, `Release=forky`, and the toolkit environment carries the mise and Node digests.

**Learned.** The committed recipe's index check had never matched a valid pin; it was last edited at the end of the 2026-11-22 run. Each clean run registers a git worktree, and two from the 2026-11-22 run (`run.NJWsWp/tree` and `run.NJWsWp/source`) are still registered.

**Open.** The Node line and where pins belong were both answered the same day, in the entry above. The built tree does carry the step 1 matcher.

## 2026-11-26 — Step 2, build home

**Tried.** Give clean builds a blessed scratch root, widen the clean recipe's run-directory guard, and propose names for the ad-hoc state directories without moving anything.

**Happened.**

- `mkosi.src.pb` now declares `DIRS: [var/builds]`, and its README names `var/builds/` as the scratch root for clean builds. A render into a scratch copy created it as `rektide:rektide` mode `0770`, for the rendering user.
- `seed-clean-build.sh` and `seed-clean-install.sh` accept a run directory only when it sits directly under an `mkosi-git/var/builds/` directory; the old `.test-agent/seed-clean-build/run.*` shape is refused. The handoff named one guard; there were two.
- `/usr/local/src/mkosi-git/var/builds` was created by hand with the owner and mode the render produces, because the host playbook was not re-rendered. The two are indistinguishable.
- [The clean-build guide](/doc/mkosi/seedctl-clean-build.md) names the canonical path, shows the one-time creation on a host whose install predates the change, and holds a table proposing what happens to `scratch-basetrees`, `kernel-sync-trial`, `deploy`, `qemu` and `tmp`. Nothing under `var/` was moved.
- Checked: playbook syntax, `bash -n` on both scripts, each guard both ways, and the scratch render.

**Learned.** Under `var/`, `output`, `cache`, `package-cache` and `tmp` belong to the user (mode `0700`, made by `image.sh`), while `deploy`, `qemu`, `replication` and `kernel-sync-trial` belong to root. `btrfs filesystem du -s` over `var/*` ran for more than two minutes and was abandoned, so the proposal table has no sizes.

**Open.** The operator's confirmation of `var/builds/` as the location and of the proposed names. Until the host playbook is rendered, the host directory is the hand-made one.

## 2026-11-26 — Step 1, multi-LUN identity

**Tried.** Add the LUN instance to the hardware medium as the operator approved, raise the plan schema, test it, and confirm it read-only on the real stick.

**Happened.**

- `disk.ts` reads `HCTL`. A USB disk records `instance` as `channel:target:LUN`; the SCSI host number is dropped because it is new at every attach. A disk on any other transport records `null`.
- A disk still cannot bind while a sibling shares its WWN or its model and serial and, when both carry an instance, the instance. A sibling that reports no instance still blocks, so a plan can never be made for a LUN that cannot be told apart today.
- A saved plan binds only a disk of the same family with an equal instance. The plan schema requires the field, so a plan saved without it is refused at `…target.medium` rather than guessed at. The same document now hashes to a different plan id, and the schema test records both the old and the new.
- Refusals list the by-id links of every disk the tool could not tell apart. `discover --json` reports `instance`.
- Three things differ from the approved starting point, each for durability: the host number is not kept, the instance exists only for USB disks (a SAS or SATA target can change port), and the saved-plan match is strict where the bind-time check is lenient.
- Tests: a new `seedctl-disk.test.ts` covers a unique serial, a shared serial with distinct instances, a shared serial with one instance, a reattach under another host number, two disks with one serial and one instance, WWN disks and a plan saved without an instance. The seedctl unit tests run 59: 55 pass, 4 skipped, none fail. `tsgo` reports nothing for seedctl.
- On the real stick, read-only: `status --disk /dev/disk/by-id/usb-S-Talent_ST3U64SPS_P604230-SA12-120A07E-0:0` is accepted; the companion's link and the shared `ata-` alias bind and are then refused at the DOS table. `discover` shows `0:0:0` and `0:0:1` for the two LUNs. Afterwards nothing is mounted and the superblock still reads generation 78, `log_root 0`.
- Commits: `f20acaee` for code, tests and the [toolkit guide](/doc/mkosi/toolkit.md).

**Learned.** This host has a second two-LUN device, `sdc` and `sdd` (Generic MassStorageClass, 0 bytes, one serial), so the census has two examples. `discover` reports a DOS disk's id under the key `gpt`. The by-id suffix `0:0` is udev's interface and LUN, while the instance is channel, target and LUN: the same numbers on this stick, with a different meaning.

**Reviewed.** An independent review of `f20acaee` (session `ses_de726b227ffeVHJnQWXJXAdRH8`) read the matcher, every caller that re-resolves a disk, and this host's sysfs and udev data. It found no path that can select the companion or a second attached disk, and six low-severity items. Each is answered by its own commit:

- Every plan saved before the field existed is now refused, for every disk and not only USB, because the plan id hashes the whole content. The toolkit guide says so, and names the medium as the place the refusal is reported (`8cbf9e45`).
- The instance comes straight from sysfs, but the serial and model do not: before udev settles, lsblk falls back to sysfs and this bridge shows no serial, so a disk seen too early is refused as weak. Both refusal messages now say that udev may still be settling. This was inferred from source and host facts, not observed (`118ab976`).
- The strict rule that selects a plan's disk and the lenient rule that refuses a twin were tested only apart. A plan whose sibling LUN reports no instance yields exactly one candidate and is refused by the second rule alone; a test now asserts both halves (`82867f3d`).
- The by-id listing was tested only with the stick attached. It now takes its directory as a parameter and is tested against a temporary one (`118ab976`, `82867f3d`).
- The schema test title claimed agreement with a recorded digest for ids that the code under test produces. It says "pinned" now.
- `discover` without `--json` shows the LUN instance and names the table type before its id. The schema refuses a saved medium that claims an instance on a transport other than USB, since it could never bind (`118ab976`).

The review did not run `status` or `discover` end to end, did not exercise a replug, a reboot or a LUN renumbering, did not check the util-linux and udev inside the seed image, did not run the native harnesses, and did not read the `bridge-source.ts` lane.

**Open.** A replug into another port has not been exercised and needs the operator. A device that exposes LUN 0 on two USB interfaces gets one instance for both and stays refused; covering it needs udev's `ID_USB_INSTANCE`. The image's guest toolkit is rendered at `7a7c0de4`, before the review's answers, so it carries the matcher without the message and schema refinements.

## 2026-11-26 — Step 0, rescue

**Tried.** Classify every scratch-only script from the audit, and promote the twenty-line guest-proof extension.

**Happened.** The audit list has 83 entries; a copy is in `.test-agent/seedctl-validation/step0/`. Every one has a verdict, and each verdict the handoff proposed was confirmed against the committed tree.

| Group | Entries | Verdict | Evidence |
| --- | --- | --- | --- |
| `seedctl-guest-proof/cold-v2…/desktop-proof.sh` | 1 | Promoted | The twenty lines were inserted unchanged after line 162 of the committed harness, in `7d914bb3`. `bash -n` and the driver's eight tests pass. The driver reads framed verdicts and needed no change. |
| `seedctl-guest-proof/clean…/{downstream,offline}.sh`, `vendor-proof-v1/run.sh`, `cold-v2…/{offline,qualify-after-rehearsal,refusals}.sh` | 6 | One-off | Orchestration for the 2026-11-22 run family, recorded in [the clean qualification](/tests/integration/seedctl-clean-qualification.gpt62sol.md). |
| `seedctl-io/{mutation-check,schema-corpus,schema-corpus-diff,union-dispatch-check}.ts`, `fixtures-gen.py` | 5 | One-off | Evidence tools for the schema redesign; the outcome is `seedctl-schema.test.ts`. |
| `seedctl-io/mirror/{before,after}/*.ts` | 13 | Superseded | Source snapshots around that redesign; `after/` differs from the committed files by 2 to 22 lines. |
| `seedctl-pair/ovmf.oVJRfm/` | 8 | Superseded | Descendants are `seedctl-update-ovmf.sh`, `seedctl-update-guest.sh` and `seedctl-update-verdict.py`; cited in `pair0` and `update0`. |
| `seedctl-planning/access.*/access.mjs` | 3 | Stale copy | `seedctl-access-native.sh` writes `access.mjs` into its own work directory. |
| `seedctl-planning/frozen.Z0jN8d/` | 22 | One-off | A frozen checkout used as one run's render input; cited in `planning0`. |
| `seedctl-planning/ovmf.*/` | 6 | Superseded | Planning-time guest harness; cited in `planning0`. |
| `seedctl-primitives/native.*/` | 17 | Stale copy | `seedctl-native.sh` and `seedctl-pair-faults.sh` generate these. |
| `seed-rehearse-overlay/check-trace.py` | 1 | Superseded | `seedctl-rehearse-loop.sh` and its record name it. |
| `seed-clean-build/run.NJWsWp/host-repart/bin/repart.ts` | 1 | One-off | A rendered copy; it differs from `files/repart/repart.ts` by a missing final newline. |

Nothing was deleted.

**Learned.** The audit list has groups the handoff's table did not name: `seedctl-io/mirror`, `seedctl-planning/frozen.Z0jN8d`, `seedctl-planning/ovmf.*`, and two of the eight `seedctl-pair` scripts. The io design wave does not name its own evidence tools. The scratch harness was the one delivered to the guest on 2026-11-22; the committed harness is what the driver delivers, so the twenty lines have not run from it.

**Open.** Deleting what is superseded or one-off is a later deliberate step; fourteen subvolumes under `.test-agent` need root. The twenty lines still need a VM run.

## 2026-11-26 — Handoff to a fresh session

**Happened.** The planning session had run long and kept the separate btrdu lane, so this lane moved to a fresh session by way of [handoff0](/design/seedctl/handoff0.glm54.md). No step has run. The stick was re-checked at 03:09 EST: attached, nothing mounted, still at filesystem generation 78.

**Learned.** Two inspection mistakes from 2026-11-25 are written into the handoff so that they are not repeated. `findmnt -S /dev/sda` prints nothing and exits 1 even when its partitions are mounted, so use `mountpoint -q`. And a scratch directory must not be removed until `mountpoint` says it is unmounted. One earlier statement was also wrong: `du` does not reflect compression on btrfs. It reports the uncompressed size; see [the disk-usage design](/design/disk-cleanup/usage0.glm54.md).

**Open.** Steps 0 to 6.

## 2026-11-25 — Ground, decisions and first cleanup

**Tried.** Read the seedctl source, design waves and maintained docs; inspected the 64G stick read-only; searched session and shell records for writes to it; audited scratch against the committed tree; measured scratch usage.

**Happened.**

- The stick was last written 2026-11-18 23:50:03 by the pre-seedctl pipeline plus a targeted sudo repair. No inode is newer by mtime or ctime. It holds generation `20261118` and only the legacy `.boot-pair.json` receipt.
- The VM and qcow2 work is committed. One harness extension is not: 20 lines in a scratch copy of `desktop-proof.sh`.
- `bindDisk` refuses the stick because its two LUNs share one model and serial, which blocks `layout plan`.
- The host's mkosi install predates seedctl; there is no installed `bin/seedctl`.
- Deleted `A.raw` and the two receiver images of the 2026-11-22 clean-build run, as approved. 3.63 GiB freed. `handoff.json`, `README.md` and all 40 evidence and log files remain.

**Learned.**

- `du` sums are upper bounds on this filesystem. `.test-agent` is 1.46 TiB by `du` but only 18.3 GiB is exclusive and at most 64.4 GiB is reclaimable; the rest is reflinked copies counted once each. The parent first reported the `du` figure as reclaimable and corrected it after reading `cmds/filesystem-du.c`.
- `btrfs filesystem du` reports Exclusive as extents referenced once on the whole filesystem and Set shared as the unique physical bytes of shared extents the set references.
- A read-only mount in this kernel rejects `nologreplay` under the new mount API; check `log_root` with `btrfs inspect-internal dump-super` instead.

**Decided by the operator.** Complete the disk identity with the LUN instance. A mkosi `builds/` directory for build scratch. Refresh every build input. Track here and in bead `compfuzor-mkosi-seedctl-validate`.

**Open.** Everything from step 0 of the plan onward. The disk-usage tool is a separate lane under disk-cleanup.
