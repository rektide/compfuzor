---
type: Design
title: Environment ownership without conflating session and deployment scope
description: Verified env-layer inventory, persistent environment.d gap, explicit fan-out recommendation, and implemented conservative subsystem.
resource: /design/env-subsystem/draft0.gpt61sol.md
status: draft
created: {at: '2026-11-11', by: 'model:openai/gpt-6.1-sol#high'}
sources:
  - resource: opencode://ses_e3358bd04ffeoq3X4m38JxkxMZ
    title: Stellar-river environment research, subsystem implementation, isolated deployment checks, and legacy semantics review
  - resource: /tasks/compfuzor/vars_base.tasks
    title: Observed XDG user dirs and base-dir fallback chain
  - resource: /tasks/compfuzor/fs_env.tasks
    title: Legacy ENV and list merging and file selection
  - resource: /files/_env
    title: Generic legacy assignment serializer and identity header
  - resource: /files/_helpers/env
    title: envdefault preference and direct-source fallback
  - resource: /tasks/compfuzor/vars_systemd_env.tasks
    title: Existing service-lifecycle publication
  - resource: /tasks/compfuzor/gen_zim.tasks
    title: Explicit ENV projection and shell fragment generation
  - resource: /library/filter_plugins/zim_fragment.py
    title: Shell-phase and non-empty no-stomp implementation
  - resource: /tasks/compfuzor/gen_desktop.tasks
    title: Existing merge_subsys generator pattern
  - resource: /vars/common.yaml
    title: Requested expressions and artifact contribution wiring
  - resource: /doc/config/definitions.md
    title: Existing explicit literal ENV/env.d support, not persistent environment.d
  - resource: /doc/debian-baseline.md
    title: Existing evidence about envdefault override behavior
  - resource: https://github.com/systemd/systemd/blob/54b24a3855de37e5e19235c44acd113eb6ce6830/man/environment.d.xml
    title: Revision-bound upstream format, session inheritance, and bootstrap semantics
  - resource: https://github.com/systemd/systemd/blob/54b24a3855de37e5e19235c44acd113eb6ce6830/man/systemd.environment-generator.xml
    title: Revision-bound startup and reload generator timing
---

# Environment ownership: current ask

The operator wants the *ability* to redefine environment values, especially XDG
base roots, without selecting new values now. The task is to understand who
should own that declaration, implement the missing persistent lane, and avoid
silently changing mature deployment-env behavior. This is a first inquiry plus
an implemented opt-in capability, not approval to activate an XDG relocation.

## Verified inventory

Line references below identify the inspected files; follow the links to their
current homes. Implementation was checkpointed as `c9dd8581`; the inventory
largely describes the preceding code as well.

1. **Observed values:** [`vars_base.tasks`](/tasks/compfuzor/vars_base.tasks),
   lines 19–49 runs `xdg-user-dir` and reads inherited XDG base vars. Lines 61–80
   publish observed facts; base roots prefer explicit Ansible values, then
   non-empty observed environment, then conventional home defaults via `def()`.
   [`def.py`](/library/filter_plugins/def.py), lines 13–26 and 57–93 confirms
   left-to-right selection with `falsy=True`. Real Ansible proof below confirms
   inherited `XDG_DATA_HOME` is retained. Remote plays observe the target task
   environment, not automatically the controller's desktop session.
2. **Deployment files:** [`fs_env.tasks`](/tasks/compfuzor/fs_env.tasks), lines
   12–22 and 24–94 selects env/env.usermode/env.export, exact-name then uppercase
   list lookup, and mapping-over-list composition. Lines 88–93 select a native
   type template before the generic fallback. [`files/_env`](/files/_env),
   lines 2–13 supports true-as-variable-lookup, uppercase names and raw quoted
   assignment emission; lines 33–43 adds identity, priority before ordinary
   values, and `COMPFUZOR_ENVS`. This is not a whole-session declaration.
   [`files/_helpers/env`](/files/_helpers/env), lines 1–11 locates no-stomp in
   optional envdefault consumption, with a direct-source fallback. Raw
   serialization is not itself protected against overwrites or shell execution.
3. **Transient publication:** [`vars_systemd_env.tasks`](/tasks/compfuzor/vars_systemd_env.tasks),
   lines 4–23 and 45–78 injects start/stop commands into a service. User mode
   publishes to both D-Bus activation and the manager; system mode publishes to
   the system manager. Stop unsets, not restores, previous state. This can
   conflict with another publisher of the same variable. It is valuable for
   service-produced endpoints, not a persistent location declaration.
4. **Zsh startup:** [`gen_zim.tasks`](/tasks/compfuzor/gen_zim.tasks), lines
   36–101 selects deployment ENV keys, resolves nested values using the actual
   task templar, synthesizes phase-ordered modules and supports local sources
   and arrays. Lines 142–218 adds explicit user import. [`zim_fragment.py`](/library/filter_plugins/zim_fragment.py),
   lines 15–21 defines phase bands, line 335 defaults to `zimrc`, and lines
   391–422 implements the non-empty-existing-value guard with explicit
   `COMPFUZOR_ENV_OVERWRITE` patterns. Default interactive loading is not all
   login paths or all shells; native `zimenv` is a deliberate separate choice.
5. **Persistent user-service declarations:** no environment.d input or
   generator existed before this change. New `ENVIRONMENT_D` fills that gap.
   Do not confuse it with existing deployment `ENV_CONFIG` / `etc/env.d`:
   [`definitions.md`](/doc/config/definitions.md), lines 139–203 describes that
   implemented literal application-env reducer and serializers; lines 237–261
   separates execution identity, manager publication and explicit ZIM use.

The former gap was more than a missing directory: observed, deployment, shell,
manager and graphical-app environments are different consumers. No existing
declaration reached all of them. Documentation was scattered across subsystem,
CONFIG and baseline material; the new [environment home](/doc/environment/README.md)
joins those accounts without replacing their native meanings.

## Ownership options and recommendation

| Option | Benefit | Limitation |
| --- | --- | --- |
| A. environment.d as the only persistent seat | Native, ordered policy for subsequently started systemd user services; often reaches terminal/graphical apps transitively. | Not SSH or independently started shells; not a universal D-Bus/display-session policy; cannot bootstrap its own config search root. |
| B. ZIM owns shell-side values | Existing ordering, native shell expressions/arrays, every interactive Zsh using the installed host regardless of launch path. | Too late for parent applications/user units; default no-stomp cannot force a different inherited value; not other shells. |
| C. One authored map with explicit outputs | One source of literal intent; consumers remain visibly selected rather than silently enabling global effects. | The outputs have different semantics, activation times, and precedence; arbitrary expressions cannot be translated safely. |

**Recommend C as explicit playbook composition, with A authoritative for
persistent user-service policy and B a selected shell fallback.** The maintained
guide contains a complete mapping-reuse example. Existing `ENV` plus `ZIM_ENV`
already implements the minimal shell fan-out; the new generator does not need a
second shell API. Reusing the same mapping is appropriate for absolute literal
paths, not arbitrary RHS expressions. Do not implicitly project deployment
identity, credentials, shell syntax, or every ENV key into a session-wide layer.

Precedence is deliberately not homogenized:

- environment.d uses native lexical filename order and later assignments win;
  variable references are expanded when systemd reads the files.
- inherited **non-empty** shell values win over ZIM defaults unless the
  operator selects overwrite. Phase order selects which absent-value default
  arrives first; an early module is not a force-override.
- deployment files keep their existing consumption semantics. ENV_CONFIG has
  an explicit literal reducer whose priority wins last. Raw legacy `_env`
  emits priority first and ordinary assignments later: direct sourcing a
  duplicate key therefore differs from first-writer/no-stomp consumption. This
  is an existing inconsistency to address deliberately, not rewritten here.
- an explicit unit Environment/EnvironmentFile or later lifecycle publisher can
  override manager defaults; environment.d is not a runtime enforcement loop.

For XDG specifically, generating a desired map does not retroactively change
facts already read earlier in the same play. Ansible launched from a session
inheriting the new value will observe it on the next invocation; play/task
environment or explicit Ansible values are the alternative. Observed XDG user
dirs remain governed by their separate native declaration/deployment work.

### Native boundaries that matter

Upstream [`environment.d(5)`](https://github.com/systemd/systemd/blob/54b24a3855de37e5e19235c44acd113eb6ce6830/man/environment.d.xml)
lines 48–53 explicitly warns that an absolute inherited `XDG_CONFIG_HOME`
selects the input directory *before* its contents are read. Reassigning it in
the file does not relocate input discovery. Lines 66–101 define supported
variable substitution, escaping and quoting: no command substitution or other
shell language. Lines 153–179 distinguish user-service inheritance, separately
launched shells/SSH, and sessions that query manager exports. Environment.d
changes exported service environments, not the manager process's own settings.

Consequently, “affects all units and graphical launches” needs qualification:
it supplies user-manager defaults, but explicit unit values can differ;
systemd-activated D-Bus services inherit them while a classic dbus-daemon has
its own activation environment. An independent compositor/display session may
not inherit them at all. No blanket graphical-login guarantee is appropriate.

## Implemented shape

- `ENVIRONMENT_D: {"60-name.conf": {env: {KEY: value}}}` uses exact filenames;
  `{state: absent}` is an explicit uninstall tombstone. Named records permit
  native file ordering and lifecycle handling without inventing another general
  ENV universe. The API does not reinterpret ENV/ENV_PRIO.
- [`gen_environment_d.tasks`](/tasks/compfuzor/gen_environment_d.tasks) renders
  nested declarations through `template_value`, validates with
  [`environment_d.py`](/library/filter_plugins/environment_d.py), then merges
  BINS/ETC_FILES/ETC_DIRS via `merge_subsys`. `SUBSYSTEM.environment_d` in
  [`vars/common.yaml`](/vars/common.yaml) declares `requested` and contributions,
  following [`gen_desktop.tasks`](/tasks/compfuzor/gen_desktop.tasks). Compilation
  runs task-side, rather than eagerly evaluating invalid/undefined declarations
  while all subsystem specs materialize. Bypass is `ENVIRONMENT_D_BYPASS`.
- The sole [`compfuzor.includes`](/tasks/compfuzor.includes) edit is a three-line
  import/when/tags stanza immediately after gen_config and before gen_zim, still
  before compile_artifacts/gen_bins and all filesystem tasks. It contributes
  artifacts, not live session effects.
- Native `.conf` files stage under ETC/environment.d. Present values are
  quoted single-line string/integer assignments; invalid names, unsafe paths,
  control characters, unresolved templates and command-substitution spellings
  fail loudly. Native variable expressions are preserved, not reimplemented.
- User-scoped install/uninstall bins participate in the existing action
  compositors, never auto-run, never sudo/reload/import/update D-Bus. They use
  invocation-time XDG config home, with `ENVIRONMENT_D_CONFIG_HOME` as an
  explicit bootstrap override. They neither source deployment ENV nor overwrite
  foreign files/links. Deliberate absent/uninstall touches only exact owned
  symlinks. Dropping input does not prune links or staged files.
- No new ZIM flag or automatic coupling: existing mapping reuse is the clean
  minimum. No existing playbook values or legacy emission behavior changed.

## Verification

Executed locally on 2026-11-11, with systemd 262 (262-1) and the available
Ansible controller:

1. `python tests/filter_plugins/environment_d.test.py` — pass: invalid input,
   quoting, native variables/defaults/references/empty expansion, spaces/quotes/
   backslashes/Unicode, install idempotence, absent/uninstall, foreign-file and
   dangling-link protection, absolute-root validation and bootstrap override.
   Native generator execution used an isolated HOME/config directory and only
   printed results; it did not contact a manager. Native `KEY=""` was observed
   to be ignored, so the empty-value native proof uses `${CF_ENV_HOME:+}`.
2. `python tests/integration/environment_d.test.py` — pass: real task-scoped
   nested rendering, merge_subsys state/bypass and user-only install/uninstall
   composition; separate actual vars_base play retained inherited XDG_DATA_HOME.
3. `python tests/filter_plugins/env_compile.test.py`,
   `python tests/integration/zim_nested_render.test.py`, and
   `python tests/filter_plugins/def.test.py` — pass for the existing literal
   ENV, nested shell projection, and fallback mechanisms.
4. `ansible-playbook -i 'localhost,' -c local environment-d-demo.etc.pb` — full
   framework pass, initially ok=95 changed=8 failed=0; repeat ok=93 changed=0
   failed=0. Only `CF_ENV_DEMO` was staged under
   `.test-agent/environment-d/environment-d-demo`, along with normal generated
   actions/catalog files. All four resulting leaf/compositor shell files pass
   `bash -n`. The rendered leaf installer/uninstaller was also exercised with
   an isolated scratch HOME/XDG_CONFIG_HOME; its inert link was removed there.
   No live `~/.config/environment.d` file was written and no manager reload or
   activation update occurred.

Scratch logs, staging and a README are under `.test-agent/environment-d/`;
tracked tests recreate isolated fixtures. The example remains in the repository
root because current include_defaults/template/role discovery assumes root-level
playbooks; a nested example failed before any relevant generation, not because
the environment.d generator required root-level placement.

## Recommendation-only and coverage boundary

- Picking any new XDG values, installing persistent declarations into a real
  account, config-home bootstrap changes, and relocating existing data.
- Automatic all-layer fan-out, interpreting arbitrary environment.d expressions
  in Zsh, non-Zsh login/PAM policy, direct D-Bus activation synchronization, or
  live refresh of already running programs.
- Replacing raw legacy quoting, changing duplicate/priority semantics, making
  envdefault mandatory, or silently migrating all playbooks to ENV_CONFIG.
  Existing literal ENV_CONFIG is a useful deliberate adoption path, not a new
  parallel implementation to build.
- Generic registry/CONFIG ownership for environment.d, transactional multi-file
  publication, cross-deployment filename-conflict coordination, automated
  pruning, or restoration of values overwritten by lifecycle publishers.

The new environment home links existing subsystem/CONFIG/baseline/trial records
and the design links back. Existing index documents were not edited under this
assignment's new-files-plus-subsystem-wiring constraint; the common subsystem
definition and demo header point readers to the new home.
