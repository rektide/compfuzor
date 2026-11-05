---
type: Reference
title: Deck host guide
description: SteamOS deck persistence model, directory conventions, wheel permission model, bootstrap and post-update recovery procedures, deployment inventory, and unverified boot boundaries.
resource: /doc/deck/README.md
status: active
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-10-22}
modified: {by: 'model:zai-coding-plan/glm-5.3#max', at: '2026-11-05'}
sources:
  - resource: opencode://ses_ea4fa0969ffeKV9pvmlpfIuuns
    title: Operator request to collect deck host guidance; guide authorship and stale-reference repair
  - resource: opencode://ses_e9e67878fffeFuuxcnPJsBzD7X
    title: g read-only research of playbook lore, archive deck.md, scattered material, and live deck state
  - resource: /steamos-offload.srv.pb
    title: Persistence binds, strategy varsets, recover.sh, install-replicate.sh, cleanup.md
  - resource: /steamdeck-rw.srv.pb
    title: Root unlock, pacman keys, and the wheel directory helper
  - resource: /steamdeck-pacman.srv.pb
    title: Srv-homed pacman package lane and post-update reinstall rule
  - resource: /doc/input/kanata-deck.md
    title: Kanata-specific deck deployment and the strict-symlink decision record
  - resource: file:///home/rektide/archive/doc/deck.md
    title: First-generation bring-up guide, partially superseded by this document
  - resource: opencode://ses_e86afc323ffefem1AW5rVv1iJ1
    title: interception-tools.srv.pb repo retirement recorded in the deployment row
  - resource: opencode://ses_e8168d2deffeBsV8eiM19rbTM1
    title: Restore the interception deployment row after the unauthorized playbook deletion was reversed
  - resource: opencode://ses_e5f869c72ffesAp0MkDfXzhTjq
    title: Execute the deck cleanup pass; record removals, deck-owned orphan finding, boot-proven binds, and live kanata state
  - resource: opencode://ses_e5f869c75ffelwzFmre0JOh8Zq
    title: Deploy gmellon on deck (SRCS_DIR=/opt, zig-cc linked, ksecretd-verified), remove ssh-agent-main, and record both in the deployment table
---

# Deck host guide

Host mechanics for `deck` (== `deckercaned`, 192.168.0.93). The
[kanata guide](/doc/input/kanata-deck.md) owns the kanata slice; this document
owns the host underneath it.

## Host facts

- SteamOS 3.9 (holo), kernel `7.2.0-valve1-1-neptune`, A/B update model.
- SSH: `deck@192.168.0.93` (hosts `deck`, `deckercaned`, `deckercaned.local`).
  Ansible inventory `~/.ansible/deck` = `deck ansible_user=deck`.
- Sudo posture: `deck` has full but **passworded** sudo (`wheel`), no NOPASSWD,
  no root ssh. Remote playbook generation therefore runs as `deck` with typed
  `-e '{"BECOME": false}'` (the string `-e BECOME=false` is truthy to the
  permission calculator) plus the [wheel directories](#wheel-directories) for
  write access. `become_calc` resolves on the controller, so this is a
  controller-side limitation, not a target choice.
- `/etc` is an overlay; `steamos-readonly` guards the root (currently
  **disabled** — expect it re-enabled after any update). Update etc-migration
  only partially carries `/etc` content: the 2026-10-15/19 updates dropped
  `/etc/opt` content wholesale and reverted wheel grants (dangling unit links,
  `bad` units, `/srv`+`/etc/opt` back to `root:root 755`).

## Persistence model

Everything on `/dev/nvme0n1p8` (the home partition) survives updates;
everything in `/usr` and most `/etc`-overlay state does not.

| Path | Backing | Who binds it |
|---|---|---|
| `/opt`, `/srv`, `/root`, `/nix`, pacman caches, docker/flatpak, logs | `/home/.steamos/offload/*` | Valve stock, under `holo-offload.target` |
| `/usr/local` | `/home/.steamos/offload/usr/local` | [steamos-offload.srv.pb](/steamos-offload.srv.pb) `usr-local.mount` |
| `/etc/opt` | `/home/.steamos/offload/etc/opt` | same, `etc-opt.mount` |

Both custom binds carry `ConditionPathExists` guards on their backing and are
enabled through `holo-offload.target.wants/` (unit **copies** in
`/etc/systemd/system`, root:root 0640 — the active `srv-masters-copy`
strategy deliberately avoids symlinking units whose target sits behind a bind
that may not be up during early-boot unit discovery; `recover.sh` re-copies
them after updates). An alternative `offload-masters-links` varset stays fully
populated in the playbook for re-homing.

**Update casualties:** all pacman packages (`/usr` replaced wholesale — re-run
`install-pkgs.sh`), unit copies/links and sysusers/udev records in `/etc`, and
wheel group-write grants. **Survivors:** `/srv/*` subsystem trees, `/etc/opt/*`
masters (through the bind), `/usr/local` real files.

**Bind-first rule:** never write into `/etc/opt` while the bind is down —
writes land in the shadowed stock root-partition directory. Srv-homed
playbooks avoid the hazard entirely by writing the etc-opt backing path
directly.

## Directory conventions

- **srv-homing** (`TYPE: srv` → `DIR: /srv/<NAME>`): the whole subsystem —
  bins, env, masters — lives under `/srv`, Valve-offloaded, reachable with the
  binds down (generation and execution work post-update, before `recover.sh`).
  Knobs: `ETC: "{{DIR}}/etc"`, `ETC_DIR: true`, `ETC_LINK_BYPASS: true`,
  `LINKS_BYPASS: true`; exposure is a trailing task linking
  `/home/.steamos/offload/etc/opt/<NAME> → /srv/<NAME>` (the backing path, not
  `/etc/opt`, so it is correct even with the bind down). Used by
  [steamdeck-rw](/steamdeck-rw.srv.pb), [steamdeck-pacman](/steamdeck-pacman.srv.pb),
  [steamos-offload](/steamos-offload.srv.pb), kanata.
- **etc-homing** (`TYPE: etc` → `/etc/opt/<NAME>` real directory): durable
  only through the bind. Used by kanata-main, kanata-caps-main,
  term-preserver-git.
- **`/usr/local/bin` real files**: staged binaries (kanata, block-in-file) are
  real executables, not symlinks — persistent via the bind, no sandbox
  traversal surprises.

## Wheel directories

`install-wheel.sh` makes exactly these directory **roots** group-writable by
`wheel` (deck is in wheel): `/etc/opt /opt /srv /usr/local/bin
/etc/systemd/system /etc/udev/rules.d /etc/sysusers.d /etc/kanata`. Roots
only — never recursive, mode bits otherwise preserved, explicit argv override
is whitespace-safe. Symlinks need no chmod (permissions resolve to the
target). This grants **no** sysusers/udevadm/systemctl privileges — those
stay `sudo` — but directory write access is root-equivalent power over system
configuration; that tradeoff is operator-selected. A SteamOS reset/update can
revert the grants: re-run the helper (or the composed rw installer).

## Procedures

**First bootstrap** (chicken-and-egg: the backing must exist before the
`/etc/opt` bind can expose anything):

```sh
ansible-playbook -i ~/.ansible/deck steamos-offload.srv.pb -e '{"BECOME": false, "DIR": "/home/deck/.cache/steamos-offload-stage", "ETC": "/home/deck/.cache/steamos-offload-stage/etc", "STEAMOS_OFFLOAD_ENSURE_BYPASS": true}'
ssh -t deck 'sudo /home/deck/.cache/steamos-offload-stage/bin/recover.sh --prep-only'
ansible-playbook -i ~/.ansible/deck steamos-offload.srv.pb -e '{"BECOME": false}'
ssh -t deck 'sudo /srv/steamos-offload-main/bin/install-replicate.sh'   # ONCE: seed /usr/local + /etc/opt into the backing (.seed-backup archives replaced files)
ssh -t deck 'sudo /srv/steamos-offload-main/bin/recover.sh'
```

**Post-update recovery** (one command, then the checklist it prints):

```sh
ssh -t deck 'sudo /srv/steamos-offload-main/bin/recover.sh'
# then, per its checklist:
ssh -t deck 'sudo /srv/steamdeck-rw-main/bin/install.sh'          # unlock + pacman keys + wheel dirs
ssh -t deck 'cd /srv/steamdeck-pacman-main && sudo bin/install-pkgs.sh'
# re-apply link records for etc-homed deployments the update dropped, e.g.:
ssh deck 'bash /srv/kanata-main/bin/install-link-records.sh'
```

`recover.sh` removes dangling unit links, re-runs both mount installers,
re-grants wheel on the base dirs, and reports status. The srv-homed rw/pacman
subsystems survive updates — they need their installers re-run, not
regeneration.

**Orphan cleanup (executed 2026-11-03):** `/srv/steamos-offload-main/etc/cleanup.md`
listed the recovery-era orphans (staged bootstrap copy, old env links, the
shattered pre-update per-instance dirs) with exact names and a keep-list. All
were removed in one deck-executed pass: every orphan — including the
`steamos-offload-{etc-opt,usr-local,var-lib-k3s*}` trees — was deck-owned
(created by deck-run playbooks under the wheel-writable dirs), so cleanup.md's
`sudo` lines were unnecessary and no operator paste was required. Two gotchas
handled: cleanup.md's `\x2d`-escaped names match no real file — the actual
artifacts were a proper-name dir *and* a literal-backslash-named dir
(`steamos-offload-var-lib-k3s\-server\-decker\-voodoowarez\-com`), both removed
with their env links; the live `/srv/env.steamos-offload-main{,.export}` pair
was preserved while the two stale copies in the offload backing root
(`/home/.steamos/offload/etc/opt/`) were removed. Post-pass checks pass: both
mounts enabled, `ls /srv | grep steamos` → exactly `steamos-offload-main`,
keep-list intact, binds live. `cleanup.md` itself still lists the now-removed
orphans until the next playbook run regenerates it. Left for a deliberate
operator decision: root-owned empty `/var/lib` k3s remnants
(`k3s-server-decker-voodoowarez-com`, `rancher`) plus deck-owned empty
`/var/lib/losetup-mount-var-lib-k3s*` dirs (one with the stray
backslash-and-paren name), all out of that pass's scope.

## Deployments on this deck

| Deployment | Home | State |
|---|---|---|
| steamos-offload-main | /srv | active; binds came up unattended in the 2026-10-30 boot (verified live 2026-11-03) |
| steamdeck-rw-main / steamdeck-pacman-main | /srv | installed; rerun after updates |
| kanata-main / kanata-caps-main | /srv + /etc/opt | staged, not activated: `kanata.service` strict-linked but **disabled** and inactive, sysusers/udev link records re-applied 2026-10-31, `_kanata` user not yet created (observed 2026-11-03) — see the [kanata guide](/doc/input/kanata-deck.md) |
| gmellon-git | /opt/gmellon-git + /usr/local/bin/gmellon | deployed 2026-11-05 via [gmellon.src.pb](/gmellon.src.pb) rendered with `-e REPO_BYPASS=true` and `SRCS_DIR=/opt` (`/usr/local/src` is root-owned, not wheel-writable) and the pushed-tip tree rsynced into `{{DIR}}/repo`; built as deck with `mise exec rust` (cargo 1.89.0) plus a `zig cc` linker wrapper in `~/.local/bin` (no gcc on deck); `status`/`list` verified against the live ksecretd — encrypted session negotiates, `kdewallet` (1 collection) locked, GNOME private password interface absent, so headless `unlock` exits 3 there (ksecretd support tracked separately as gmell-ksecretd) |
| ssh-agent-main | /srv | **removed 2026-11-05** (decision 2026-11-03 with the keyring research): abandoned old design, superseded by [ssh-agent.opt.pb](/ssh-agent.opt.pb)'s consumption-policy design (gcr/openssh channels); deck-owned tree plus the root-owned `/srv/env.ssh-agent-main`/`env.export.ssh-agent-main` symlinks deleted as deck (`/srv` is wheel-writable, no sticky bit), no references in `/etc/systemd/system` or `~/.config/systemd/user` |
| term-preserver-git | /etc/opt | present |
| interception-tools-main | /srv | **removed 2026-11-03** as deck (304K; `udevmon` verified not-found/inactive first; no `/srv` env links ever existed). Superseded by kanata; the repo playbook `interception-tools.srv.pb` remains as history |
| k3s residue | /srv | **removed 2026-11-03** as deck: `k3s-server-decker-voodoowarez-com` tree + its 2 env links + 4 dangling example links; the offload orphan dirs went with the executed [orphan cleanup](#procedures) |

## Known tensions and unverified boundaries

- **The deck rebooted 2026-10-30 15:15** — the first boot since the binds were
  wired through `holo-offload.target`. Both custom binds entered active at
  15:15:31, boot-time and unattended, so the enablement wiring is now
  boot-proven. Kanata was still unactivated at that boot, and its strict
  symlinks (re-linked 2026-10-31) have not yet faced an enabled early-boot
  discovery test.
- `RequiresMountsFor` orders a daemon after the binds backing its runtime
  paths **once its unit is discoverable**; it cannot make an unavailable unit
  file loadable during the initial manager transaction. Strict symlinks are a
  deliberate choice with this known boundary, not a boot-safe substitute for
  copies (decision record in the [kanata guide](/doc/input/kanata-deck.md)).
- `/usr` is wiped by every update: budget a `install-pkgs.sh` pass each time.
- A reset reverts wheel grants; the helper re-grants in one command.

## Pointers

- [Kanata on the deck](/doc/input/kanata-deck.md): binary/keymap specifics,
  activation steps, the strict-symlink decision record.
- [steamos-install design](/design/steamos-install/steamos-install2.gpt56s.md):
  the accepted mount-centric proposal (the predecessor exploration in the same
  directory records the rejected direction).
- [niri-deck recon](/design/niri-deck/niri-deck.glm53.md): session/desktop
  machinery facts (`steamosctl set-default-desktop-session`, pacman repo
  layout).
- [steamos_offload tests](/tests/integration/steamos_offload.test.py) and
  [wheel helper tests](/tests/integration/steamdeck_rw_wheel.test.py): the
  behavioral fences for everything above.
- `~/archive/doc/deck.md`: the first-generation bring-up guide — partially
  superseded by this document (its wheel-defaults and "regenerate etc-type
  playbooks" framing predate srv-homing and wheel widening); its verified
  update-failure narrative remains accurate history.
