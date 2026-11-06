# Configuration deployment log

## 2026-11-06

### Zim render-only projection — repository verification only

Upstream block-in-file now provides `--render-input` through the same preparation
function as ordinary installation, with exact stdout and no target effects.
Compfuzor captures it directly, syntax-checks the bytes through `zsh -n` stdin,
and joins both channel preflights before either loader can change. The projection
temporary directory, managed-block install/readback, and cleanup are gone.
Installation still reads the original template with the same exact envsubst
allow-list/environment; status compares render output to `--read`. Literal paths,
runtime dollar expressions, channel policies and paired failure behavior remain.

Verification: upstream's 82 new render CLI cases pass; its full suite passes
532 tests with four workers and a 30-second per-test allowance (the unrestricted
run hit five-second process-load timeouts). Upstream check/build and both built
entrypoint byte/error/side-effect probes pass. Compfuzor's 10 Zim tests, runtime
build, Zim context compiler, 96 fragment assertions, owned-file formatting/lint,
typecheck, registry lint and remaining check scripts pass; `zim.opt.pb` passes
syntax-check. Full `pnpm check` stops on formatting in unchanged
`runtime/registry/README.md`, left outside this change.
The independent real-Ansible registry-preflight test also passes, including
missing-donor/parent diagnostics, explicit skips, canonical assembly ordering,
parent creation and fresh copy-strategy installation.

The full isolated `zim_consumer.test.py` lifecycle reaches its existing
`source_loader` assertion (lines 226/553), then fails: it deletes `init.zsh` and
expects startup to rebuild it. The promoted template already forbids startup
rebuilds. A focused replay using **pre-change `49880141` templates** confirms
old managed-block projection and render-only output are identical for both
channels, and both warn about the missing cache without creating it or sourcing
the controller. This is a stale fixture expectation, not a new rendering
difference; no startup policy was reverted and no unrelated fixture migration
was included. Replays and logs are under `.test-agent/zim-substitution/`.

Adoption requires the upstream implementation (prepared package/CLI version
**1.3.0**) before the rebuilt Compfuzor runtime is deployed. No package was
published, repository pushed, live playbook rerendered, deployment changed, or
live startup file/cache touched. Tests use disposable repository scratch roots.
See the [simplification account](/doc/config/simplification.md#1-delete-the-custom-zim-substitution-engine)
and [upstream contract](file:///home/rektide/src/block-in-file/doc/render-input.md).
Ticket: upstream `bif-render-input`.
Session: [cosmic-rocket](opencode://ses_e509da877ffeYq3fM5EX3ClEXo).

### Gen2 promotion: ordinary `mise.opt.pb`/`zim.opt.pb` own the verified behavior

The ordinary-name promotion landed in source. `zim.opt.pb` keeps its named
CONFIG_DEFINITIONS `zim` integration and gains the live-verified gen2
activation: `RUNTIME_FLOW_EXECUTION`, no-startup-rebuild loaders (repair hint
now names the focused `bin/install-zim.sh`), projected startup under
`${XDG_CONFIG_HOME}/zsh/startup`, canonical caches and registry, ZDOTDIR-aware
dotfile wiring via new env-selector suffix composition, `wire_remove`
migration for the numbered deployment's blocks, user-bin at phase 25, and the
established npm-completion/insert-tab settings. `mise.opt.pb` gains
`RUNTIME_FLOW_EXECUTION`, the missing-mise guard, the appended fresh-shell
reporter, and the phase-10 `mise-config` contribution selecting one canonical
root (`${XDG_CONFIG_HOME:-$HOME/.config}/mise`) with explicit `MISE_CONFIG_DIR`
winning everywhere; `MISE2_*` variables and the forced-root maintenance
clobber are gone. The numbered playbooks, the `files/zim2` symlink, and
`files/mise2` are retired; contributors (mise-pnpm, atuin, protonge, mkosi,
user-test) point at the ordinary playbooks and canonical roots, with the
provisioning package set renamed `ZIM2_HOST` → `ZIM_HOST_PREREQS`. Live
deployment rerenders and migrations remain parent-owned; see
[the cutover record](/doc/config/gen2-cutover.md).

## 2026-11-05

### Zim substitution delegated to block-in-file — repository verification only

Both Zim host variants now use ordinary `$COMPFUZOR_ZIM_TEMPLATE_*`
placeholders and upstream single-pass envsubst with an exact allow-list of
supplied, Zsh-quoted values. The custom token parser, token-count rules,
replacement loop, and template-newline normalization are gone. Install and
status share the upstream projection arguments/environment; temporary projection
and Zsh syntax checking finish for both channels before either loader changes.
Installation reads the template directly, avoiding stdin line normalization.
Status only reads the live loaders; projection scratch is cleaned on failure too.

Eight real block-in-file/Zsh tests pass across the actual `zim` and `zim2`
templates, covering literal special-character paths, runtime overrides, emergency
and legacy handling, anonymous zimenv cleanup, newline-byte agreement, read-only
status, and missing/malformed-template preflight. Both playbook syntax checks,
the Zim context compiler test, runtime build, scoped test lint/format checks, and
the full `pnpm check` pass. Zim fragment tests pass all 96 assertions. The full
`python tests/integration/zim_consumer.test.py` run also passes, covering real
Ansible rendering, packaged runtime installation, user and explicit system
contexts, producer imports, registry preflight, and direct/aggregate status.
Its initial two-minute command allowance expired; the rerun completed with a
longer allowance. The committed multicall runtime was rebuilt.

No live startup files, caches, or `/opt` deployments were changed. Deployment
must rerender templates and runtime together; there is no old-token fallback.
See the [completed plan item](/doc/config/simplification.md#1-delete-the-custom-zim-substitution-engine).
Session: [crisp-comet](opencode://ses_e53aca82fffevaNEXyE5i6VBwu).

## 2026-11-01

### mcp-cli receiver publication transitioned link to copy

The mcp-cli-git receiver `~/.config/mcp/mcp_servers.json` had been a symlink
into the deployment's canonical output. After a fresh modernized render of
`mcp-cli.src.pb` and a put/assemble of the fresh Context7 producer record,
`config-publish.sh --strategy copy` replaced the symlink with a real copied
file, byte-identical to the canonical assembly; `config-assemble.sh --check`
exits 0 for both the user and canonical contexts, so receiver and canonical
output are byte-stable against reassembly. Pre-modernization inputs (the
`etc/mcp/` wrapped fragments, the intermediate assembly and spec) were
archived under the deployment's `var/archive/` with a manifest rather than
deleted; the live `mcp-portable/codanna-mcp.json` registration and the
build-time `.tool-versions` pin were kept in place.

## 2026-10-21

### Scriptable fresh-account fixture in user-test.etc.pb

The zimtest rehearsal hand sequences are now a checked-in fixture:
`user-test.etc.pb` renders `zimtest-setup.ts` (Node `parse-args` bin, defaults
from the playbook's `zimtest_*` vars, `ZIMTEST_*` env + CLI overrides) beside
its factory bins. One command takes a band account through factory, target-
owned source staging, clean-environment zim2/mise2 renders as the target,
generated installers, unavailable-module disables, a mise end-to-end tool
proof, and the account probe. `zimtest_account.py` gained `--opencode
auto|on|off` detection, `--mise-tool`, and an always-on user-bin PATH-ordering
assertion, so zim+mise-only accounts verify cleanly. First live run: zimtest3
(UID 61191) fully green — `just` via shims noninteractively and via installs
interactively, `mise use -g` writing to the isolated mise2 config root. The
earlier python provisioner was retired in favor of the playbook bin.

## 2026-10-19 (evening)

### Quiet off-state for list targets

A list target whose drop-ins are all gone (or disabled) now goes fully
quiet: the key line is untouched and its attribution marker is removed,
instead of writing an empty `contributed=` marker. Previously merged
entries still stay (the removal hole is unchanged). This is the manual
"off" flow: strip the entry from the output, disable the drop-in
(`*.disabled`), and assembly converges with nothing to say. Exercised
by turning Filelight's /mnt skip back off by hand.

## 2026-10-19 (later)

### Multi-target ini-upsert

One recipe can now maintain several keys of the same INI output:
`targets: {key: {separator, flags}}` replaces the single `key` sugar
(which still compiles into it). Routed recipes (more than one target)
resolve each drop-in through its input glob's directory basename naming
the target; the compiler rejects unroutable inputs, and each key gets
its own attribution marker and list/value semantics. `filelight.etc.pb`
now also sets `scanAcrossMounts=true` — safe with `/mnt` on the skip
list — beside the skipList union.

## 2026-10-19

### ini-upsert processor

New built-in processor for foreign INI files: merges declared drop-in entries
into one existing key instead of rebuilding the file. With `separator` the key
is a list (existing entries are preserved, declared entries are appended,
order-stable); without it the key takes the reduced value (last drop-in wins).
The key's bracket suffix form (`skipList[$e]`) is preserved on rewrite and used
from `flags` when creating a missing key. Each assembly records an attribution
marker above the key (`# compfuzor ini-upsert [group]/key contributed=...`)
tracking the current declarations; removal is a known hole, not inferred from
disappearing drop-ins. `config/ini.ts` deploys alongside `config/env.py`
(selective, self-contained TypeScript run by node with parseArgs;
contributes nodejs). First consumer: `filelight.etc.pb` upserting the
Filelight skipList.

## 2026-10-07

### Advertised native registry cutover — isolated repository verification only

Keybinding producers now advertise exact owned manifests and deliver one admitted
offer batch to registered consumer descriptions. Hosts keep profiles, late patches,
accepted membership and native outputs under their existing ownership. Passive
registration is separate from native activation; invocation-only `--force-enable`
does not change saved disables, defeat masks or enable consumer-owned groups.

The generated first-install seam includes explicit prospective owned descriptions
and one public provider/consumer policy pair. Older fixture entry assumptions were
migrated while retaining native chord, copy/link/edit, empty membership, adoption,
rollback and typed-action acceptance. Native source suites that previously exceeded
an outer 120-second limit completed when given an adequate limit. Maintained
[producer](/doc/config/keybinding-producers.md),
[consumer](/doc/config/keybinding-consumers.md) and
[action](/doc/actions/README.md) guides and playbook-generated READMEs now describe
the actual registry interface. See the
[registry guide](/runtime/registry/README.md) for policy/selection schemas.
Exact scoped checks, correction history and saved stages are in the
[cutover completion checkpoint](/design/registry-discovery/implementation3.gpt61s.md).

All native verification used disposable HOME/XDG/explicit SYSTEM policy roots,
with service commands stubbed or never executed. This is **not a live deployment**:
no installed registry/configuration was migrated, no service/compositor was
reloaded, and no stale material was automatically pruned. Registry administration,
consumer-driven provider collection, Zim registered-offer consumption, additional
native adapters and changed/canonical/deployed runtime sourcing remain separate work.

## 2026-09-26

### mcp-cli live migration to portable MCP records

`mcp-cli.src.pb` now declares a `mcp-portable` glob input
(`place: {at: mcpServers, as: object, command_args: true, rename:
{environment: env}}`), matching the loader's actual schema in its
`src/config.ts`: `command` must be a string with separate `args`, and the
environment map is named `env` — the deployed config's `environment:` blocks
had been silently ignored all along. No `envsubst` is declared: mcp-cli
substitutes `${VAR}` itself at load time (strict by default), so placeholders
pass through and secrets stay out of the assembled file. Consequence: records
carrying `${VAR}` (for example `github-mcp`) must not be imported unless the
variables exist in the invoking shell — one missing variable fails every
mcp-cli command, because substitution runs over the whole config.

Live sequence on this host: rendered `mcp-cli.src.pb` with package/repo/run/link
bypasses (107 ok), imported
`config-remote.mjs put mcp-portable /etc/opt/codanna-mcp-git/etc/mcp.json
codanna-mcp.json` (assembled output splits `command`/`args` correctly and
replaces the pre-wrapped slot), and healed `~/.config/mcp/mcp_servers.json`
from a stale regular-file copy into the intended symlink. Its `install-user.sh`
previously used `$(pwd)` and inherited an ambient `DIR` from an unrelated
deployment's `env.export`, linking the user config at the wrong deployment; the
playbook now bakes `{{DIR}}` at render time. Verified end to end with
`mcp-cli info codanna-mcp` (real stdio connection through the imported record).

Deliberate migration prune (per procedure below): removed the deployment's
dead pre-migration surface — `bin/mcp-config.sh`, `bin/mcp-disable.sh`,
`bin/mcp-install.ts` (the old adapter installer), and the empty
`etc/mcp-disabled/` — after confirming no references from the new surface and a
clean `bin/status.sh` before and after. `etc/opencode.json` in that deployment
is stale hand-written V1-shaped content; left in place for the operator to
remove deliberately.

## 2026-09-14

### Experimental catalog flow authority

Added opt-in sequential flow execution behind `RUNTIME_FLOW_EXECUTION: true`.
The default catalog remains read-only and ordinary deployments still avoid a
Node dependency unless they already need the runtime. Opted-in deployments add
`compfuzor-flow.sh`, reject catalog-only authority, validate the closed indexed
selection, constrain executable handlers beneath the deployment, use only
descriptor-fixed arguments, stop failed build/install flows, and run/fold all
legacy status reporters.

`zim2.opt.pb` and `mise2.opt.pb` are isolated copies of the production
playbooks with catalog authority enabled. Side-effect-contained renders under
`.test-agent/catalog-flow/` passed with package, repository, download,
generated-bin execution, and systemd activation work bypassed. Zim2 produced
two install and three status invocations. Mise2 exposed a fidelity issue: its
authored `install-user.sh` body owns Mise settings while generated children own
the Bash blocks. Legacy compilation now invokes such an authored aggregate root
once rather than lifting only its children; pure generated roots remain
decomposed. Both deployments materialized catalogs/runtime aliases and passed
safe install/status dry-runs.

Independent validation then hardened the execution boundary: child `DIR` is
always the selected deployment rather than an ambient foreign value; physical
`realpath` containment rejects handlers symlinked outside the deployment;
SIGINT/SIGTERM reach the detached child process group while the runner waits;
validated internal symlinks still execute through their lexical alias so
multicall `$0` dispatch survives; and code-unit filename comparison replaces
locale-dependent sorting. Zim2 now
uses isolated config selectors, subpath, loader root, caches, and registry;
Mise2 uses isolated Bash files, Zsh startup root, and Mise configuration root.

Isolated execution tests prove lexical order, dry-run behavior, mutation
success, status drift continuation, exit-2 not-applicable handling, foreign-DIR
replacement, physical containment, signal propagation, and refusal when catalog
authority is disabled. The single Vite+ artifact is now 139.17 kB (32.68 kB
gzip). No production or live `/opt` deployment was changed.

### Attributed read-only flow catalog

Repository generation now resolves authoritative deployment identity from
`NAME`, records exact or ambiguous playbook-source evidence, and preserves a
common `contributors[]` reference through BINS, status, and LINKS synthesis.
Native status records have stable IDs; legacy status shorthand receives a
visible `legacy:` identity. Generated compositors retain the contributor union
of their leaves, and compatible duplicate LINKS records union attribution
without weakening relationship conflict checks.

Every deployment compiles safe contributor/action/resource inventory and one
`01-99` indexed file per observed build/install/status invocation under
`etc/compfuzor-runtime`. Existing shell compositors remain authoritative; the
catalog is explicitly read-only. Deployments already carrying the omnibus
runtime expose `compfuzor-catalog.sh`; other deployments emit data without
gaining a Node dependency. Compiled membership is closed against stale files,
while the site layer supports placement-only shadowing and tombstones.

Independent review found and drove correction of catalog materialization,
closed-set selection, cross-flow tombstones, strict array/argument decoding,
filesystem layout override preservation, artifact-derived LINKS attribution,
compositor contributor propagation, and status-ID validation. Focused CONFIG,
Zim, LINKS, systemd, status, tool-version, compiler, catalog, build, lint, and
type checks passed after correction.

CONFIG compilation now also emits its final internal command model directly.
The old emit-then-`_internalize_config_bins()` translation, per-recipe wrappers,
and toggle wrappers are gone. Fixed `config-inputs.sh` preserves explicit
canonical enable/disable administration without restoring wrapper generation.

The Vite+ artifact remains one executable and is now 133.97 kB (31.60 kB gzip)
with catalog inspection included. This entry records repository generation and
tests only; no live `/opt` deployment was rerendered or pruned.

## 2026-09-13

### Omnibus runtime build boundary

The repository build now emits one checked-in executable,
`build/runtime/compfuzor-runtime.mjs`, instead of four bundles with duplicated
CONFIG and delivery code. CONFIG, config-remote, LINKS, and Zim implementations
remain domain-grouped; a minimal root dispatcher selects them through the stable
deployed aliases. Independently complete subsystems contribute identical
artifact records, and the existing name-keyed BINS merge leaves one regular
runtime file in a composed deployment.

The dispatcher preserves CONFIG's `$0` contract by inspecting the lexical
symlink chain before resolving the shared artifact. Fixed actions, chained
context aliases, and arbitrary aliases carrying explicit `--action`/`--context`
therefore still reach CONFIG. Native TypeScript checking now enforces isolated
declarations with explicit exported annotations.

This entry records the repository and integration-test cutover, not a claim that
the live `/opt/zim-main` deployment has already been rerendered.

### Deliberate migration prune

After the Vite+ cutover and clean direct status, the human explicitly requested
pruning. This was a one-time, enumerated migration operation—not automatic
reconciliation behavior.

Removed from the live Zim deployment:

- all 22 inert `.ts` files superseded by the four `.mjs` bundles;
- old `config.sh`, processor/toggle, per-recipe config/status, enable/disable,
  `install-user.sh`, and `zimfw-channel.sh` wrappers;
- the old `bin/processors/` directory;
- legacy `/etc/opt/zim-main/{zim,zim-disabled,zimfw}` fragment trees,
  `zimfw.conf`, and `zim.zsh`;
- two leaked `.config-candidate.*` transaction files;
- the empty `/usr/local/src/zim-main/True` artifact;
- the stale canonical and user links for the removed
  `rektide/zim-systemd-envvar` module.

Removed from Mise only the previously inventoried obsolete dotted-name install
wrappers, disabled systemd installer/helper files, and stale
`mise-user-env.service`. Current `install-user.sh`, Bash blocks, and status tools
remain.

`install-zim.sh` was rerun after removing the stale module so the user assembly,
loaders, and caches reflect the current donor roster. Direct CONFIG assembly,
CONFIG status, Zim activation status, and Mise block status passed. The first
unqualified aggregate Zim status stalled in the unrelated apt-lane reporter;
rerunning with `COMPFUZOR_APTLANE_BYPASS=1` passed, as did Mise aggregate status.

Final deployed source-language counts:

```text
/opt/zim-main/bin:  0 .ts, 0 .py
/opt/mise-main/bin: 0 .ts, 0 .py
```

Exact deletion logs were retained for this session at
`/home/rektide/tmp-opencode/config-prune-20260913.log` and
`/home/rektide/tmp-opencode/config-prune-data-20260913.log`.

### Vite+ packaged runtime cutover

Built the four controller-side deployment inputs with `pnpm build` (Vite+
`vp pack`) and rerendered Zim with the same local, no-package/no-repository
command used below. The render completed with `changed=5`, `failed=0`; it did
not invoke pnpm, npm, apt, downloads, or repository work. The new live runtime
is:

```text
/opt/zim-main/bin/config/command.mjs
/opt/zim-main/bin/config-remote.mjs
/opt/zim-main/bin/links/links.mjs
/opt/zim-main/bin/links.mjs -> /opt/zim-main/bin/links/links.mjs
/opt/zim-main/bin/zim/install.mjs
```

All four files are executable and byte-for-byte match their checked-in
`build/runtime` inputs. The six fixed CONFIG action names now link to
`config/command.mjs`. No Python file is present under `/opt/zim-main/bin`;
Python filter/lookup plugins remained on the Ansible controller.

An initial direct `install-zim.sh` run exposed a package-bootstrap side effect:
`pnpm init` had added a pnpm-only `devEngines.packageManager` constraint, while
the existing block helper invokes npm. npm rejected that constraint and the Zim
installer exited 2 while replacing startup blocks. The generated constraint
was removed with `pnpm pkg delete devEngines`; a clean Vite+ rebuild and a second
`install-zim.sh` run completed and restored both loaders and caches.

Final live checks all exited 0: `config-assemble.sh --check`,
`config-status.sh`, a temporary `config-user-status.sh` symlink (proving manual
`$0` alias inference), `links.mjs status --scope user -q`, `status-zim.sh`, and
aggregate `status.sh`. Both direct and aliased CONFIG status returned 72 rows;
`config-remote.mjs list` returned the two Zim remote targets. Zim cache, loader,
and registry status were all `ok`.

Mise was also rerendered because LINKS is shared. It completed with `changed=0`,
`failed=0`: that deployment does not currently materialize the LINKS manager.
Direct Mise Bash status and aggregate status both exited 0, and its bin tree
contains no `.ts` or `.py` files.

At cutover time, Compfuzor's no-prune policy left these pre-cutover TypeScript
files as inert live residue. They were removed later by the explicit
[migration prune](#deliberate-migration-prune):

```text
/opt/zim-main/bin/config-remote.ts
/opt/zim-main/bin/config/{assembly,cli,command,context,file-state,input-state,inputs,install,invocation,publication,report,status}.ts
/opt/zim-main/bin/links.ts
/opt/zim-main/bin/links/{cli,delivery,links,manifest,operations}.ts
/opt/zim-main/bin/zim/{activation,cli,install}.ts
```

Focused verification covered a clean Vite+ build (including output-directory
cleaning), Vite+ format/lint/type checking, CONFIG command/context/remote and
transaction tests, LINKS delivery/manager/v1/v2/systemd tests, Zim
consumer/donor/demo tests, MCP remote integration, Mise blocks, BINS
composition, and Zim/Mise syntax checks. Vite+ reported four pre-existing
unused-import warnings and no errors.

Deployed the fixed CONFIG command runtime and Zim v2 adapter to `zim-main`, then
materialized Mise's maintained Bash activation blocks. The invoking user was
`rektide`; no system context or donor-admin command was used.

### Preconditions and rendering

`sudo -n true` exited 1, so no sudo path was used. `/opt/zim-main`,
`/etc/opt/zim-main`, `/opt/mise-main`, and `/etc/opt/mise-main` were already
writable by the invoking user. Both playbooks passed syntax checks:

```bash
ansible-playbook zim.opt.pb --syntax-check
ansible-playbook mise.opt.pb --syntax-check
```

The live renders used the required local connector and suppressed package,
repository, download, and automatic bin execution work while retaining
filesystem, config, and bin materialization:

```bash
ansible-playbook -i 'localhost,' -c local zim.opt.pb \
  -e PKGS_BYPASS=True -e APT_BYPASS=True \
  -e REPO_BYPASS=True -e GIT_BYPASS=True \
  -e GET_URLS_BYPASS=True -e BINS_RUN_BYPASS=True

ansible-playbook -i 'localhost,' -c local mise.opt.pb \
  -e PKGS_BYPASS=True -e APT_BYPASS=True \
  -e REPO_BYPASS=True -e GIT_BYPASS=True \
  -e GET_URLS_BYPASS=True -e BINS_RUN_BYPASS=True
```

Zim completed with `failed=0` (`changed=7`); Mise completed with `failed=0`
(`changed=3`). No apt, download, repository, or systemd thunk ran.

### Zim activation

`/opt/zim-main/bin/install.sh --help` reported the ordered children
`install-apt.sh` and `install-zim.sh`. The ordinary aggregate install was then
run with only its unrelated package lane bypassed:

```bash
COMPFUZOR_APTLANE_BYPASS=1 /opt/zim-main/bin/install.sh
```

It seeded 68 consumer input links, assembled `zimrc` and `zimenv`, installed the
isolated `zim-main-zimrc` and `zim-main-zimenv` startup blocks, built both
caches, and linked the registry. Existing startup content remained around the
managed blocks.

Post-install checks:

| Command | Exit/result |
|---|---|
| `/opt/zim-main/bin/config-assemble.sh --check` | 0 |
| `/opt/zim-main/bin/config-assemble.sh --list` | `zimenv`, `zimrc` |
| `/opt/zim-main/bin/config-assemble.sh --stdout zimenv` | 0; 316 bytes; SHA-256 `ced5560b6a084dfcb3db20d474394aa12631fe761261508f63f244a2a0c2a08a` |
| `/opt/zim-main/bin/config-status.sh` | 0 |
| `/opt/zim-main/bin/status-zim.sh` | 0; both loaders and caches `ok` |
| `/opt/zim-main/bin/status.sh` | 0 |

The JSON CONFIG status contained 72 rows: 2 `ready`, 70 `ok`; representations
were 2 assembly outputs and 68 input links. Physical examples:

```text
file  /home/rektide/.config/zsh/zimrc
file  /home/rektide/.config/zsh/zimenv
link  /home/rektide/.config/zsh/zimfw.conf -> /etc/opt/zim-main/zimrc
link  /home/rektide/.config/zsh/zimrc.d/20-environment.conf -> /etc/opt/zim-main/zimrc.d/20-environment.conf
link  /home/rektide/.config/zsh/zimenv.d/20-zim-mise.conf -> /etc/opt/zim-main/zimenv.d/20-zim-mise.conf
```

All six fixed CONFIG files are symlinks to
`/opt/zim-main/bin/config/command.ts`. Both config and Zim specs are version 2,
default to `user`, and expose the declared `canonical,user` and `user` context
sets respectively.

Two concurrent immediate post-install probes transiently observed command
lookup failures (`readlink` missing and `/usr/bin/env` reporting `node: Not a
directory`) while new shells initialized the just-built Zim/Mise environment.
A clean-shell trace showed a valid PATH, ten consecutive fixed-command launches
succeeded, and the final sequential status checks above remained clean. No
persistent drift or malformed activation file was found.

### Mise activation

`/opt/mise-main/bin/install-user.sh --help` reported only
`install-bash-user.sh`; no systemd child was composed. Running:

```bash
/opt/mise-main/bin/install-user.sh
```

applied the `mise-main` managed blocks to `/home/rektide/.bashrc` and
`/home/rektide/.bash_profile` and retained surrounding text. Both direct
`status-mise-bash.sh` and aggregate `status.sh` exited 0. The disabled systemd
environment bridge was not re-enabled or invoked.

### Migration residue observed before the explicit prune

Compfuzor did not prune these legacy files during rendering. They were recorded
for operator review and subsequently removed by the explicit
[migration prune](#deliberate-migration-prune):

```text
/opt/zim-main/bin/config.sh
/opt/zim-main/bin/config-processor.sh
/opt/zim-main/bin/config-toggle.sh
/opt/zim-main/bin/config-zimenv.sh
/opt/zim-main/bin/config-zimrc.sh
/opt/zim-main/bin/status-config.sh
/opt/zim-main/bin/status-config-zimenv.sh
/opt/zim-main/bin/status-config-zimrc.sh
/opt/zim-main/bin/disable.sh
/opt/zim-main/bin/enable.sh
/opt/zim-main/bin/install-user.sh
/opt/zim-main/bin/zimfw-channel.sh
/opt/zim-main/bin/processors/{block-in-file,concat,json-deep-merge}
/opt/mise-main/bin/install-bash.user.sh
/opt/mise-main/bin/install.user.sh
/opt/mise-main/bin/install-service-mise-user-env-user.sh
/opt/mise-main/bin/install-systemd-user.sh
/opt/mise-main/bin/install-unit.sh
/etc/opt/mise-main/mise-user-env.service
```

The Mise service/unit artifacts were residue only: the current compositor did
not reference them. The rendering operation made no prune decision; the later
manual migration did.
