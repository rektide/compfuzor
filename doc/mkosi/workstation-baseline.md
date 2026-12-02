---
type: Reference
title: Mkosi workstation baseline
description: Standard post-provisioning storage policy and optional resource controls for interactive workstations.
resource: /doc/mkosi/workstation-baseline.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol', at: 2026-12-01}
modified: {by: 'model:openai/gpt-6.2-sol', at: 2026-12-01}
sources:
  - resource: 'opencode://ses_dcc6264b5ffete2WcjHDNS9H6h'
    title: Record the storage baseline, apply zstd:5, and document Workhorse's user-manager I/O delegation
  - resource: /doc/mkosi/toolkit.md
    title: Generic toolkit and build boundary
  - resource: /files/seedctl/seed-profile.ts
    title: Seedctl's first-install Btrfs mount options
  - resource: /doc/kernel-io-scheduler/README.md
    title: Scheduler policy and live drift check
  - resource: /doc/compress/README.md
    title: Host-specific Btrfs compression and boot policy
  - resource: /opencode.src.pb
    title: OpenCode service I/O priority
  - resource: 'https://docs.kernel.org/admin-guide/cgroup-v2.html'
    title: Cgroup v2 controller hierarchy and I/O weight model (also checked in the local kernel checkout)
---

# Mkosi workstation baseline

This is the post-provisioning checklist for a system that will be used as a
workstation. It is not an extra mkosi package list or a first-boot action. The
[generic toolkit](/doc/mkosi/toolkit.md) and [clean seed](/doc/mkosi/seedctl-clean-build.md)
must not inherit the builder's devices, UID, or resource policy.

| Policy | Owner and verification |
| --- | --- |
| Block I/O scheduler | Run [`kernel-io-scheduler.etc.pb`](/kernel-io-scheduler.etc.pb) on the booted workstation. It defaults to `mq-deadline` on whole NVMe and `sd*` devices, with a udev rule for boot and hotplug. Verify the live queues and rule link with `/etc/opt/kernel-io-scheduler-main/bin/status.sh`. |
| Btrfs compression | New seeds, Workhorse, and Nanomachine default to `compress=zstd:5`. The [Btrfs compression playbook](/doc/compress/README.md) owns each workstation's mount and boot policy. Keep root selection intact and verify with `findmnt -no SOURCE,FS-OPTIONS /`. No bulk recompression is implied. |
| User workloads | Keep the stock delegation and weights unless the workstation needs an explicit change. Prefer to isolate a busy build rather than lower the priority of the whole desktop or its agent server. |

## Workhorse: ownership and delegation

Observed on `7.3.0-debplus.2` with cgroup v2:

```text
user.slice                         system manager owns the aggregate
└─ user-1000.slice                  system manager owns this login user's slice
   └─ user@1000.service             delegates cpu, memory and pids
      ├─ app.slice                  CPUWeight=100; contains opencode.service
      ├─ session.slice              CPUWeight=100
      └─ background.slice           CPUWeight=30; configured IOWeight=1 is inactive
```

Delegation lets `systemd --user` manage the tree **below** `user@1000.service`.
It cannot grant itself a controller, change the parent slice's weight, or manage
another user's slice. PID 1 owns those decisions. OpenCode does not need its own
delegation: it already has a service cgroup, and commands it launches normally
inherit that cgroup unless explicitly moved to another scope.

The `io` controller is available to `user.slice` but is not enabled for its
children on Workhorse. The running user service has no `io.weight` or `io.max`
file. For per-user-service I/O accounting or caps, add a drop-in to the
**system** instance (not `systemctl --user edit`):

```sh
sudo systemctl edit "user@$(id -u).service"
```

```ini
[Service]
Delegate=cpu memory pids io
```

This applies only to the chosen UID. Check PID 1's configuration and the
kernel's actual controller list separately:

```sh
unit="user@$(id -u).service"
systemctl show "$unit" -p DelegateControllers
cg=$(systemctl show "$unit" -p ControlGroup --value)
cat "/sys/fs/cgroup$cg/cgroup.controllers"
```

If `io` is not yet live after the reload, plan a reboot or a full user-manager
restart for a maintenance window. Restarting it can stop every user service,
including OpenCode; logout alone may not stop a lingering manager. Verify
the target scope's `io.max` or `io.weight` before relying on it.
Delegation alone does not enforce a policy: `io.max` can cap a device with
`mq-deadline`, but proportional `io.weight` with that scheduler needs IOCost
enabled for the device. Workhorse has no active IOCost device configuration.

## Choose the scope before lowering weight

| Goal | Where to change CPU weight |
| --- | --- |
| Lower one service versus others in its slice | `systemctl --user set-property --runtime opencode.service CPUWeight=50` |
| Lower all applications in the user manager's `app.slice` versus `session.slice` and `background.slice` | `systemctl --user set-property --runtime app.slice CPUWeight=50` |
| Lower the entire user manager and its services versus any sibling scopes in the same UID slice | `sudo systemctl set-property --runtime "user@$(id -u).service" CPUWeight=50` |
| Lower this login user's entire slice versus other users | `sudo systemctl set-property --runtime "user-$(id -u).slice" CPUWeight=50` |

These are optional live trials, not baseline values. `50` is half the weight
of a sibling at `100` under contention, **not** a 50% CPU cap. Lowering the UID
slice does not lower it directly versus `system.slice` or `kubepods.slice`;
those compete with the aggregate `user.slice` at a different level. Restore
the prior effective weight after a trial (`100` for the rows above on Workhorse),
or reboot to discard the runtime override.

For Cargo, start with:

```sh
systemd-run --user --scope --slice=background.slice cargo build -j 4
```

This puts the build, not the agent server, at a lower CPU weight and limits
concurrent compiler jobs. OpenCode itself uses
best-effort I/O priority 7. `mq-deadline` distinguishes the I/O priority class,
not the priority number within best-effort. For a build that can wait, put
`ionice -c 3` before `cargo` to select idle-class I/O; this is not a guarantee
for every buffered write and can delay work substantially on a busy disk.
