---
type: Design
title: Keep seedctl. Stop building seedbuild as its mirror image.
description: A host toolkit organized around building and configuring systems, and an installed toolkit organized around what happens to a destination disk.
resource: /design/seedctl/toolkit-verdict0.gpt62ast.md
status: draft
generated: {by: 'model:openai/gpt-6.2-astra#high', at: '2026-11-28'}
sources:
  - {resource: 'opencode://ses_dde622b9affeCrOLPy5zOUBRV2', title: 'Astra’s toolkit verdict after the operator challenged both earlier reviews; preserved at the operator’s request'}
  - {resource: /mkosi.src.pb, title: 'Image variants and the separate workstation provisioning lane'}
  - {resource: /files/mkosi/seedbuild.ts, title: 'Actual shared mkosi graph executor'}
  - {resource: /files/mkosi/machine-install.ts, title: 'Local clone, provision, and composed install; target selection and role execution'}
  - {resource: /tasks/compfuzor/gen_bins.tasks, title: 'Compfuzor already composes actions declared by roles'}
  - {resource: /doc/btrfs/usb-deployment.md, title: 'Provisioned workstation, writable experiment, immutable send parents and boot slots'}
  - {resource: /files/mkosi/seed-clean-install.sh, title: 'One script currently owns sender creation, private media construction and boot qualification'}
  - {resource: /seed-machine.opt.pb, title: 'Machine toolkit assembled independently of an OS tree'}
  - {resource: /files/seedctl/managed.ts, title: 'First install from a running seed’s retained inputs'}
  - {resource: /files/seedctl/update.ts, title: 'Same-machine receive, preparation and selection'}
  - {resource: /design/seedctl/seedbuild-assessment0.gpt62ast.md, title: 'Previous assessment of desktop placement; that example does not determine the toolkit split'}
---

# Keep `seedctl`. Stop building `seedbuild` as its mirror image.

Compfuzor needs a host toolkit for making and configuring systems, and an installed tool for deploying and switching generations. Making a seed should be one recipe in the host toolkit. It should not establish a second way to build Debian, provision software, lay out a disk, or run a VM.

The present direction mistakes one end-to-end demonstration for the architecture. The clean run rendered a kit, built Debian, made a sender, installed it onto a blank disk, booted it, and collected evidence. That was an excellent way to discover whether the pieces worked together. It is a poor definition of the product. A console user leaves after configuring a machine. A release builder leaves with a sender. An operator updating an installed machine **starts** with that sender. A booted seed can install another disk without ever contacting the builder. Moving all the demonstration’s stages into one program would preserve precisely the coupling we ought to remove.

## The toolkit I would build

| Job | Who does the work | Where the same capability pays off again |
|---|---|---|
| Make an image | Ansible describes contents; mkosi constructs the selected OCI, cpio, directory or disk artifact. Keep [`buildVariant`](/files/mkosi/seedbuild.ts), which reads and executes the effective mkosi graph. | Ordinary and seed builds use the same executor. A seed-capable desktop is a profile of that build. OCI users acquire no seed concepts. |
| Configure an existing system | One host operation applies selected Compfuzor system roles to an explicitly named machine or writable image tree. Local machined import and start remain independently useful. | A workstation in a container and a workstation being prepared for distribution use the same role actions. The list of software and how to install it needn't be specified twice. |
| Make a distributable generation | Freeze a suitable OS tree, with its own boot files, at a version-named read-only path. Separately, [assemble the machine toolkit tar](/seed-machine.opt.pb). | First install uses both paths; an OS update needs only the sender; [machine rotation](/files/seedctl/machine-rotate.ts) takes a new tar without switching the OS. A first-install recipe can recommend a pair without marrying their release schedules. |
| Deliver and activate | Btrfs moves generations; repart supplies layout; `seedctl` owns first install, retained parents, writable slots, boot selection and same-machine update. | An empty private raw is a destination of a particular kind. Once laid out, it gets the **same first install** as a physical disk. The independent guest-proof harness tests the result when asked. |

**The most valuable missing connection is configuring an existing system.** Compfuzor [already generates actions and compositions from role declarations](/tasks/compfuzor/gen_bins.tasks) (lines 13–28). Its [machine tool](/files/mkosi/machine-install.ts) already offers “install a clone,” “provision it,” and the two together (`main`, lines 748–770). But `provisionMachine` chooses an installed machine ahead of the output tree and later guesses each role’s install path. The [clean build omits the provisioning lane](/mkosi.src.pb) altogether (lines 917–930). The two jobs that ought to share house configuration have diverged before the first disk is involved.

I would fix that by giving configuration two explicit inputs: **which system and which system roles**. Share the nspawn execution context and the role-owned actions. A local installation may then add site policy and user settings; the distributable tree can stop before either. This does not mean blindly running the old desktop list: its `HOME=/root` import sweep and the operator’s SSH keys do not belong in a portable seed. The roles own their installation destinations and dependencies. A new seed-specific provisioning language would make the same knowledge live in two places. Choosing a compositor prefix would solve one role's placement, not this problem.

The [USB trial](/doc/btrfs/usb-deployment.md#source-artifacts-and-retained-replication-parents) shows why. The operator started with a **provisioned workstation**, kept a read-only `base`, changed a writable `apt-work`, and sent `apt-updated` without rebuilding Debian. The difficult part was on the other end: preserving the received parent while configuring a writable boot slot and coordinating the ESP with that slot. That argues for **less source-side machinery and a substantial destination tool**. Today [`previewManaged`](/files/seedctl/managed.ts) obtains the retained OS and toolkit from a running seed, and [`prepareUpdate`](/files/seedctl/update.ts) prepares a successor while preserving declared machine identity and the old boot combination. Those are capabilities worth carrying onto the installed system. mkosi, Ansible and the builder’s run history are not.

## Where the operator enters and leaves

**Local workstation:** Build a desktop directory, import a named clone into machined, then configure it. Or choose the local workstation recipe and get those three operations together. If a role fails, fix it and rerun it against that clone. The original tree is still available for a second machine. A console user can select a different set of roles; a cpio user need never invoke configuration.

**Seed production:** The fresh-seed recipe builds the selected profile, applies any requested system roles, freezes the result, and returns two paths: for example `desktop/amd64/20261128-1530-ro` and `toolkits/machine-20261124.tar`. Tomorrow the operator can branch that sender with native `btrfs subvolume snapshot`, configure the writable branch, stop for inspection, and freeze it under another name. No new mkosi run or toolkit tar is implied. Making a *fresh* system from the recipe remains the way to find out whether an experiment was captured well enough to repeat. Only an explicit publish advances a shared name.

**Media, relay and update:** Start with either day's sender and the chosen tar. Make a raw if installation media is the job; probe a cold copy if boot qualification is the job. A probe change can be tried on an existing cold image. On the installed seed, use `seedctl` to provision a second disk from the retained inputs, not by copying the running machine’s home or mutable root. On a machine already in service, receive a new generation, prepare its slot, and leave it unselected until the operator is ready. Neither a builder run nor a builder-side VM verdict can do that last job on the target’s behalf.

## What disappears, what is lost, and what could change my mind

Keep `seedbuild` as a convenient host entry; **cancel the run-managed builder project**. Retire `prepare/build/senders/image/verify/evidence` as a compulsory protocol. Actually replace [`seed-clean-install.sh`](/files/mkosi/seed-clean-install.sh): its snapshot work belongs to generation production, its private-image work to first install on a file, and its proof invocation to a convenience recipe. A dispatcher with the same stages in a different language buys nothing. Drop mandatory package appraisal and prior-run discovery. Keep authenticated acquisition, the shared toolkit payload, inexpensive checks for known bad outputs, and the optional qualification tools. Keep logs or a committed recipe for the person who wants to explain a release. A tree is usable without a receipt authorizing its next edit.

**A thinner rival is credible.** Ansible, mkosi, nspawn and a short site recipe were enough to make and branch the USB source. Where a proposed host command merely renames one native operation, use the native operation. What earns a shared host tool is a decision with several consumers: executing the effective mkosi graph, applying the same system roles to two kinds of target, or turning a suitable tree into the generation the installer expects. If usage shows those callers do not in fact share policy, I would shrink the host entry back to named recipes. I would still keep `seedctl`: “receive these bytes” does not express the difference between a fresh machine, an offline relay and a rollbackable update.

**The strongest rival is an integrated release factory.** It buys something real: another operator can take one archived run and recover the recipe, selected runtime inputs, logs, and qualifications without reconstructing which products were paired. My recommendation gives up that automatic accounting for ad hoc work. A named tree tells you *what you can use*, not *how to reproduce every edit*. If unattended production on several builders, exact input replay, or regular independent qualification becomes the dominant job, I would add a release driver with the input retention those promises require. I would build it on the same independently usable operations.

The test of this split is whether a job can end with an ordinary artifact and another job can begin there. If someone who already has the right tree, tar, or disk must reconstruct the job that produced it before they can use it, the toolkit is still organized around the demonstration.
