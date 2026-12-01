---
type: Guide
title: Block I/O scheduler policy
description: Persist and test the scheduler for whole NVMe and sd disks.
resource: /doc/kernel-io-scheduler/README.md
status: maintained
updated:
  by: model:openai/gpt-6.2-sol
  at: 2026-12-02
sources:
  - resource: /kernel-io-scheduler.etc.pb
    title: Compfuzor policy and udev deployment
  - resource: /files/kernel-io-scheduler/apply.sh
    title: Live scheduler command
  - resource: /files/kernel-io-scheduler/status-io-scheduler.sh
    title: Live scheduler and drift report
  - resource: /tasks/compfuzor/gen_kernel.tasks
    title: Generic kernel subsystem
  - resource: /doc/udev/README.md
    title: Shared udev staging, publication and activation
  - resource: "https://github.com/torvalds/linux/blob/v7.3/block/elevator.c"
    title: Linux v7.3 elevator selection and sysfs interface
  - resource: "opencode://ses_dcc6264b5ffete2WcjHDNS9H6h"
    title: Scheduler policy and status reporter requested and exercised on workhorse
---

# Block I/O scheduler policy

Run the [playbook](/kernel-io-scheduler.etc.pb) to set `mq-deadline` on
currently attached NVMe namespaces and `sd` disks. The [udev subsystem](/doc/udev/README.md)
publishes and reloads `/etc/udev/rules.d/90-compfuzor-io-scheduler.rules`, which applies the same selection
when a disk appears at boot or is hotplugged. Partitions and disks without a
scheduler attribute are excluded. This does not change the initramfs or boot
arguments; the boot-time policy takes effect when host udev processes the disk.

```sh
ansible-playbook -i 'localhost,' -c local kernel-io-scheduler.etc.pb
```

Set `IO_SCHEDULER` in the host profile or override it with, for example,
`-e IO_SCHEDULER=kyber`. Valid values are `mq-deadline`, `none`, `kyber`, and
`bfq`; a running kernel and device may not support every option. Set
`BINS_RUN_BYPASS=True` to skip the immediate change while installing the rule.
Set `UDEV_BYPASS=True` to leave the existing udev configuration
untouched. Neither bypass removes previously deployed policy.

The [live helper](/files/kernel-io-scheduler/apply.sh) defaults to the deployed
policy. With no positional devices it selects the same whole disks as the
playbook. Explicit targets can be whole-disk names, `/dev` paths, or by-id
symlinks. `--scheduler` overrides the live selection only; it doesn't edit
the udev rule.

```sh
/etc/opt/kernel-io-scheduler-main/apply.sh --dry-run
sudo /etc/opt/kernel-io-scheduler-main/apply.sh
sudo /etc/opt/kernel-io-scheduler-main/apply.sh --scheduler none nvme0n1 /dev/nvme1n1
lsblk -d -o NAME,SCHED
```

Run `/etc/opt/kernel-io-scheduler-main/bin/status-io-scheduler.sh` or the
deployment's `bin/status.sh` to compare live settings with the deployed
policy. The read-only reporter returns 1 for drift and 2 for a read or
configuration error.

Linux ignores `elevator=` on these kernels. `KERNEL_PARAMS` therefore cannot
set this policy. Compfuzor's `KERNEL_SYSFS` uses tmpfiles for fixed sysfs
paths, not disk add events; udev is what makes the same setting apply to future
disks. The sysfs write can autoload an available scheduler module.
