---
type: Guide
title: Build Agent54 tools from source
description: User-mode Compfuzor recipes that build Agent54 programs and sites from pinned archive sources without container images.
resource: /doc/agent54/README.md
status: draft
author: openai/gpt-6.2-sol
date: 2026-11-24
sources:
  - resource: "opencode://ses_df44891d2ffepQGgyIa2C4ZewO"
    title: Agent54 archive inventory, source recipes, and native build verification
  - resource: https://github.com/Agent54/compose-server/blob/0549ead759cf8d25659f30a036469d9e35606d0b/Makefile
    title: Compose Server native Go build target
  - resource: https://github.com/Agent54/compose-ui/blob/7bdb126b6d62a69dfbaae499c4e3397c4837f85f/.github/workflows/static-assets.yml
    title: Compose UI locked build and static output
  - resource: https://github.com/Agent54/welcome-to-docker-compose/blob/d6f0a27a99e3b41786f649d5f8f88618e0ff0643/Dockerfile
    title: Welcome site's Node build stage, used here without the container
  - resource: https://github.com/Agent54/xe-appstore/blob/9e225802786180d69e81265224b563f1fa0bd9df/README.md
    title: Catalog layout and the live GitHub loading protocol
  - resource: https://github.com/Agent54/xe-connect/blob/1d5bf501f349b7cf8c4d82d98d8f0c1c0705a8f2/README.md
    title: Xe Connect build and peer trust boundary
---

# Build Agent54 tools from source

These five `.src.pb` recipes prepare independent user-mode build workspaces.
They do not build at render time, run a container, install a Docker plugin, or
start a service. The build helpers use upstream lockfiles or Go module
checksums; dependencies still need their registries or a warm cache.

| Recipe | Native toolchain | Output under `~/src/agent54-<component>-git/` |
| --- | --- | --- |
| [Compose Server](/agent54-compose-server.src.pb) | Go 1.26.3+ | `out/bin/docker-compose` (Agent54's fork, not installed globally) |
| [Compose UI](/agent54-compose-ui.src.pb) | Deno 2.7.x | `repo/build/` (static site plus demo terminal) |
| [Welcome](/agent54-welcome.src.pb) | Node 22 + npm | `repo/build/` (static demo, no Nginx required) |
| [Appstore](/agent54-appstore.src.pb) | Deno 2.7.x | `out/xe-appstore.tar.gz` (validated catalog and icons, not an API) |
| [Xe Connect](/agent54-xe-connect.src.pb) | Rust 1.91+ and a host C toolchain | `out/bin/xe-connect` (standalone CLI, no pairing at build time) |

Compose Server uses the commit behind `v5.1.3-int.29`; Compose UI uses the one
behind `int-48-7bdb126`. These are the launcher's paired pins, but the recipes
compile source rather than download the release binaries. There is no build
dependency between the two. Use the native binary as a standalone command.

## Render from `dl`, then build

If the five repositories are not already in `~/archive/Agent54`:

```sh
dl archive https://github.com/Agent54/{compose-server,compose-ui,welcome-to-docker-compose,xe-appstore,xe-connect}
```

From Compfuzor, using Bash or Zsh:

```sh
mkdir -p ~/.local/opt

(
  set -e
  for component in compose-server compose-ui welcome appstore xe-connect; do
    ansible-playbook -i 'localhost,' -c local "agent54-$component.src.pb"
    "$HOME/src/agent54-$component-git/bin/build.sh"
  done
)
```

The playbooks make separate Git checkouts from the archive, at committed source
pins; they never edit the archive. `AGENT54_ARCHIVE_ROOT` can point to another
archive root containing the five repository directories. An explicitly empty
`AGENT54_ARCHIVE_ROOT` uses GitHub instead. To update, refresh the archive first,
change the recipe's commit, then rerender and rebuild. The helpers reject a
mismatched HEAD or modified tracked files. Untracked build outputs and caches
can remain across builds, so use a fresh workspace for clean verification.
Invoke each recipe in its own Ansible process so Compfuzor's per-host facts
from one render do not carry over into the next.

## Use the built artifacts

Preview the UI and Welcome site in separate terminals:

```sh
python3 -m http.server --bind 127.0.0.1 --directory "$HOME/src/agent54-compose-ui-git/repo/build" 8081
python3 -m http.server --bind 127.0.0.1 --directory "$HOME/src/agent54-welcome-git/repo/build" 8082
```

The UI's demo mode needs no backend. For live container operations, the native
Compose binary still needs a Docker-compatible engine: compiling Compose does
not replace it. Keep the engine socket and Compose API private, and serve only
trusted Compose projects. The appstore tarball is a data snapshot; Darc still
uses the GitHub API unless its catalog loader is changed.

The next source-build lane is Darc's Vite frontend, with IWA signing and
browser installation kept separate. The launcher Workerd gateway, Swift macOS
launcher, SmolVM/libkrun, and agent harnesses are not prerequisites of the five
recipes. This pass does not turn arbitrary catalog apps into native builds.

## Verification on Linux x86-64

All five playbooks rendered into a disposable home and checked out their
declared commits. The native Compose binary parsed the Welcome Compose file
and answered `/_ping` over a private Unix socket without a running engine.
Compose UI passed 123 tests and its type check. Its built home and shell
pages, and the built Welcome page and JavaScript, returned HTTP 200 on
loopback. The Appstore build passed three tests and packaged all 23 catalog
entries. The locked Xe Connect release build produced a CLI that reported
`xe-connect 0.1.0`. These checks did not exercise live UI-to-engine operations
or Xe Connect peer pairing.
