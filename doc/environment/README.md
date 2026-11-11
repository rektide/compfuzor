---
type: Reference
title: Environment layers and persistent user-session declarations
description: Choose between observed XDG facts, deployment ENV, shell defaults, lifecycle publication, and environment.d without conflating their scopes.
resource: /doc/environment/README.md
status: active
created: {at: '2026-11-11', by: 'model:openai/gpt-6.1-sol#high'}
sources:
  - resource: opencode://ses_e3358bd04ffeoq3X4m38JxkxMZ
    title: Research the five environment layers, implement opt-in environment.d, and verify isolated generation and installation
  - resource: /tasks/compfuzor/vars_base.tasks
    title: Observed XDG values and inherited-environment fallbacks
  - resource: /tasks/compfuzor/fs_env.tasks
    title: Legacy deployment env files and type-specific template selection
  - resource: /tasks/compfuzor/gen_zim.tasks
    title: Explicit selected-key projection into shell modules
  - resource: /tasks/compfuzor/vars_systemd_env.tasks
    title: Service-lifecycle manager and D-Bus publication
  - resource: /library/filter_plugins/environment_d.py
    title: Implemented declaration validation and deliberately scoped installers
  - resource: /doc/config/definitions.md
    title: Existing opt-in literal application ENV compiler, distinct from environment.d
  - resource: https://github.com/systemd/systemd/blob/54b24a3855de37e5e19235c44acd113eb6ce6830/man/environment.d.xml
    title: Upstream environment.d format, inheritance, and XDG_CONFIG_HOME bootstrap constraint
---

# Environment layers

**Use `ENVIRONMENT_D` for persistent user-service session declarations, not
`SYSTEMD_ENV`.** Nothing here changes any host's XDG values by default. The
[design note](/design/env-subsystem/draft0.gpt61sol.md) explains ownership options,
the evidence, and the remaining gaps.

| Surface | Scope and activation |
| --- | --- |
| Observed `XDG_*` facts | `vars_base.tasks` reads target process environment and `xdg-user-dir` at play time. Reading is not deployment. |
| `ENV` / `ENV_PRIO`, explicit `*_LIST` | Deployment `env`, `env.export`, optional `env.usermode`; bins and unit EnvironmentFile consumers, not a whole login session. |
| `ENV_CONFIG` | Opt-in literal application-env reduction under deployment `etc/env.d`, with explicit projections. This is **not** systemd `environment.d`. |
| `ZIM_ENV` / `ZIM_MODULES` / `ZIM_ARRAYS` | Shell startup fragments, phase ordered. `ZIM_ENV` selects effective deployment ENV keys; the default `zimrc` channel is interactive Zsh only. |
| `SYSTEMD_ENV` | A service publishes manager values on start, clears on stop; user scope also updates D-Bus activation. Transient lifecycle publication, not persistent session policy. |
| `ENVIRONMENT_D` | Stages persistent user-service environment files; explicit user install publishes links. Systemd reads them at manager startup/configuration reload; existing processes are unchanged. |

## Persistent user-service declaration

```yaml
ENVIRONMENT_D:
  60-example.conf:
    env:
      EXAMPLE_DATA: "${HOME}/example-data"
      EXAMPLE_SEARCH: "/opt/example/share:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
  60-old-example.conf:
    state: absent
```

The input maps exact `.conf` basenames to records. `env` must be a mapping of
valid variable names to strings or integers; `state` defaults to `present`.
`absent` records must omit `env`. No boolean-as-lookup, list joining, key
uppercasing, implicit ENV inclusion, or undeclared-file cleanup occurs.

The compiler validates record fields, basenames, variable names, single-line
scalar values, and rejects unresolved Jinja, command substitution, and control
characters. It quotes values for environment.d, preserving native dollar
references. It does not evaluate or fully validate native variable expressions;
systemd owns their expansion. Use numerical filename prefixes to make precedence
clear: later filenames win for repeated keys; within a file declaration order
is retained so later values can refer to earlier ones.

**This is `KEY=value` data, not a shell script.** No `export`, command
substitution, backticks, tilde expansion, or shell commands. Native `$VAR`,
`${VAR}`, `${VAR:-default}`, `${VAR:+alternate}`, and `$$` for a literal dollar
are supported by systemd; quotes do not disable variable expansion. Do not
source a generated `.conf` in a shell. Empty-assignment behavior belongs to the
installed systemd version: in the tested systemd 262 generator, `KEY=""` is
ignored, while `KEY="${HOME:+}"` deliberately produces an empty value.

### Stage, install, remove

Generation contributes `ETC/environment.d/<filename>` with mode `0644` and two
normal user-scope bins:

- `bin/install-environment-d.sh` links declared present files, removes declared
  absent links, and composes into `install-user.sh`.
- `bin/uninstall-environment-d.sh` removes exactly the currently declared links
  and composes into `uninstall-user.sh`.

Neither action auto-runs from the playbook. `ENVIRONMENT_D_BYPASS: true` skips
the subsystem. Both follow the normal runtime disarm convention, including
`COMPFUZOR_ENVIRONMENT_D_BYPASS=1`. They never use sudo or call systemctl/D-Bus.
They refuse to replace/remove regular files or foreign symlinks; ownership here
means an exact symlink to the declared staged path. Rerendering a staged file
updates what its installed symlink exposes at the next generator read. Do not
put secrets in these world-readable fragments.

The default target is `${XDG_CONFIG_HOME:-$HOME/.config}/environment.d`, resolved
for the **invoking account**, not the Ansible controller. Relative config homes
fail. The leaf scripts deliberately do not source deployment `env.export`, which
could itself change `XDG_CONFIG_HOME`. An aggregate/caller may already have done
so; `ENVIRONMENT_D_CONFIG_HOME=/absolute/bootstrap/config` explicitly selects
the directory the manager actually reads.

**Bootstrap caveat:** defining `XDG_CONFIG_HOME` inside environment.d cannot
change where that same generator searches for its input. Install into the config
home available *before* the generator runs, or establish the new search root in
PAM/the manager's initial environment separately. No automatic relocation is
attempted. Keep the bootstrap override stable for install and uninstall.

Deleting a declaration does not remove old live links. Retain a named
`state: absent` record and run install, or run uninstall before deleting it.
Absent does not prune the deployment's old staged file. An empty input generates
no actions and performs no cleanup.

Changes apply on a later manager startup or an operator-chosen reload; the
installer does **not** reload or restart anything. Environment.d supplies the
environment exported to user services, not the manager process's own settings.
Systemd-activated D-Bus services inherit that environment, but a classic
dbus-daemon's independent activation environment or an independently launched
graphical session may not. This is not a universal graphical-login hook.

### One authored map, explicit fan-out

For common **literal, absolute** values, reuse one playbook mapping rather than
adding a second competing owner. Illustrative only, not an activated policy:

```yaml
session_values:
  XDG_DATA_HOME: /home/example/data
ENVIRONMENT_D:
  60-user-locations.conf:
    env: "{{ session_values }}"
ENV: "{{ session_values }}"
ZIM_ENV: "{{ session_values.keys() | list }}"
ZIM_ENV_PHASE: 10
```

Environment.d owns persistent user-service values; the existing ZIM adapter
provides shell defaults for paths such as interactive SSH sessions that do not
inherit the manager's environment. It preserves **non-empty** inherited values
unless `COMPFUZOR_ENV_OVERWRITE` selects the variable (or all). Therefore the
example is not a force-refresh of existing shells or an override of a stale
non-empty SSH value. Defining shell-only arrays or native shell expressions
still belongs to ZIM, not environment.d. For broader-than-interactive Zsh use,
declare a native module's `channel: zimenv` deliberately.

Do not fan arbitrary environment.d expressions into ZIM: their dollar escaping,
quoting, and execution semantics differ. No automatic fan-out, manager import,
or `SYSTEMD_ENV` publication was added. Deployment values are optional consumers,
not an excuse to leak user-session policy into every system service.

## Legacy ENV boundaries

The generic [`files/_env`](/files/_env) emits shell-like assignments, uppercases
names, supports explicit lookup values, and adds deployment identity plus
`COMPFUZOR_ENVS`. It emits priority before ordinary mappings and permits
type-specific replacement templates. **`env.export` itself is not no-stomp or
an inert literal format.** Direct sourcing can overwrite variables and execute
authored shell expansion. Do not rely on it for untrusted values.

The [`env` bin helper](/files/_helpers/env) prefers the separately installed
`envdefault`, retaining its historical direct-source fallback when absent (or
when that command fails). This dependency/override caveat is also recorded in
the [Debian baseline](/doc/debian-baseline.md). The no-stomp convention in
[`gen_bins.tasks`](/tasks/compfuzor/gen_bins.tasks) is not a guarantee about every
legacy emitter; ZIM has its own explicit guard.

For new literal application-env needs, consider the already implemented
[ENV_CONFIG interface](/doc/config/definitions.md#explicit-application-env-under-etcenvd)
and its explicit projections, rather than changing legacy serialization in
place. Its `env-zsh` projection preserves even deliberately empty existing
values, unlike the ZIM env-module non-empty guard. No existing ENV emission
semantics changed in this work.

## Verification and related material

- [Subsystem architecture](/doc/subsys.md): requested/bypass state, contributions,
  and `merge_subsys`; the new generator uses these existing contracts.
- [CONFIG contributor trials](/doc/config/contributor-trials.md): observed
  interactive-only ZIM loading and the explicit overwrite escape hatch.
- [Design and test receipts](/design/env-subsystem/draft0.gpt61sol.md#verification):
  local isolated native parsing, Ansible, and full-framework evidence.
- [`environment-d-demo.etc.pb`](/environment-d-demo.etc.pb): stages only
  `CF_ENV_DEMO` under `.test-agent/environment-d/environment-d-demo`; it does not
  install into the live account. Run from the repository root with the local
  connector described in its header.
