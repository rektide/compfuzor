---
type: Research
title: Following a contribution into the user's Zim
description: A filesystem trace of the two installed Zsh loaders, ordered fragments and generated init files on the discovery host.
resource: /packages/cozimer/design/discovery/user-zim0.gpt62a.md
status: draft
generated: { by: "model:openai/gpt-6.2-astra", at: 2026-11-24 }
sources:
  - { resource: "opencode://ses_df478c7eeffep24nts5T57eC0U", title: "Follow the consumer from startup files through projected fragments and generated init" }
  - { resource: "file:///home/rektide/.zshenv", title: "Installed early loader" }
  - { resource: "file:///home/rektide/.zshrc", title: "Installed interactive loader" }
  - { resource: "file:///home/rektide/.config/zsh/zimenv", title: "Assembled early declarations with source markers" }
  - { resource: "file:///home/rektide/.config/zsh/zimrc", title: "Assembled interactive declarations with source markers" }
  - { resource: "file:///home/rektide/.cache/zim/init.zsh", title: "Generated interactive init; inspected source and fpath references as text" }
  - { resource: "file:///home/rektide/.cache/zim-env/init.zsh", title: "Generated early init" }
  - { resource: "file:///home/rektide/.config/opencode/opencode.json", title: "Observed member names and disabled flags in the local MCP client file; no values from headers, env, URLs or launch commands copied" }
  - { resource: "file:///home/rektide/.config/mcp/mcp_servers.json", title: "Second configuration file with overlapping names but a different object shape" }
---

# Following a contribution into the user's Zim

**If I open a normal interactive Zsh here, where does `bright` come from?** The installed interactive loader selects `~/.config/zsh/zimrc` by default. Its `55-bright.conf` block names the user's import symlink; that link goes to the `bright-main` deployment's `active` fragment. The block declares a local `zmodule`, and the generated init has a `source` line for that module. This is strong evidence about the configured startup path. It doesn't tell us whether someone called `bright`.

## Start at the loader

These are observations from the operator's home during discovery. Read startup blocks, import directory entries, `readlink`, marked blocks and the generated init as data; no interactive shell probe or rebuild was requested. There are two separate selections:

| Context | Managed block here | Default assembled config → generated init | Overrides recognized by that block |
| --- | --- | --- | --- |
| early (`zimenv`) | `~/.zshenv:7–27` | `~/.config/zsh/zimenv` → `~/.cache/zim-env/init.zsh` | `ZIM_ENV_CONFIG`, `ZIM_ENV_HOME` (local to the early loader) |
| interactive (`zimrc`) | `~/.zshrc:312–335` | `~/.config/zsh/zimrc` → `~/.cache/zim/init.zsh` | `ZIM_CONFIG_FILE`, `ZIM_HOME` |

Both blocks normalize two instance-config path spellings back to the user default. Both consult the strict `init.zsh -nt config` comparison before calling the installed controller. `COMPFUZOR_EMERGENCY=1` skips the normal early lane and takes the interactive emergency-module branch. A different startup file, override or old shell can yield a different result. `~/.config/zsh/zimfw.conf` is also present, but links to the **instance** zimrc, not the interactive loader's selected user config. Counting every file resembling a zimrc would give the wrong answer.

## What is in the configured lanes?

| Default lane | User `*.conf` | User `*.conf.disabled` | Assembled source blocks | Literal `zmodule` lines |
| --- | ---: | ---: | ---: | ---: |
| `zimrc` | 46 | 30 | 46 | 45 |
| `zimenv` | 2 | 0 | 2 | 2 |

All 78 directory entries counted here were symlinks. The 48 marked block bodies matched the corresponding imports after dropping trailing newlines; both init files were newer than the assembled files. These are **fragment and occurrence counts**, not counts of distinct providers, capabilities, loaded modules or live services. The timestamps describe the loader's test, not whether every input is fresh.

Examples a browser should let the reader follow:

| Entry | Inspectable evidence | Interpretation |
| --- | --- | --- |
| `bright` | `zimrc.d/55-bright.conf` → `~/.local/opt/bright-main/etc/zim/zimrc/active/55-bright.conf` → real file under `~/.config/bright-main/zim/`; `zimrc:54–59`; `~/.cache/zim/init.zsh:15` | A user-local provider, imported, assembled and named by the startup plan. The marked fragment describes what the function does. |
| `android-sdk-main` | `zimenv.d/10-android-sdk-env.conf` → `/etc/opt/android-sdk-main/etc/zim/zimenv/active/…`; early `init.zsh:6`. Separately, `zimrc.d/90-android-sdk-path.conf`; interactive `init.zsh:44`. | Same provider, two different contributions to two lanes. A single provider-wide “on” hides the distinction. |
| `term-preserver-git` (`tper`) | `zimrc.d/55-tper.conf` → `/opt/term-preserver-git/etc/zim/zimrc/active/55-tper.conf`; `zimrc:102–107`; `/opt/term-preserver-git/repo/shell/zsh/functions` in interactive `init.zsh:5` | The cache evidence is an **`fpath` entry**, not a `source` line. It makes completions available; it doesn't show a terminal session was opened. |
| `opencode-git-env` | Both `54-opencode-git-env.conf` and `55-opencode-git-env.conf` contribute a declaration; interactive `init.zsh:13–14` names the same file twice. | Keep both ordered occurrences. Deduplicating by module name silently changes the answer. |
| `55-opencode-service.conf` | Link to an instance `active` file; `zimrc:92–96` is a comment-only block saying the legacy wrapper was removed. | Imported and assembled, but **no module declaration**. An `active` directory entry is not proof of a shell capability. |
| `40-agnoster.conf.disabled` | Listed in `zimrc.d`, links to a disabled instance fragment, no corresponding user assembly block. | Visible choice; not in this assembled lane. |

`/etc/opt`, `/opt`, `/usr/local/src` and `~/.local/opt` all appear in written import targets here. Store both the written path and resolved target: one explains the installation, the other permits a reliable file-to-file join. An unresolved or unreadable link is itself a finding. `~/.zshenv` also has an `ssh-agent-main` projection **outside** the Zim loader; a Compfuzor-managed startup-file block needn't be a Zim contribution.

## A consumer file can tell a different story

Two local JSON files illustrate why MCP status needs a **named consumer and scope**. `~/.config/mcp/mcp_servers.json` contains two entries under `mcpServers`, `codanna-mcp` and `context7`. Both names also occur under `mcp.servers` in `~/.config/opencode/opencode.json`, each with `disabled: true` there. The latter file has 25 entries: 24 explicitly disabled, one with the flag absent. A reader can report exactly those facts without displaying commands, URLs, headers or environment values. Absence of the flag is a different observation from explicit `false`.

This inspects two files, not the final merged configuration of all projects, a live client connection, or a tool-call history. Matching server names across files is a lead; it does not identify the originating deployment by itself. Keep “how would I use this?” (documentation) apart from “has this client used it?” (an attributed observation).

## Repeat a narrow trace

```sh
readlink ~/.config/zsh/zimrc.d/55-bright.conf
realpath ~/.config/zsh/zimrc.d/55-bright.conf
rg -n '^# source: .*/55-bright\.conf$|^zmodule .*/zim-modules/bright$' ~/.config/zsh/zimrc
rg -n '^source .*zim-modules/bright/init\.zsh' ~/.cache/zim/init.zsh
```

For the completion example, look for `term-preserver-git/repo/shell/zsh/functions` in the generated `fpath` instead. The assembled block and the cache can disagree; expose each witness with its own path and line. Only a separately scoped observation from the relevant shell or client could answer questions about actual execution.
