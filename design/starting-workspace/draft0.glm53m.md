---
type: Assessment
title: Starting workspace — mkosi desktop provisioning set
description: Recommend which compfuzor playbooks join the provision/debos-desktop lists as the default machine provisioning for active work, ordered with rationales, exclusions, ordering constraints, and in-machine risks.
resource: /design/starting-workspace/draft0.glm53m.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-11-11}
tags: [compfuzor, mkosi, provisioning, desktop, starting-workspace]
sources:
  - resource: opencode://ses_e33f089eeffeU1IsWUTj1Ee6ZK
    title: neon-star — assess the playbook corpus for the mkosi starting-workspace set
  - resource: /files/mkosi/machine-install.ts
    title: The provision lane's actual contract — nspawn direct-exec, forced bypasses, install and zim lanes
  - resource: /mkosi.src.pb
    title: Current provision/debos-desktop{,-tree} lists, DESKTOP_PKGSETS, parked provisioning threads
  - resource: /vars/pkgs.yaml
    title: What the image already bakes — WORKSTATION, WORKSTATION_WAYLAND, ZIM_HOST_PREREQS
  - resource: /tasks/compfuzor/vars_systemd_unit.tasks
    title: SYSTEMD_INSTALL_BYPASS gates unit-file generation itself, not just installation
  - resource: /vars/common.yaml
    title: rust contrib bins — mise pin links before cargo, build-mise precedes build-rust
  - resource: /design/hex-desktop/draft0.gpt61sol.md
    title: Hex desktop integration precedent and model-install lane
  - resource: /design/tangled-clients/compare0.glm53m.md
    title: tangled vs atgc vs tangled-cli currency picture
  - resource: /design/niri-deck/niri-deck.glm53.md
    title: niri/steamos as a separate machine target, not the mkosi desktop tier
---

# Starting workspace — what the desktop tier should provision

The question: which playbooks beyond the current nine belong in
`provision/debos-desktop` and `provision/debos-desktop-tree` (rendered by
[mkosi.src.pb](/mkosi.src.pb) around L396–442) so a USB-built machine is a
working rektide workstation on first boot. Bias: recently modified playbooks
and the active lines (umbriel, opencode, ATProto/tangled, jj, first-party
terminal tools).

## What the lane actually permits

From [machine-install.ts](/files/mkosi/machine-install.ts), provisioning runs
each playbook inside the machine via nspawn direct-exec (no boot), compfuzor
bind-mounted read-only, host node bound over `/usr/local/bin/node` during
execs, working resolver bind-mounted, `HOME=/root`, system-mode ansible with
`MODULES_BYPASS`, `SYSTEMD_INSTALL_BYPASS`, `SYSTEMD_THUNK_BYPASS` forced
true. After the playbook loop it runs each deployment's `bin/install.sh`
(build + install + user wiring) and a zim user-import sweep in the same
context. Consequences that drive every judgement below:

- **No systemd units ever land.** `SYSTEMD_INSTALL_BYPASS` gates unit-file
  *generation*, not just installation
  ([vars_systemd_unit.tasks](/tasks/compfuzor/vars_systemd_unit.tasks) L35).
  Playbooks whose value is units (`.srv.pb`) contribute almost nothing here;
  unit-carrying source plays deliver binaries/config but no activation.
- **Network is available** (resolver bind; apt via cacher, mise/pnpm/cargo/
  github fetches work). Source builds are legitimate — that is the design —
  but everything is online at provision time.
- **User wiring lands in `/root`** — consistent with the root-login desktop
  model the current list already assumes.
- **In-machine builds add ~2G** against the 20G root floor sized for today's
  list ([mkosi.src.pb](/mkosi.src.pb) L526–533); build deps deliberately stay
  (machines remain self-rebuilding).
- **First failure halts the loop**, so the list is ordered proven-prefix
  first and new adds append after it.

## (a) Already provisioned — the baseline that works

`mise.opt.pb`, `mise-pnpm.etc.pb`, `atuin.opt.pb`, `block-in-file.src.pb`,
`zim.opt.pb`, `umbriel.src.pb`, `vicinae.src.pb`, `resolved-mdns.etc.pb`,
`ssh-key.etc.pb`. This prefix already carries the toolchain authority (mise),
the pnpm env, the config processor (block-in-file), the shell host (zim), the
compositor and its launcher/clipboard overlay, and the two policy roles.

## (b) Strong adds — recommended, ordered by value

1. **`umbriel.etc.pb`** — umbriel's user config and the keybinding consumer
   host vicinae delivers its chords to; today's list ships the producer with
   no receiver (vicinae's Mod+Grave patch explicitly lives here). Cheap `.etc`.
2. **`xdg-desktop-portal-umbriel.src.pb`** — ScreenCast/Screenshot portal
   backend; without it umbriel sessions cannot screen-share or screenshot for
   portal-aware clients. Modest meson build; the obvious gap in the stack.
3. **`opencode.src.pb`** — the core tool of the active work line; the NODEJS
   lane rides mise-pnpm, and the delivery (CLI, client-env ZIM module,
   `~/.config/opencode`) is exactly what this lane does well.
   `opencode.service` waits for an on-host rerun (no units at provision).
4. **`git.etc.pb`** — `git-env` (default bookmark) + `git-helpers`
   (`addTngl`, `pushIt` jj push fan-out) ZIM modules: the publication
   workflow of every first-party repo, nearly free through the zim import
   sweep.
5. **`jujutsu.src.pb`** — Debian's jj is baked (and needed by provisioning
   itself), but daily work wants current jj; the RUST lane builds it via mise.
   The one genuinely debatable add: version currency vs a second jj on the
   machine — worth it for how fast jj moves.
6. **`jj-waltz.src.pb`** — `jw`, the workspace manager the whole fleet
   workflow runs on (rektide fork pin); small RUST build.
7. **`atgc.src.pb`** — the living Tangled repo/PR CLI (the tangled-clients
   comparison design settles it as the line to track); small RUST build.
8. **`vit.src.pb`** — vit caps CLI over ATProto; the playbook pins node 24
   itself and installs per-user, which the lane's `/root` wiring suits.
9. **`hex.src.pb`** — local voice dictation, active line; RUST build plus a
   model download (`parakeet_unified_en`) at install time — network-dependent
   but proven lane shape; session activation defers to the host.
10. **`kitty.etc.pb`** — the kitty *binary* is already baked (WORKSTATION
    pkgset) but unconfigured; this delivers the font-family/symbol-map config
    through block-in-file, which already precedes it.
11. **`zsh.etc.pb`** — system default shell (`/etc/default/useradd`,
    `adduser.conf`) plus the per-user conf.d templates under zim; cheap
    foundation the current list implies but never states.
12. **`term-preserver.opt.pb`** — first-party PTY proxy/session launcher;
    `.opt`-with-git-checkout shape, and provisioning as root sidesteps the
    documented `/opt` chown handoff entirely.

## (c) Situational or excluded, with reasons

**opencode companions.** `zai-mcp.opt.pb` — sensible *after* opencode is
proven in-machine; the API key stays a runtime reference anyway.
`otel-mcp-server.src.pb` — needs `uv` on PATH (`uv run --project`); uv is a
mise registration I could not confirm inside the lane. `opencode-manager.src.pb`
— its value is substantially the srv units the lane skips.
`opencode-bus-proxy.src.pb` — **excluded, host-bound**: its repo is a
`file://` pointer at the host's dev checkout, which the machine lacks.

**jj companions.** `jj-fzf.src.pb` — cheap `make install` user lane; the
next-in-line add if thirteen is too few. `jjui.src.pb` — pulls a Go toolchain
through mise for one TUI; `lazyjj.src.pb` — overlaps jjui/jj TUI space; both
sit out the starting set.

**Desktop extras.** `fuzzel.src.pb` — duplicative: the fuzzel binary is
already baked (WORKSTATION_WAYLAND). `waybar.etc.pb` — a default-OFF policy
for hosts where Debian's waybar enablement bites; on umbriel the Noctalia
shell owns the bar, and whether the image's first-boot presets enable waybar
is unverified — hold until checked. `niri.src.pb`/`niri.etc.pb` and all
`steamos-*` — a different machine target (deck / other hosts,
[niri-deck](/design/niri-deck/niri-deck.glm53.md)), not the KDE/umbriel
desktop tier. `ghostty.src.pb`+`ghostty.etc.pb` — heavy GTK4/zig build for a
second terminal duplicating baked kitty. `starship.src.pb` — zim ships its
own prompt modules; no starship consumer found in the corpus. `gh.etc.pb` —
config-only, and the gh binary is not in any pkgset I scanned.

**Hardware/host-bound.** The kanata family (`kanata.src.pb`,
`kanata.srv.pb`, `kanata-caps/dial.etc.pb`, `kinesis.etc.pb`) — keyboard
layering travels with the operator, but config and units are owned by the srv
playbook whose units this lane never generates; needs the on-host rerun
regardless, so defer. The `pw-eq*`, `pw-combine`, `pw-surround`,
`wireplumber-profile` group — the workhorse desk audio topology, wrong for a
portable image (`pw-ulimit.etc.pb` is generic but only matters if
combine-stream is used). `cifs.etc.pb` — per-share, credential-bearing.
`adb.srv.pb` — socket-activation units plus an SDK dependency the machine
lacks; `scrcpy.src.pb` — runtime adb comes from a `~/Android/Sdk` that will
not exist.

**Heavy or service-shaped.** `watchman.src.pb` — 30+ minute getdeps build;
`watchwoman.src.pb` — promising replacement but socket-activated (units
skipped); `below.src.pb` — system service, units skipped; `sccache.opt.pb` —
user-mode mise install whose payoff is repeated rebuilds the machine may never
do.

**Duplicative with image or current list.** `pnpm.opt.pb` (mise-pnpm owns the
system pnpm and env), `ripgrep.opt.pb` (BASE), `zoxide.src.pb` (WORKSTATION),
`rustup.opt.pb` (mise owns every build toolchain — the rust lane links
`.tool-versions`/`mise.toml` pins before cargo,
[common.yaml](/vars/common.yaml) L504–540), `uv.opt.pb` (an inert cache
*reporter*, not a uv provider), `mise2.opt.pb` (a second mise deployment
experiment, not the starter).

**Stalled or niche.** `tangled.src.pb` and `tangled-cli.src.pb` — stalled
legacy `sh.tangled.*` clients kept for reference
([tangled-clients](/design/tangled-clients/compare0.glm53m.md)); `atcute.src.pb`
— browse-only client; `leafbud.src.pb` — MDX authoring client, real but niche;
`opencode-skills.src.pb` — third-party plugin demo; `opencode-openai-codex-auth.src.pb`
— npx-run helper; `tta.src.pb` — active first-party line, but add once its
provision-time story is checked (it is the natural thirteenth).

## Ordering constraints

1. `mise.opt.pb` first — it is the toolchain authority for every source build.
2. `mise-pnpm.etc.pb` before every source build (PNPM_HOME/PATH + pnpm).
3. `block-in-file.src.pb` before every playbook whose render-time config
   assembly or install-user execs it (zim today; kitty/ghostty/gh if added).
4. `zim.opt.pb` before ZIM-module producers (`git.etc.pb`, `opencode.src.pb`)
   — the import sweep runs last but needs the host assembled.
5. `umbriel.src.pb` → `xdg-desktop-portal-umbriel.src.pb` and →
   `umbriel.etc.pb` → `vicinae.src.pb` (portal against the built stack; user
   config against the installed system default; keybindings into the
   consumer host).
6. `resolved-mdns.etc.pb` + `ssh-key.etc.pb` close the list — policy with no
   dependents (established convention).
7. Append all new adds **after** the current proven prefix: the per-playbook
   loop halts on first failure, so an unproven add must not front-run a
   working one.
8. `provision/debos-desktop` and `provision/debos-desktop-tree` must stay in
   lockstep — edit both or neither.

## In-machine provisioning risks

- **Activation debt is structural.** Until a first-boot/on-host apply exists
  (the parked "provision lane in install.sh" thread in
  [mkosi.src.pb](/mkosi.src.pb) L1002–1022), every unit-carrying add
  (opencode, hex, anything srv) ships inert and needs one playbook rerun on
  the live machine. The starting set should stay unit-free in its value
  proposition, which (b) above respects.
- **Online fragility.** Repo clones, mise toolchains, pnpm installs, cargo
  crates, and hex's model download all happen at provision time; a network
  hiccup fails the run mid-list and the loop stops there.
- **Time and disk.** A dozen more source builds (opencode, jj, hex, atgc,
  vit…) extend provision time and eat the ~2G headroom the 20G root floor
  budgets for today's set — stage the adds rather than shipping them at once.
- **Root as the user.** All user wiring lands in `/root`; a future non-root
  desktop account would need the user lanes rerun for it.
- **Unverified specifics**, stated as such: Debian forky's jj version (the
  currency case for `jujutsu.src.pb`), whether first-boot presets enable
  waybar on this image, uv's availability to `otel-mcp-server` inside the
  lane, and `gh`'s absence from every pkgset I scanned. None block the (b)
  set; each gates the matching situational candidate.
