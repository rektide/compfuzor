---
type: Project
title: Cozimer
description: A read-only Rust browser for local Compfuzor offers, registrations and account configuration evidence.
resource: /packages/cozimer/doc/README.md
status: draft
generated: { by: "model:openai/gpt-6.2-astra", at: 2026-11-24 }
updated: { by: "model:openai/gpt-6.2-sol", at: 2026-11-29 }
sources:
  - { resource: "opencode://ses_ddaa23e0bffeQwuFPCOZ1mdeGp", title: "Move Cozimer into Compfuzor and update its build and documentation paths" }
  - { resource: "opencode://ses_de6e566b9ffe4VPZZ92c7wx2M8", title: "Implement and verify the registry and availability commands" }
  - { resource: "opencode://ses_df478c7eeffep24nts5T57eC0U", title: "Build the first user-context reader and join the deployment and consumer research" }
  - { resource: "opencode://ses_df34f1b93fferuUVPPEqI72dyQ", title: "Build and install — deploy cozimer and record the all-kinds scope decision" }
  - { resource: /packages/cozimer/design/discovery/compfuzor0.gpt62sol.md, title: "Producer and registry research" }
  - { resource: /packages/cozimer/design/discovery/user-zim0.gpt62a.md, title: "User context observations" }
---

# Cozimer

**What configuration does Compfuzor offer here, and what has this account selected?** Cozimer distinguishes payloads, offers, registrations and account configuration. It inspects files and links without applying configuration, evaluating shell text or contacting services.

## Build and usage

From the Compfuzor checkout:

```sh
cd packages/cozimer
cargo build --locked
target/debug/cozimer available                    # all four kinds
target/debug/cozimer available --kind mcp --json   # MCP evidence rows
target/debug/cozimer registry                     # both scopes, all seven collections
target/debug/cozimer registry zim/providers.d --scope user
target/debug/cozimer registry --source runtime --json
target/debug/cozimer zim                         # browse the account's two assembled files
target/debug/cozimer zim tper                    # follow the terminal completion contribution
target/debug/cozimer zim --config-dir /opt/zim-main/etc tper
cargo nextest run --locked
cargo clippy --locked --all-targets
```

For a per-user Cargo install, run `cargo install --locked --path .` from the
package directory. For a Compfuzor-managed install, see the
[source playbook](../../../cozimer.src.pb), which builds the same in-tree crate.

`registry` reads the XDG and system roots directly by default. It reports the
effective state, winner and observed slots in precedence order. Pass a safe
relative collection path such as `other/offers.d` to see generic slot topology
without domain validation. `--source runtime` only supports the seven known
collections. It runs Node on the trusted Compfuzor entry selected by absolute
`--runtime PATH`, then `COZIMER_RUNTIME`, then the source entry at
`~/src/compfuzor/files/runtime/compfuzor-runtime.ts` if present. Incomplete
registry results are marked unknown and exit 2.

`available` reports the current effective UID and configuration directory, with
an owner, source playbook (when cataloged) and furthest proof path per row. It
checks the account's `zsh` directory under XDG config home (or `--zim-dir PATH`)
for ordinary and `.disabled` imports that resolve to the offered fragment. It
checks MCP IDs and disabled flags only in OpenCode's `mcp.servers` and mcp-cli's
`mcpServers` files under that config home. Shorthand IDs inferred from deployment
type are leads, not proof of selection. Account selection for keybindings and
config files is unchecked. The view starts from local deployments, not source
repositories. No row establishes what a running process is using.

`zim` is the original assembled-text reader, now an explicit subcommand. The
default directory is `${XDG_CONFIG_HOME:-$HOME/.config}/zsh`; `--config-dir`
chooses another assembly. A filtered lookup follows only absolute source markers
against the current filesystem. The link may have changed since assembly.

## Design and next slices

The strongest reason to start at the user's config: on the discovery host, `tper` is **in the user assembly**, **absent from the Zim host's own assembly**, and **listed by its producer**. All three observations are true.

- [Viewer proposal](../design/viewer/reader0.gpt62a.md) — connect a selected contribution to its provider, then browse available offers and their consumers. Working name: `cozimer`.
- [Sol's generator and deployment map](../design/discovery/compfuzor0.gpt62sol.md) — `ZIM_*`, provider and receiver registration, MCP, and mixed-generation `/opt` examples with pinned Compfuzor source references.
- [User-side trace](../design/discovery/user-zim0.gpt62a.md) — both loaders, symlink and cache evidence, duplicate declarations and a comparison of MCP client files.
- [Scope decision: all kinds, shallow](../design/viewer/scope0.glm54.md) — what Compfuzor's registry holds on this host, the operator's decisions, and the first slice beyond Zim with its handoff.
- [First-slice implementation](../design/viewer/scope0-implementation.gpt62sol.md) — how the commands join evidence, what the host check found, and what remains (native receiver acceptance, drift, and administration).
