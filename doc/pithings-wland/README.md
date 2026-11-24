---
type: Operations
title: Build and smoke-test the pithings Wayland compositor
description: A pinned user-mode source build and isolated Wayland-to-browser smoke for pithings/wland, with dependency and activation boundaries.
resource: /doc/pithings-wland/README.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-24}
updated: {by: 'model:openai/gpt-6.2-sol', at: 2026-11-24}
sources:
  - resource: 'opencode://ses_df43fa544ffehzXC9klK06a73k'
    title: Resolve the archived project identity and verify the committed smoke and optional mise-fed build
  - resource: 'opencode://ses_df43f568cffe6tc6rDBhQ3UxE4'
    title: Review provenance, deployment boundaries, and dependency reuse
  - resource: 'opencode://ses_df2f89281ffeXn1jXgxAsp6lhk'
    title: Calibrate fresh provisioning and command-scoped selection through the existing mise lane
  - resource: 'opencode://ses_df300d5c9ffeShR1Y6Fwvf70DI'
    title: Render, build, install, and verify the pinned compositor in an isolated browser
  - resource: https://github.com/pithings/wland/blob/18e3423dde289597ce53ccabf95ac51cef4f651f/README.md
    title: Upstream scope, source build, relay, and unauthenticated access warning
  - resource: https://github.com/pithings/wland/blob/18e3423dde289597ce53ccabf95ac51cef4f651f/build.config.ts
    title: Upstream Zig and JavaScript packaging path
  - resource: https://github.com/pithings/wland/blob/18e3423dde289597ce53ccabf95ac51cef4f651f/.github/workflows/release.yml
    title: Upstream tool versions and frozen-lockfile release build
  - resource: /pithings-wland.src.pb
    title: Compfuzor's pinned source build and namespaced launcher
---

# pithings/wland source build

[`pithings-wland.src.pb`](/pithings-wland.src.pb) builds the Wayland-to-browser
compositor, not [cosbit/wland](/doc/wland/README.md), the WLAN controller.
`~/archlist:17027` points at `https://github.com/pithings/wland`; the archived
checkout had that origin and a clean HEAD at
`18e3423dde289597ce53ccabf95ac51cef4f651f` (2026-11-24 01:55:06 UTC).
There are no Git submodules or `build.zig.zon` inputs at this pin.

The user-mode instance is `~/src/pithings-wland-git`. Ansible checks out the
commit in `DIR/upstream` (visible as `DIR/repo`), renders scripts, and creates
the `~/.local/bin/pithings-wland` link. Nothing builds or starts during render.
Run `bin/build.sh` then `bin/install.sh` to populate `DIR/install` with the
static host `bin/wlandr` and the matching client assets and npm SDK under
`dist/`. The launcher runs the native relay with that web root, Xwayland off by
default, and its HTTP bind fixed to `127.0.0.1`. It takes relay flags, not the
upstream Node CLI's `serve`/`run` verbs. No global `wland` or `wlandr` is exported.

Use a fresh deployment prefix. The install step checks that build outputs
exist, not that they came from the current pin, and copies over the existing
tree in place. It is not a safe unattended upgrade or rollback procedure.

**No authentication.** Anyone who gains the WebSocket session can see the apps,
their keystrokes, and clipboard. A host loopback listener is not private from
other local users. Do not publish, proxy, or tunnel it, and do not point it at
your normal session. Use the isolated smoke below; no persistent service is
installed or needed.

## Disposable localhost render and source build

From the Compfuzor repository, set `revision` to a revision containing this
playbook and `tests/pithings-wland`. Point the three `*_bin` variables at the
directories holding the actual Zig **0.16.0**, Node **26.6.0**, and pnpm
**12.16.1** executables, not profile-dependent shims. The archive is read
through a disposable local Git mirror; the source URL and pin in the playbook
are unchanged. The JS dependency fetch needs npm registry access or a populated
pnpm store. This is a pinned build, not an offline or bit-reproducible build
across different CPUs.

```bash
root=$(mktemp -d "$HOME/.cache/opencode/tmp/pithings-wland.XXXXXX")
install -d -m 0700 "$root"/{cf,tmp,runtime} \
  "$root/home"/{.config,.cache,.local/bin,.local/share,.local/state}
git archive "$revision" -- . ':!private' ':!examples-private' ':!.beads' \
  | tar -x -C "$root/cf"
GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null git clone --no-local --bare \
  "$HOME/archive/pithings/wland" "$root/upstream.git"
cat > "$root/profile.yml" <<EOF
HOMEDIR: $root/home
PKGS_BYPASS: true
APT_BYPASS: true
MODULES_BYPASS: true
SYSTEMD_INSTALL_BYPASS: true
SYSTEMD_THUNK_BYPASS: true
EOF
chmod 0600 "$root/profile.yml"

clean() {
  env -i HOME="$root/home" LANG=C.UTF-8 TMPDIR="$root/tmp" XDG_RUNTIME_DIR="$root/runtime" \
    XDG_CONFIG_HOME="$root/home/.config" XDG_CACHE_HOME="$root/home/.cache" \
    XDG_DATA_HOME="$root/home/.local/share" XDG_STATE_HOME="$root/home/.local/state" \
    PATH="$zig_bin:$node_bin:$pnpm_bin:/usr/bin:/bin:/usr/sbin:/sbin" \
    GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 GIT_CONFIG_COUNT=1 \
    GIT_CONFIG_KEY_0="url.file://$root/upstream.git.insteadOf" \
    GIT_CONFIG_VALUE_0=https://github.com/pithings/wland "$@"
}

cd "$root/cf"
clean ansible-playbook -i 'localhost,' -c local pithings-wland.src.pb --syntax-check
clean ansible-playbook -i 'localhost,' -c local pithings-wland.src.pb -e "@$root/profile.yml"
deploy="$root/home/src/pithings-wland-git"
launcher="$root/home/.local/bin/pithings-wland"
clean git -C "$deploy/repo" rev-parse HEAD
clean "$deploy/bin/build.sh"
clean "$deploy/bin/install.sh"
clean "$launcher" --version
cmp "$deploy/repo/zig-out/bin/wlandr" "$deploy/install/bin/wlandr"
cmp "$deploy/repo/dist/wland.wasm" "$deploy/install/dist/wland.wasm"
test ! -e "$root/home/.local/bin/wland" && test ! -L "$root/home/.local/bin/wland"
```

The generated build runs `pnpm install --frozen-lockfile --ignore-scripts`
and `pnpm run build`. `obuild` runs `zig build` for the native relay, the
test fixture, and the freestanding `wasm32` core; `zig build release` adds
baseline x86-64 and arm64 relay variants. The browser bundle is the npm
package's `lib/` output, not the separate `web/` demo. The pinned lockfile
SHA-256 is `700741a5dc9202d5d45bf5d9f8aa2b42c3e06fd9e1df5854dd051a77042cce15`
(`obuild` 0.4.45, TypeScript 7.0.2, `@types/node` 24.19.2 plus locked transitive
inputs). The npm SDK includes compressed full baseline relays; the link-only
variants are build outputs, not installed. `wland-fixture` also stays in the
build directory.

## Isolated browser smoke

From the same scratch checkout, run the [smoke harness](/tests/pithings-wland/smoke.sh):

```bash
set -o pipefail
clean bash tests/pithings-wland/smoke.sh "$launcher" \
  "$deploy/repo/zig-out/bin/wland-fixture" "$node_bin" "$root" |& tee "$root/e2e.log"
```

The harness only brings up `lo` in a new unprivileged user/network namespace.
Bubblewrap provides a separate PID namespace and filesystem with no host home,
desktop sockets, D-Bus, or hardware device mounts. Chromium uses a throwaway
profile, software rendering, and a private DevTools pipe. `--no-sandbox` is
used **only inside** that isolation. The headless page must open its WebSocket
and paint two distinct, expected pixel samples from the unmodified upstream
`wland-fixture shm` app. No input, clipboard, or real app session is exercised.
The harness reaps the children, checks the relay socket was removed, and keeps
only logs and the synthetic screenshot from the runtime scratch.

Exit `77` means a required tool or Debian Chromium binary is missing, or a fresh
user/network namespace cannot bring up loopback; it is not a pass. Failure in
the nested sandbox, a timeout, or a failed assertion is a failure. Do not replace
namespace isolation with normal host networking or run as root. For non-browser
checks from the same build, run:

```bash
cd "$deploy/repo"
clean zig build test --summary all
clean pnpm run typecheck
clean node --test test/{client,core-abi,engine,headless}.test.ts
```

## Dependency boundary

| Component | Required for this build or smoke | Optional and existing coverage |
| --- | --- | --- |
| Native relay | Git for checkout; Zig 0.16.0 for build. Linux Unix sockets, fd passing, and shared-memory buffers for this runtime. Installed `wlandr` is static with no dynamic section: no libc, system compositor, Wayland, wlroots, xkbcommon, DRM/GBM SDKs, or Node needed by the native relay. | Git is in [the package catalogs](/vars/pkgs.yaml). [asdf-zig](/asdf-zig.etc.pb) adds a plugin; it does not guarantee this compiler pin. Exact Zig on `PATH` is the native toolchain requirement not supplied by this playbook. GPU modes, `kwshm`, and vsock require suitable kernel/device support only if selected; they were not exercised. |
| Wasm core | Same Zig release targets `wasm32-freestanding`; browser needs Wasm, WebSocket, and Canvas for the verified path. The installed core matches the upstream committed Wasm byte for byte. | [Emscripten](/emscripten.src.pb), [WASI SDK](/wasi-sdk.src.pb) and [Binaryen](/binaryen.src.pb) exist but are not required. Neither Python protocol regeneration nor GPU/WebGL is needed for this build/smoke. |
| JavaScript/client | Node 26.6.0, pnpm 12.16.1 and the frozen dev dependency graph for this package build. The installed page is served as static assets, with no `node_modules` or Node server required. | [mise-languages](/mise-languages.etc.pb), [mise-pnpm](/mise-pnpm.etc.pb), and [pnpm.opt](/pnpm.opt.pb) cover tool delivery; their defaults do not promise these exact versions. Node is needed for the optional private npm CLI/SDK use. Bun is for the separate web demo and upstream Chromium E2E driver, not for this build or smoke. |
| App/Xwayland | One Wayland client; the smoke compiles the Zig `shm` fixture and uses no system Wayland client libraries, D-Bus or desktop services. | Real apps bring their own dependencies; `foot` and Weston are in `WORKSTATION_WAYLAND` in [the package catalog](/vars/pkgs.yaml). For X11 only, use Xwayland and [xwayland-satellite](/xwayland-satellite.src.pb); the catalog already lists Xwayland. GTK/real applications may need a private session bus. None of these are reasons to install them for the compositor build. |
| Tests | Zig native tests; Node/TypeScript for JS tests and typecheck. The browser proof additionally needs Debian Chromium, `bwrap`, `unshare` (`util-linux`), `ip` (`iproute2`), and working unprivileged namespaces. | `util-linux` and `iproute2` are already cataloged. [Chrome packaging](/chrome.repo.pb) and [Playwright](/playwright-mcp.src.pb) are adjacent, not substitutes for the exact Debian Chromium executable and namespace permissions used by this check. Browser/sandbox availability is a smoke prerequisite, not a deployment dependency. Firefox, the full upstream E2E matrix, real apps, X11, and GPU/device tests were not run. |

### Optional toolchain provisioning with mise

The playbook continues to accept the exact tools directly on `PATH`; mise is
not required by the relay or by the playbook. The [mise calibration](/design/pithings-wland/mise-calibration0.gpt61t.md)
verified that the existing `MISE_VERSIONS` lane downloads all three pins into
an empty scratch store and that `mise exec` selects them with auto-install
disabled. A fresh HOME and XDG directories alone do not stop mise from reading
ancestor configuration. The calibration used `MISE_CEILING_PATHS` and disabled
mise system-package provisioning.

To opt in, add these values to the scratch Ansible profile before rendering:

```yaml
MISE_VERSIONS: {zig: '0.16.0', node: '26.6.0', pnpm: '12.16.1'}
TOOL_VERSIONS_LINK_BYPASS: true
```

Use the same `clean` environment as above, with only the system directories
on `PATH` (including an existing `mise`), and add `MISE_CEILING_PATHS="$root"`
and `MISE_SYSTEM_DEPS=ignore` to the `env -i` command. After rendering:

```bash
clean "$deploy/bin/build-mise.sh"
clean env MISE_AUTO_INSTALL=0 MISE_EXEC_AUTO_INSTALL=0 \
  mise -C "$deploy" exec -- "$deploy/bin/build.sh"
clean "$deploy/bin/install.sh"
```

The first command writes the deployment's `mise.toml` and provisions its tools
in the scratch XDG store without linking a pin into the source checkout. The
install orchestrator also invokes the provisioner; with the tools already
present this was an up-to-date check. For the browser smoke, set `node_bin` to
the `bin` directory of Node 26.6.0 in that store.

## Verified on 2026-11-24

On Debian forky/sid x86-64: Ansible core 2.22.0b2 syntax check and local render
passed (`ok=105`, `changed=13`, `failed=0`). The generated build and install
scripts exited zero. `wlandr --version` reported `0.1.0`; `readelf -d` found no
dynamic section. The installed native relay SHA-256 was
`936da8ace9a2dfaf8d13e328934f24fde26077afa39aa8524ebea6eccb1d5047` and Wasm
SHA-256 was `186448027504ffa14a914ecf0c6701cbdbfdb5d1fd98c147462c46d892bcb2ca`.
The Zig suite passed **243/243**; typecheck passed and the four selected Node
test files passed **101/101**. The installed private Node CLI printed help
without starting anything. Cross-compiled release binaries were inspected,
not run on arm64.

Headless Chromium 155.0.8059.79 loaded the installed Wasm with
`application/wasm` and painted the `simple-shm` window at 250×250 over the
isolated loopback connection. Canvas samples changed from `[12,36,243,255]`
to `[21,63,234,255]`, in agreement with the upstream fixture's animated pattern.
The relay log shows the engine, app connection, and shipped buffer frames. D-Bus
connection errors in Chromium are expected: neither bus exists in the sandbox.
Local evidence is under `~/.cache/opencode/tmp/pithings-wland.UzP0Sv/`:
`render.log`, `build.log`, `install.log`, `zig-test.log`, `typecheck.log`,
`node-test.log`, `e2e.log`, and `smoke.h7LTAe/{relay.log,chromium.log,simple-shm.png}`.

An independent replay used `git archive` to bind the harness to commit
`b78d9b5e` and reused the verified installed bundle. The first replay of the
original harness hit its five-second Chromium startup deadline. After allowing
15 seconds for the first DevTools response only, the archived harness passed
with both namespace isolation and the overall deadline unchanged. Replay
evidence, including the archived file hashes and screenshot, is under
`~/.cache/opencode/tmp/pithings-wland-replay.tpXN4E/`.

The optional mise path also passed a fresh Ansible render (`107` OK, no
failures), source build, and install in a new prefix seeded with a copy of the
calibrated tool store. The exact-version gates passed and the installed relay
and Wasm matched both the build outputs and the direct-PATH build above. The
isolated Chromium smoke passed on retry; the first attempt timed out waiting
for the initial DevTools response, even with the longer startup deadline. See
`~/.cache/opencode/tmp/pithings-wland-mise.Def6Qy/` for `render.log`,
`provision.log`, `build.log`, `install.log`, `e2e.log`, and `e2e-retry.log`.

## Next slices

No missing build dependency needs a new Compfuzor playbook. Repeat the
isolated smoke on Linux arm64 before claiming verified runtime support for
the second architecture shipped in `dist/`. If repeatable upgrades become a
requirement, verify revision-bound staged bundles before replacing installs
in place.
