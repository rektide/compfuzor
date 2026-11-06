---
type: ImplementationGuide
title: Declared CONFIG file offers and receivers
description: Exact owner-held file and input descriptions through CONFIG generation, with passive registry publication and no inferred delivery.
resource: /doc/config/file-contracts.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-11-06}
sources:
  - resource: opencode://ses_e50b545f2ffeyg1TXcCL6XtVnO
    title: proud-island — implement both sides of the narrowed tmux file declaration contract
  - resource: /library/filter_plugins/config_registry.py
    title: Exact receiver binding and emitted-file ownership compiler
  - resource: /tasks/compfuzor/sub_config.tasks
    title: Shared CONFIG compilation seam before gen_config contribution synthesis
  - resource: /runtime/configs/files/registry.ts
    title: Passive file descriptor domains, distinct from MCP admission
  - resource: /tests/integration/config_registry_files.test.py
    title: Real managers and persistence producers rendered and registered in isolated roots
---

# Declare both sides through CONFIG

Use `CONFIG_RECEIVERS` to describe a receiving CONFIG input and `CONFIG_OFFERS`
to describe exact files already owned by a producer. `sub_config.tasks` compiles
these beside complete [CONFIG definitions](/doc/config/definitions.md);
`gen_config.tasks` contributes the resulting descriptors and passive commands.
Neither compilation nor rendering publishes registry state or delivers inputs.

## Receiving input

Both [Ahiru and TPM](/doc/tmux/README.md) import this shared declaration from
[`vars/tmux-plugins.yaml`](/vars/tmux-plugins.yaml):

```yaml
CONFIG_RECEIVERS:
  "{{NAME}}.plugins.user":
    domain: files
    definition: tmux
    recipe: plugins
    input: plugins
    context: user
    accepts: {contract: compfuzor.tmux.plugins/v1}
```

The compiler requires the exact definition, recipe, named remote input and
noncanonical context; the context must include that recipe. It derives audience
from the context and rejects duplicate receiving inventory bindings. Another
definition or `CONFIG_DEFAULT` cannot redirect this advertisement. Paths and
filename patterns remain in the exact owned spec, not a second authored list.

The generated descriptor is
`etc/configs/files/consumers/<audience>/<id>.json`. It references the deployment's
`etc/config/<definition>/spec.json` and stock `bin/config/run.sh`, with the four
binding names above. `registration: link` describes the existing remote input's
link representation; it does not create that membership or install anything.

## Offered files

The independent [Resurrect producer](/tmux-resurrect.etc.pb) now declares:

```yaml
CONFIG_OFFERS:
  "{{NAME}}.plugins":
    domain: files
    contract: compfuzor.tmux.plugins/v1
    scope: user
    files: [{etc_file: 80-resurrect.conf}]
ETC_FILES:
  - name: 80-resurrect.conf
    content: |
      set -g @plugin 'tmux-plugins/tmux-resurrect'
      # Remaining producer-owned settings stay in the real playbook.
```

[Continuum](/tmux-continuum.etc.pb) references `99-continuum.conf` in the same
way. `etc_file` selects one existing `ETC_FILES` **identity**, using the real
filesystem compiler's destination rules (`dest` before `name` before `src`).
It does not repeat an absolute path or discover deployed files. Ambiguous or
missing identities, line edits and directory copies fail compilation.

A producer already owning CONFIG outputs can instead reference the exact recipe:

```yaml
CONFIG_OFFERS:
  application.settings:
    domain: files
    contract: example.application.settings/v1
    files: [{definition: application, recipe: main}]
```

Only declarations available at this compilation stage can be selected. Arbitrary
paths and globs are not offer references. No dummy receiving CONFIG is needed for
an `ETC_FILES`-only producer. Offered paths derive from the emitted record/output;
the literal destination basename becomes each offered `name`. Duplicate names or
sources fail. The descriptor preserves authored list order without renaming files;
tmux's actual concat order remains its existing filename order (`80` before `99`).

Offers live at `etc/configs/files/providers/<audience>/<id>.json`, with `contract`
and `files: [{name, source: {path}}]`. They reference payloads, never copy them.
`scope` defaults to user; system is explicit. Both sides accept boolean `enabled`
(default true). IDs and filenames must be safe literal stems; contracts use
`<namespaced-name>/v<positive-integer>`.

## Passive registration, separately invoked

Each side gets `bin/register-file-<provider|consumer>-<id>.sh` and
`bin/status-file-<provider|consumer>-<id>.sh`. They use the existing single
bundled runtime and [registry library](/runtime/registry/README.md), not another
tmux generator or executor. Commands are not composed into install or render.

```sh
/manager/bin/register-file-consumer-manager.plugins.user.sh
/producer/bin/register-file-provider-resurrect.plugins.sh
/manager/bin/compfuzor-runtime.mjs registry list \
  --collection config-file-consumers --scope user --json
```

Use the actual deployment `NAME` in command IDs. Collections are
`configs/files/providers.d` and `configs/files/consumers.d`, selected by CLI
names `config-file-providers` and `config-file-consumers`. Registry slots link to
owner-held descriptors, not payload files. Existing status, list, explain,
enable/disable/mask/unmask, explicit roots and audience separation apply.

Optional `CONFIG_REGISTRY_POLICY` packages a complete version-1 paired policy at
`etc/configs/files/policy.json` and binds both sides' passive commands to it. It
uses the same selector grammar and complete `providers`/`consumers` audience pairs
as [MCP policy](/doc/mcp/registry.md#explicit-paired-policy), but selects the file
collections. Missing pairs never fall back into live defaults. Without it, XDG
defaults bind only when the command is invoked. `status` is read-only; `register`
alone publishes a reference. Registry controls change participation, not installed
CONFIG membership or loaded tmux state.

## Deliberate boundary

The file domain validates descriptor structure, not payload syntax, source
existence, operative spec freshness, or safe dispatch. A matching contract is an
owner-authored interface claim, not automatically established compatibility.
Unlike the [MCP domain](/doc/mcp/registry.md), this passive domain has no
transport/reference capabilities, canonical-only admission rule, input batch
execution or `install-offer`. The spec retains the exact canonical/context
inventories, even when those differ; future operative admission must inspect them.

Tmux fragments are trusted executable configuration. Selecting one active manager,
dependency satisfaction, native validation, discovery-driven delivery and any
activation remain separate work. Existing `install-tmux.sh HOST_DEPLOYMENT_DIR`
still explicitly delivers the original file through CONFIG remote put. No fanout,
receiver-driven collection, plugin fetching, reload, automatic prune or live
deployment was added. With an already-installed canonical symlink, that existing
direct delivery still makes new bytes visible immediately.
