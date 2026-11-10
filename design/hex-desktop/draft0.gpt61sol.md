---
type: ImplementationNote
title: Hex desktop launcher and login ownership
description: A managed user launcher and hicolor icons alongside the graphical-session Hex service, with explicit separation from app-managed autostart.
resource: /design/hex-desktop/draft0.gpt61sol.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-10}
sources:
  - resource: opencode://ses_e386ec4b7ffeAgkfd00hpbuCn6
    title: Connect the subsequent keybinding and settings extension without changing this slice's historical scope
  - resource: opencode://ses_e38a28a99ffe41TSJRohMpfzxs
    title: Implement and verify Hex desktop support without changing its service, models or config lanes
  - resource: /hex.src.pb
    title: Managed desktop entry and user install leaf
  - resource: /vars/common.yaml
    title: DESKTOP subsystem inspiration and its override limitations
  - resource: /cameractrls.src.pb
    title: Existing DESKTOP consumer
  - resource: /library/filter_plugins/bin_composers.py
    title: User-scope install composition
  - resource: file:///usr/local/src/hex-git/repo/docs/linux.md
    title: Upstream Linux launcher, single-instance and autostart contracts
  - resource: file:///usr/local/src/hex-git/repo/packaging/anomaly.hex.desktop
    title: Upstream app identity and Quit action
  - resource: file:///usr/local/src/hex-git/repo/src/linux/portal.rs
    title: First-run fallback leaves entries without the Hex-managed mark alone
  - resource: file:///usr/local/src/hex-git/repo/src/linux/icons.rs
    title: Upstream theme-directory mtime invalidation without shared cache regeneration
---

# Managed desktop support

[The playbook](/hex.src.pb) stages `anomaly.hex.desktop` in its ETC and
provides `bin/install-desktop-user.sh`. Run that leaf directly for desktop-only
installation; it also composes into `bin/install-user.sh`. The broader user
install lane includes `install-rust-user.sh`, which cargo-installs a separate
`~/.cargo/bin/hex`; desktop-only installation deliberately avoids that lane.

The launcher mirrors upstream's app id, startup notification, window class,
categories, theme icon name and Quit action. Both Exec commands name the
deployment's absolute `GLOBAL_BINS_DIR/hex`, currently `/usr/local/bin/hex`,
not a source-tree binary or whichever `hex` wins PATH. The entry has a
compfuzor ownership marker, not `X-Hex-Managed`, so Hex leaves it alone.

The install leaf validates the staged entry, copies all upstream hicolor PNG
sizes into `${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor`, installs the
launcher into that data home's `applications` directory, and refreshes the
desktop database and theme-directory modification time. Missing icons fail rather
than silently delivering a broken icon. It installs declared files only; it
does not prune old icons or other desktop entries.

An initial GTK cache-rebuild implementation passed against an isolated data
home but failed on this receiver's existing shared hicolor tree with
`gtk-update-icon-cache: The generated cache was invalid.` The final leaf
instead follows upstream's `src/linux/icons.rs`: touch the theme directory so
readers invalidate stale caches. Diagnosing or repairing other apps' icons or
shared cache is not this deployment's responsibility. No GTK dependency or
error-suppression fallback is needed.

## Why not DESKTOP verbatim?

DESKTOP supplies the right pattern: `desktop-file-utils` and
`desktop-file-install` in an install leaf. Its current implementation only
overrides the main Exec, prefixes Icon overrides with `REPO_DIR`, assumes the
default data home, and has no hicolor-copy or second-action substitution.
Hex's upstream template has `@HEX_BIN@` in **two** places and expects the theme
icon `anomaly.hex`. A local user leaf expresses that contract without widening
the generic subsystem or leaving an unresolved Quit action.

## Login startup has a different owner

Do not create an XDG autostart entry in this deployment: the enabled
`hex.service`, wanted by `graphical-session.target`, already starts the
background listener at graphical login. Application launches open/focus the
window through Hex's single-instance forwarding; they do not create another
listener. Nothing in the desktop installer starts or restarts Hex.

Hex's **Launch at login** setting / `hex launch-at-login` controls its own XDG
autostart entry (or a Background portal's entry), **not** systemd enablement.
It may report off while the service remains enabled. To stop service-driven
login activation, explicitly run `systemctl --user disable hex.service`;
conversely, redeploying the declared enabled service enables it again. Existing
app/portal autostart entries are left untouched, not automatically deleted or
rewritten. Racing launches are safe upstream, but avoiding redundant startup
ownership is preferable. A desktop not activating `graphical-session.target`
needs explicit session integration or an operator-selected autostart strategy.

## Initial receiver state

Before this desktop slice, neither the default data home's
`applications/anomaly.hex.desktop` nor `~/.config/autostart/anomaly.hex.desktop`
existed. Eight upstream PNG sizes were already present from Hex's icon fallback
(mode 0600); the managed copy installs them at 0644. The existing `hex.service`
was enabled and active, MainPID 468655. The task shell had no DISPLAY or
WAYLAND_DISPLAY, so graphical focus must not be inferred from command success.

## Verification on this receiver

- `ansible-playbook hex.src.pb --syntax-check`: passed (ordinary implicit
  localhost/no-inventory warnings).
- `ansible-playbook -i 'localhost,' -c local hex.src.pb`: final deployment
  `ok=120 changed=2 unreachable=0 failed=0 skipped=180 rescued=0 ignored=0`.
- `bash /usr/local/src/hex-git/bin/install-desktop-user.sh`: completed standalone;
  the broader cargo-install lane was not run.
- Scratch `.test-agent/hex-desktop/verify.py`: passed isolated XDG paths with
  spaces, exact main/Quit commands, eight byte-identical 0644 icons, repeat
  installation, no autostart, and invalid-entry/missing-icon failure before
  publication. `bash -n` of the generated leaf also passed.
- Live `desktop-file-validate ~/.local/share/applications/anomaly.hex.desktop`:
  exit 0. Both commands resolve to `/usr/local/bin/hex`, whose target is
  `/usr/local/src/hex-git/repo/target/release/hex`. All eight live icons match
  upstream and have mode 0644; the theme directory is newer than the existing
  cache. Neither an autostart entry nor a cargo-installed shadow exists.
- `gio launch ~/.local/share/applications/anomaly.hex.desktop` from the
  **headless task shell** triggered upstream's different-desktop handover:
  Hex restarted its unit and then returned `hex.service did not load this
  desktop's environment; check its EnvironmentFile`. This was a smoke-test
  environment mismatch, not an unresolved desktop Exec. The service recovered
  healthy with PID **504757** (initial PID **468655**). No service definition
  was changed by this desktop slice.
- Repeating `gio launch` with the user manager's published graphical values
  (`DISPLAY=:0 WAYLAND_DISPLAY=wayland-0 XDG_SESSION_TYPE=wayland
  XDG_RUNTIME_DIR=/run/user/1000`) produced no error. `hex status --json`
  confirmed PID **504757 unchanged**, `window.open=true` and listener running;
  `hex window show --json` also returned `Opened the window`. Afterwards
  `hex window hide --json` restored the initially closed window. This is
  programmatic activation evidence, not visual verification of focus or icon
  rendering. The final service is active and enabled.
- Rekon's document checker with `--okf`: passed links, local sources and native
  session provenance.

No generic DESKTOP changes, upstream Hex edits, model/config changes, XDG
autostart management, or shared icon-cache repair are included.

Subsequent work: [keybinding sets and assembled settings](draft1.gpt61sol.md)
extends this deployment with an Umbriel producer, canonical settings facets and
updater disarming; it records the Linux subtitle-export limitation and preserves
the desktop/login ownership established here.
