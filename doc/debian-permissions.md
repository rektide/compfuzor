---
type: Reference
title: Debian deployment-root group permissions
description: Rendered staff-group helper, nonmutating inspection, and nanomachine deployment evidence.
resource: /doc/debian-permissions.md
status: active
generated: {at: '2026-11-05', by: 'model:openai/gpt-6-astra#high'}
sources:
  - resource: opencode://ses_e53a9a82bffe0MuLfaxfOapIU2
    title: Deploy the baseline and Debian permissions helper without running package installation or applying permissions
  - resource: /debian-permissions.opt.pb
    title: Default group and five declared deployment roots
  - resource: /files/debian-permissions.sh
    title: Inspect/check/apply implementation
  - resource: /steamdeck-rw.srv.pb
    title: Existing SteamOS wheel helper precedent
  - resource: /fsh-perms.pb
    title: Older adm-group five-root permissions playbook
  - resource: /tests/integration/debian_permissions.test.py
    title: Native render and scratch-only behavioral verification
---

# Debian deployment-root permissions

[`debian-permissions.opt.pb`](/debian-permissions.opt.pb) supplies the Debian
counterpart of SteamOS's wheel helper. Default group: **staff**, the local
administration group already used for `/usr/local` on nanomachine.

Default directory roots:

```text
/etc/opt /opt /srv /usr/local/src /usr/local/bin
```

The helper creates missing roots, changes their group and adds group-write.
Existing owners and other mode bits are preserved. It does not recurse into
contents, change memberships, configure sudoers or add setgid. Existing
root-owned files inside these trees keep their current ownership/modes.
Symlink arguments affect their referenced directories.

## Deployed on nanomachine

On 2026-11-05 the playbook was rendered over SSH with package and generated-bin
execution bypassed. **Permission application remains an operator action.**

```sh
/opt/debian-permissions-main/bin/install-permissions.sh --dry-run
/opt/debian-permissions-main/bin/status-permissions.sh
/opt/debian-permissions-main/bin/install-permissions.sh
```

The last command applies the changes and invokes sudo when needed. Nanomachine
requires an interactive sudo password. Dry-run/status do not invoke sudo.

Observed dry-run:

- `/etc/opt`, `/opt`, `/srv`: change group from `adm` to `staff`.
- `/srv`: also add group-write.
- `/usr/local/src`, `/usr/local/bin`: already match, no change.

The operator belongs to both `adm` and `staff`. Existing permissions were
unchanged after inspection. Status exits 1 until the declared group/write
policy matches; 0 means clean and 2 means an invalid invocation.

## Select a different group or scope

At render time, override `debian_write_group` and/or `debian_write_dirs`.
At runtime, `--group` overrides the group and positional directories replace
the default list:

```sh
/opt/debian-permissions-main/bin/install-permissions.sh --dry-run --group adm
/opt/debian-permissions-main/bin/install-permissions.sh --dry-run --group staff /etc/systemd/system
```

The second example only inspects the explicitly selected systemd directory;
system configuration directories are not in the default scope. If using a
one-off override, pass it to status too, or render that intended policy.

## Provisioning and verification

Deploy without applying permissions:

```sh
ansible-playbook -i 'nanomachine,' debian-permissions.opt.pb \
  -e PKGS_BYPASS=True -e APT_BYPASS=True -e BINS_RUN_BYPASS=True
```

Ansible syntax, native scratch render and behavioral tests passed. Tests cover
nonmutating dry-run, drift checks, invalid group/path and full preflight,
paths containing spaces, directory creation, preservation of owner/other mode
bits (including setgid), unchanged child files, symlink targets and repeat-run
idempotence. Test apply used only scratch directories with a bounded sudo shim.

Related: [Debian package baseline](/doc/debian-baseline.md) installs packages;
this helper establishes directory access for subsequent deployment work.
