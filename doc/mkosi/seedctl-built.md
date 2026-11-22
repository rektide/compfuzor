---
type: Report
title: What was built in seedctl
description: Operator commands and qualification evidence for prepared slots, saved first installs, paired selection and same-machine updates and rollback.
resource: /doc/mkosi/seedctl-built.md
status: active
generated: {by: 'model:openai/gpt-6.2-astra', at: 2026-11-19}
sources:
  - resource: opencode://ses_e0beb1e55ffeJ20lDaEciOpJeK
    title: Architecture and integration review through two-generation rollback
  - resource: /design/seedctl/update0.gpt62sol.md
    title: Update profile, real kernel and slot boots, refusal tests and post-rollback transfer
  - resource: opencode://ses_e053a077dffeQ4PJaPTDmpwgSP
    title: Sol's implementation and qualification of the three mounted preparation stops
  - resource: opencode://ses_e150719e5ffefVD8Rt4TRLlE37
    title: Commission, integration and evidence review
  - resource: opencode://ses_e0c34931bffeJht4tXudwkdQ8q
    title: Sol implementation and disposable native qualification
  - resource: /design/seedctl/primitives0.gpt62ast.md
    title: Astra design and acceptance criteria A and B
  - resource: /files/seedctl/provision.ts
    title: First installer consuming both operations
  - resource: /tests/integration/seedctl-native.sh
    title: Reproducible loop fixture and assertions
---

# What was built in seedctl

**A booted seed can provision a second disk that boots independently.** Review and save the deployment with `inspect --from live`, then `provision --plan ID --confirm GPT-UUID`. The same plan can stop deliberately at `received` or `ready` and continue after remounting. For standalone preparation, `slot install` makes a writable child of an existing read-only tree, `slot configure` personalizes it, and `boot stage` stages its checked boot files. Stop there or use `activate --candidate READY-ID` to select that pair. The [operator guide](/doc/mkosi/toolkit.md#prepare-a-slot-without-selecting-it) gives the full mounted commands.

For an installed machine, the [offline update runbook](/doc/mkosi/seedctl-update.md) covers `update receive`, `prepare`, `bridge-probe`, `select` and `rollback`. The update preserves the declared device configuration and machine identity. Its rehearsal boots a private disk copy with the old kernel and new slot, the combination that can occur during either selector transition. OS rollback does not restore application data or rewind the read-only transfer parent.

Two other operations are available independently: a rescue system can arm an offline clone, and a backup job can deliver a Btrfs snapshot.

| Job | Command | What success establishes |
| --- | --- | --- |
| Prepare a copied OS to acquire a new identity | `seedctl identity plan --root /mnt/clone`, then `sudo seedctl identity arm --root /mnt/clone` | The offline clone has the exact `uninitialized\n` marker. An existing machine-ID file retains its inode, owner and mode. Copied host SSH keys, D-Bus ID, entropy seed, host credential secret and journal contents are cleared. The next boot owns identity generation. |
| Deliver a full snapshot | `sudo seedctl replicate --source /mnt/src/base --top /mnt/dest --into archive --full` | `archive/base` is a verified RO receive on the destination. Its filesystem default is unchanged. |
| Deliver the next delta | `sudo seedctl replicate --source /mnt/src/next --top /mnt/dest --into archive --parent /mnt/src/base --received-parent /mnt/dest/archive/base` | The source and destination parents match the required stream identity. Both transfer processes succeeded and the received snapshot passed the RO, UUID and transaction checks. |

`replicate --dry-run` checks explicit inputs, including the receive-time compression policy. The transfer uses plain protocol 2. If a receive fails halfway, inspect the reported attempt and partial path; the tool does not promote a partial receive. The separate [firstboot catalog](/doc/mkosi/firstboot.md) remains the way to selectively clear settings such as hostname or timezone. Those settings are preserved by `identity arm`.

### Where these fit in a seed install

Both [explicit and managed first install](/doc/mkosi/toolkit.md#first-install-from-a-booted-seed) use the shared slot, configuration and staging operations. The same pair writer serves `provision`, `activate` and explicit recovery. `TOP/.seedctl/pair/current.json` records the committed selection; historical `.seedctl-first-install/` receipts remain readable. Independent `repart btrfs-install` retains its prepared-empty copy/reflink/auto methods. Host `target-sync.ts` uses the identity command but retains its own incremental transport and root-only activation.

### Evidence and deployment status

**Building the seed from declared inputs:** The [clean build walkthrough](/doc/mkosi/seedctl-clean-build.md#recorded-clean-run) produced a complete desktop seed and a second kernel generation using pinned Debian inputs. A 119,605,939-byte incremental stream transferred G2 using G1 as parent, and both installed module trees matched their inventories on the receiver. For the later update rehearsal, [`seedctl update rehearse`](/doc/mkosi/seedctl-update.md#rehearse-the-bridge-then-select) automates the old-kernel/new-root guest boot on a private clone of a prepared raw disk image.

**Two-generation rollback:** On the same disposable disk, OVMF booted G1 (`7.3.4+deb14-amd64`, slot 257), G2 (`7.1.0-debplus.1`, slot 259), then G1 again on the normal pin. Guest probes verified machine ID, host keys, credential secret and declared device config without recording their values. The G2 receive then served as the actual parent of a 537-byte G3 delta. All 11 native fault cases passed, including missing boot files, full ESP, changed root contents, and recovery of interrupted forward and rollback writes. The [qualification report](/design/seedctl/update0.gpt62sol.md) includes reproduction commands, boot evidence and limits.

**Independent first boot (`1fe29d41`):** A used a single saved plan on blank B through `received → ready → selected`. B booted with fresh OVMF variables and no A attached, into root ID 257 on the normal `debian-7.3.4+deb14-amd64.conf` pin. The first B boot matched both live selectors; an extra offline probe failed on stacked `/efi`. A scratch clone with the probe corrected, unchanged ESP and fresh variables produced the named pass. A and B had distinct machine and disk identities. The [rehearsal report](/design/seedctl/pair0.gpt62sol.md#rehearsal-evidence) also covers SIGKILL before and after selector writes, explicit finish/restore and refusal on unknown selector combinations.

**Saved-plan deployment:** A mounted deployment plan retained its ID across detach/reattach of the same backing disk at a new device number and mountpoint. A second, booted-guest test used `inspect --from live` on A and applied the saved plan to blank B; independent offline readback verified B's root ID 257, entry and closure. This run did not boot B. The [planning handoff](/design/seedctl/planning0.gpt62sol.md#evidence-and-limits) records both runs, layout checks, and the SIGTERM and mount-failure teardown tests.

For the prepared-slot implementation (`8fad516c`, `b4279e04`), Sol's disposable native fixtures (`b10e4567`) exercised both a bare Btrfs tree and a real receive on a seed GPT layout. After remounting at different paths, the staged candidate's `ready.json` still reported default root ID **5**, **no pin**, and **no published entries**. All eight staged ESP file hashes were checked. Killing configure after edits left intent without completion; failing the ESP flush left staged files without a ready record. Both blocked replay. A separate blank-target run produced the v1 selected receipt. Local evidence: `.test-agent/seedctl-primitives/native.HrfJdL/`. Payloads were nonbootable; these runs did not exercise firmware or refresh a USB.

Earlier identity and replication extraction:

| Revisions | Checked result |
| --- | --- |
| `f8b927a7` (identity) | Checked machine-ID inode and content, preserved files, RO and live-root refusals, and unsafe symlink, hardlink and mount cases. |
| `a35befd8` (replication), `5b4b943e` (fixture) | Native non-OS full send **17,125 B**, sibling incremental **469 B**, full re-send **17,129 B**. Contents matched, outputs were RO and selectors unchanged. A re-send preserved its upstream UUID while producing a new transaction ID. A simulated failed receiver left a partial without a success receipt; a changed mount blocked completion. |
| Composite using both primitives | Disposable GPT/ESP fixture selected Btrfs root ID 257 and `fixture.conf`; legacy `target-sync --no-flip` subsequently armed another slot without changing the selected pair. This fixture used nonbootable payloads. |

For that extraction, Sol reported 18 Node tests, 32 Python tests, typecheck, rendered-wrapper, Ansible syntax and document checks passing. Its run evidence is under `.test-agent/seedctl-primitives/native.z6ggxv/` and `native.log` in its parent. The [completed roadmap](/doc/mkosi/seedctl-roadmap.md) distinguishes these earlier selector checks from the later independent guest boots. No physical USB was refreshed.
