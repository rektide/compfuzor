---
type: Reference
title: Declarative udev rules
description: Standard udev rule staging, managed system publication, and explicit reload with selected device retriggers.
resource: /doc/udev/README.md
status: active
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-12}
updated: {by: 'model:openai/gpt-6.2-sol', at: 2026-12-01}
sources:
  - resource: opencode://ses_e2eb0b352ffeh5g3ypwt7l0PC1
    title: swift-wizard — extract and validate the shared udev subsystem from three hardware playbooks
  - resource: /sensel-morph-liberation.src.pb
    title: CDC ACM device permissions and stable symlink example
  - resource: /kfreestyle2d.src.pb
    title: hidraw and uinput access with pre-seat-late uaccess tagging
  - resource: /surface-dial.src.pb
    title: Multiple native rule files and a separate user service
  - resource: "opencode://ses_dcc6264b5ffete2WcjHDNS9H6h"
    title: Adopt UDEV_RULES for disk schedulers without retriggering existing devices
  - resource: /tasks/compfuzor/gen_udev.tasks
    title: Task-scoped declaration compilation and standard contribution merging
  - resource: /library/filter_plugins/udev.py
    title: Validation, publication records, and generated activation commands
---

# Declarative udev rules

Use `UDEV_RULES` for owned rule files and `UDEV_TRIGGERS` for explicitly
selected device events. Native udev syntax stays native; this subsystem does
not invent a rule-expression language or choose device permissions for you.

```yaml
UDEV_RULES:
  - name: 71-sensel-morph.rules
    content: |
      KERNEL=="ttyACM[0-9]*", SUBSYSTEM=="tty", SUBSYSTEMS=="usb", ATTRS{idVendor}=="2c2f", ATTRS{idProduct}=="0003", MODE="0660", GROUP="dialout", TAG+="uaccess", SYMLINK+="sensel-morph"
UDEV_TRIGGERS:
  - subsystem: tty
    action: add
```

## Declare and render

`UDEV_RULES` is a list of records, each with a unique `.rules` basename and
exactly one of `content` or `src`. The standard filesystem writer stages it at
`ETC/<name>` with mode `0644`. `src` is a template under `files/TYPE/` unless
absolute; `raw: true` selects literal file loading instead. Inline content and
declaration values support task-scoped Jinja. Other file-writer knobs are not
part of this interface.

Choose numbered filenames deliberately. A rule adding `TAG+="uaccess"` must
precede the `73-seat-late.rules` consumer on systems using that ordering;
`99-` is too late there. File mode `0644` is the **rule file's** mode, not a
device grant. `MODE`, `GROUP`, `TAG`, matching specificity, and any symlink
remain the playbook author's policy. `uaccess` is seated-session access, not a
headless-user group grant.

The subsystem contributes system-scoped LINKS records from those staged
files to `UDEV_RULES_DIR/<name>` (default `/etc/udev/rules.d`). They use
`policy: replace` and remain link-only, with the normal LINKS ownership,
status, audit, and explicit removal semantics. Unrelated files are not pruned.

## Publish, then activate deliberately

```sh
bash bin/install-udev.sh    # publish only this deployment's declared rule IDs
sudo bash bin/apply-udev.sh # reload rules, then run declared retriggers
```

`install-udev.sh` joins the normal system `install.sh` compositor in the main
lane (before unit activation). It delegates publication to `links.mjs`, whose
normal per-record privilege routing handles `/etc`; it does not reload rules
or emit device events. Records set `compose: false`, so the later generic
LINKS records lane cannot bypass a disarmed udev installer.

`apply-udev.sh` joins `apply.sh`, **not** `install.sh`. It reloads once, then
executes triggers in declaration order, using sudo only when not already root.
Neither leaf has `run: true`: rendering does not publish into the system rules
directory, reload udev, or retrigger devices. Installation alone does not apply
the new policy to existing nodes; replug or explicitly apply when appropriate.
The reload is daemon-wide; event delivery is limited to the declared selections.

`UDEV_TRIGGERS` is a list of selector records:

| Field | Meaning |
|---|---|
| `subsystem` | `udevadm trigger --subsystem-match=VALUE` |
| `property` | `--property-match=KEY=VALUE` |
| `sysname` | `--sysname-match=VALUE` (native glob syntax) |
| `path` | Absolute device path below `/sys/` |
| `action` | Native event action, default `add` |

Each trigger needs at least one selector. Values are shell-quoted as single
arguments, not interpreted as commands. There is no implicit host-wide trigger,
settle, reboot, or service restart. An omitted/empty trigger list means reload
only. Trigger-only declarations can accompany rules installed by an upstream
build; they produce only the apply leaf. Both lists empty produce no artifacts.

`USERMODE` does not turn udev into a user service: rules and these leaves remain
system-scoped, including when the consuming daemon uses user-systemd units.

## Bypasses

- Ansible `UDEV_BYPASS=True` suppresses all contributions and skips validation.
- Runtime `COMPFUZOR_UDEV_BYPASS=1` disarms both leaves;
  `COMPFUZOR_UDEV_INSTALL_BYPASS=1` and `COMPFUZOR_UDEV_APPLY_BYPASS=1`
  disarm publication and activation independently.
- `COMPFUZOR_LINK_BYPASS=1` additionally disarms publication.
- The normal filesystem/bin bypasses still control staging and script writing.
  `LINKS_BYPASS=True` omits the publication runtime on a fresh render;
  `install-udev.sh` then fails with a remedy rather than silently using a
  second link installer. Bypasses do not delete previously rendered files.

## Adoption and checks

[Sensel Morph](/sensel-morph-liberation.src.pb),
[kfreestyle2d](/kfreestyle2d.src.pb), and
[Surface Dial](/surface-dial.src.pb) use the subsystem, preserving rule bytes,
staged paths, destination filenames, and trigger selections.
[Block I/O scheduler policy](/doc/kernel-io-scheduler/README.md) uses
`UDEV_RULES` for boot and hotplug without declaring `UDEV_TRIGGERS`. Its
device-selectable helper writes current sysfs queues directly, so unrelated
disk-add rules aren't replayed.

Other existing flows remain unchanged: [Kanata](/kanata.srv.pb) has specialized
uinput setup, [Thingino DFU](/thingino-dfu-rs.opt.pb) has deliberately manual
copy/activation, [USB autosuspend](/kernel-usb-autosuspend.etc.pb) combines
kernel and live-device policy, and [udev-rule](/udev-rule.etc.pb) uses its older
rule template. Sunshine-family builds install upstream-owned rules. These are
possible later adopters, not a second supported udev declaration contract.

Implementation: [compiler](/library/filter_plugins/udev.py),
[generator](/tasks/compfuzor/gen_udev.tasks), and the
[standard subsystem/LINKS model](/doc/subsys.md#declared-links-and-shared-link-delivery).
Regression commands:

```sh
python tests/filter_plugins/udev.test.py
python tests/integration/udev.test.py
```

The tests cover validation, nested templates, bypasses, shell quoting,
root/non-root command routing, reload-before-trigger ordering, three real
consumer renders, and LINKS publication into isolated fixture directories.
They do not exercise hardware, reload the live daemon, or validate native rule
semantics. No permission or trigger changes are inferred from a passing render.
