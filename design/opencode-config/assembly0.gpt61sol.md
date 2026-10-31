---
type: DesignProposal
title: Separate OpenCode outputs through one complete CONFIG
description: A proved one-definition design with independently selectable server and CLI recipes, canonical staging, native receiver assembly, and explicit copy/link application.
resource: /design/opencode-config/assembly0.gpt61sol.md
status: proposal
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-10-31}
sources:
  - resource: opencode://ses_e6c5c8084ffeb4AhKyAQWK8gMi
    title: tidy-planet — independent source inspection and isolated assembly/action rehearsals; revise toward one complete definition after parent direction, with exact reuse seams and limitations
  - resource: /doc/config/README.md
    title: Configuration subsystem and distinction from config-prefixed compositor leaves
  - resource: /doc/config/definitions.md
    title: Complete definitions, selected specs, and remote delivery
  - resource: /doc/config/consumer-toolkit.md
    title: Contexts, selected recipes, portable placement, and publication
  - resource: /doc/actions/README.md
    title: Audience families, context binding, and typed admission
  - resource: /library/filter_plugins/config_definitions.py
    title: Definition packaging and canonical build envelopes
  - resource: /library/filter_plugins/config_context_compile.py
    title: Canonical contexts and generated per-definition operations
  - resource: /library/filter_plugins/action_contexts.py
    title: One context per audience, not one per action
  - resource: /library/filter_plugins/action_audiences.py
    title: Grouping and independent public action versus domain operation fields
  - resource: /library/filter_plugins/config_compile.py
    title: Current strict JSON input transformations and processors
  - resource: /library/filter_plugins/cfmerge.py
    title: Name-keyed BINS merge behavior
  - resource: /tasks/compfuzor/sub_config.tasks
    title: Definition compilation and audience policy transport
  - resource: /tasks/compfuzor/gen_config.tasks
    title: Shared artifact synthesis
  - resource: /tasks/compfuzor/bins_link.tasks
    title: Explicit dest requirement for authored bin links
  - resource: /files/config/assembly.ts
    title: Assembly is a complete selected-output mutation
  - resource: /files/config/publication.ts
    title: Publication copies canonical outputs, not arbitrary contexts
  - resource: /files/config/install.ts
    title: Install assembly versus whole-output publication
  - resource: /files/config/runtime.ts
    title: Typed receiver admission and canonical rejection
  - resource: /files/config-processor.sh
    title: Recursive objects, whole named object slots, and ordered array placement
  - resource: /files/config-run.sh
    title: Sole candidate validation and assembly commit/rollback boundary
  - resource: /files/actions/operations.ts
    title: Domain preparation and existing explicit spec override behavior
  - resource: /files/links/delivery.ts
    title: Atomic per-file publication and physical-entry alias protection
  - resource: /tests/integration/config_definitions.test.py
    title: Reused isolated generation fixture
  - resource: /tests/integration/config_graph.test.py
    title: Existing strict JSON and placement regression examples
  - resource: /opencode.src.pb
    title: Existing config inputs, directory-link assumptions, and instance routing
  - resource: https://opencode.ai/v2/docs/config
    title: Native V2 server configuration and environment references
  - resource: https://opencode.ai/v2/docs/cli/config
    title: Separate global cli.json and native valid-edit reload
  - resource: https://opencode.ai/v2/docs/cli/keybinds
    title: Literal dotted V2 command IDs and binding value forms
  - resource: https://opencode.ai/v2/docs/permissions
    title: Ordered rules with last-match precedence
  - resource: https://opencode.ai/v2/docs/build/plugins
    title: Server plugins may expose TUI components without duplicate CLI registration
  - resource: https://opencode.ai/v2/docs/cli/plugins
    title: Ordered CLI-only plugin directives
---

# Recommendation after the interface comparison

Use **one complete `CONFIG_DEFINITIONS.opencode` definition with two recipes**:
`server` → `opencode.json`, `cli` → `cli.json`. The user asked for separately
selectable assembles, not necessarily separate definition identities. Existing
recipe selection already provides the separation, with less composition friction
and an optional shared assembly transaction.

Use a `live` user context **only on the primary instance**. Secondary instances
remain canonical-only, retaining their existing explicit `OPENCODE_CONFIG_DIR`
routing. Do not let multiple server instances publish the account-global CLI
configuration. Parent owns playbook integration and the final interface choice.

Preserve two explicit workflows rather than giving “assemble” a misleading
prepare-only meaning:

| Operation | Exact effect |
|---|---|
| Canonical assembly | Assemble/validate a staged deployment file; leave live user config alone. |
| Native user assembly | Assemble/validate directly into the selected live file; `--check`/`--stdout` are non-writing alternatives. |
| Publication / deliberate apply | Copy or link a canonical whole output into the selected live file, without reassembly. |

This requires **no new assembly engine or context model**. Prefer whole-file copy
for native/TUI-writable config. Never replace or link the entire existing
`~/.config/opencode` directory. No live changes were made for this design.

The initial two-definition exploration was checkpointed before this revision.
No other authors' same-wave design documents were read.

# Why one definition is the better fit

[Complete definitions](/doc/config/definitions.md) are useful when recipes really
have independent owners, defaults, contexts and lifecycle. They are not required
for independent output selection.

The actual compiler emits one typed CONFIG operation **per definition**, and
groups them all as subsystem `config`. Thus with two definitions:

```text
assemble-config.mjs server
  -> server definition: selects server
  -> CLI definition: rejects unknown recipe server during admission
```

The action compositor does not route positional recipe selectors to whichever
definition recognizes them. Distinct per-definition action families require
additional authored grouping/bindings. Two definitions can work, but that is
unnecessary work when both files belong to the same primary user configuration.

With one definition, `assemble-config.mjs server`, `assemble-config.mjs cli`, or
both names reach one operation. Selecting both recipes shares CONFIG's existing
candidate validation/commit boundary. It does not make server and CLI one native
configuration file or require applying both together.

## Context and action constraints to keep explicit

- `action_contexts: {user: live}` binds that audience to `live` for **all**
  generated CONFIG actions. There is no per-action stage/live context matrix.
- Canonical is deliberately not a typed receiver audience. A modern user action
  cannot be redirected to canonical with `--context canonical`.
- [Assembly](/files/config/assembly.ts) already commits its selected output.
  Calling it “prepare” and then publishing the same output again is wrong.
- [Publication](/files/config/publication.ts) reads the recipe's **canonical**
  output and targets the selected context. It cannot publish an arbitrary
  noncanonical staging context's output.
- [Install](/files/config/install.ts) with `assemble` seeds context inputs and
  assembles at that context's destination. With `copy`/`link`, it publishes the
  canonical whole output. It is not a separate acceptance engine.

# Supported declaration shape

This is an illustrative primary-instance declaration using only existing fields.
Canonical files remain at `ETC/opencode.json` and `ETC/cli.json`, which also keeps
the secondary server's existing config-directory routing coherent. The parent
must ensure the chosen material/source ownership is writable by the intended
assembly actor; a user action does not grant permission to write root-owned ETC.

```yaml
CONFIG_DEFAULT: opencode
CONFIG_DEFINITIONS:
  opencode:
    context: live
    install_owner: opencode-config
    configs:
      opencode.json:
        name: server
        processor: json-deep-merge
        validate: 'jq -e ''type == "object"'' "$CONFIG_CANDIDATE" >/dev/null'
        inputs:
          - file: server/schema.json
          - {glob: server/settings.d/*.json, name: server-settings}
          - glob: server/plugins.d/*.json
            name: server-plugins
            place: {at: plugins, as: array}
          - glob: server/permissions.d/*.json
            name: server-permissions
            place: {at: permissions, as: array}
          - glob: server/mcp.d/*.json
            name: mcp
            remote: true
            place: {at: mcp.servers, as: object}
      cli.json:
        name: cli
        processor: json-deep-merge
        validate: 'jq -e ''type == "object"'' "$CONFIG_CANDIDATE" >/dev/null'
        inputs:
          - file: cli/schema.json
          - {glob: cli/settings.d/*.json, name: cli-settings}
          - file: cli/keybinds.json
          - glob: cli/plugins.d/*.json
            name: cli-plugins
            place: {at: plugins, as: array}
    contexts:
      live:
        scope: user
        root: config
        subpath: opencode
        install: copy
        configs:
          server:
            output: opencode.json
            inputs:
              0: "{{ ETC }}/server/schema.json"
              server-settings: "{{ ETC }}/server/settings.d"
              server-plugins: "{{ ETC }}/server/plugins.d"
              server-permissions: "{{ ETC }}/server/permissions.d"
              mcp: "{{ ETC }}/server/mcp.d"
          cli:
            output: cli.json
            inputs:
              0: "{{ ETC }}/cli/schema.json"
              cli-settings: "{{ ETC }}/cli/settings.d"
              2: "{{ ETC }}/cli/keybinds.json"
              cli-plugins: "{{ ETC }}/cli/plugins.d"
```

Enable the existing `ACTION_AUDIENCES` policy appropriate to the **whole**
playbook. System provisioning can remain system-scoped while the config receiver
is user-only. There is exactly one user context here, so automatic inference
works; an explicit `action_contexts` map adds no value. `install_owner` suppresses
generic CONFIG install composition, keeping native application deliberate. It
does not prohibit explicit low-level install commands or suppress assemble/publish.

For secondaries, set this definition's `contexts: {}` and omit the primary-only
apply alias described below. The compiler chooses `canonical` as default when
there are no receiver contexts, emits no typed receiver operation contributions,
and retains canonical build/status/direct CONFIG commands. The parent may omit
the unused CLI recipe from secondaries as well; a second CLI receiver must not
be invented merely to make a modern action appear.

Absolute live input bindings are intentional: live assembly reads canonical
facets, not a second projected `.d` hierarchy in user config. Do not synchronize
those inputs onto themselves. `root: config` resolves runtime HOME/XDG config,
and only the native aggregate files are written below `opencode/`.

The validator above checks a JSON object, not the upstream V2 schema. Keep syntax
checks and native application compatibility distinct.

# Operator interfaces: modern direct assembly and staged apply

## Already generated: native assembly

```sh
# These write exactly the selected live native file(s).
bin/assemble-config.mjs server
bin/assemble-config.mjs cli
bin/assemble-config.mjs server cli

# These do not write live output.
bin/assemble-config.mjs --check cli
bin/assemble-config.mjs --stdout cli
```

With multiple selected recipes `--stdout` fails; it is exactly one byte stream,
not a multi-output protocol. Native assembly is a deliberate direct-apply option,
not an implicit stage before publication. It is particularly useful for check,
preview and repair when the canonical facets are already authoritative.

## Already supported: stage, review, then copy

```sh
# Stage either aggregate independently, or both in one assembly transaction.
bin/config-assemble.sh --definition opencode --context canonical server
bin/config-assemble.sh --definition opencode --context canonical cli
bin/config-assemble.sh --definition opencode --context canonical server cli

# Review the staged candidate or compare it with its canonical output.
bin/config-assemble.sh --definition opencode --context canonical --stdout cli
bin/config-assemble.sh --definition opencode --context canonical --check server

# Deliberately copy only the chosen canonical output into user config.
bin/publish-config.mjs --strategy copy cli
bin/publish-config.mjs --strategy copy server
```

`publish-config.mjs` is already the modern audience-family spelling. Its
low-level equivalent is
`config-publish.sh --definition opencode --context live --strategy copy cli`.
If the user wants stage-only **assemble-*** names as well, add tiny fixed
canonical assembly BINS leaves with explicit user scope and physical deployment
rooting. That is optional playbook composition; it must not redefine the existing
native `assemble-config.mjs` as non-writing.

## Existing lower-level seam: explicit `apply-config.mjs`

If `apply` is the desired acceptance vocabulary, one primary-only alias can
contribute the existing typed `publish` operation to an `apply` family:

```yaml
BINS:
  - name: config-live-publish.sh
    dest: config-live-publish.sh
    link: config/command.mjs
    force: true
    compose: false
    basedir: false
    action_operations:
      - action: apply
        subsystem: config
        audiences:
          user:
            kind: domain
            domain: config
            operation: publish
            context: live
            envelope: bin/config-live-publish.sh
            spec: etc/config/opencode/spec.json
```

```sh
bin/apply-config.mjs --strategy copy cli
bin/apply-config.mjs --strategy copy server
bin/apply-config.mjs --strategy link server   # explicit whole-file alternative
```

This is supported **lower-level BINS metadata**, not a new high-level definition
field. The public action and CONFIG operation are independent fields today.
`dest` must be explicit for this authored link; `bins_link.tasks` otherwise derives
the destination from the link basename. `force: true` permits a forward-declared
bin symlink on a fresh render; it is not a live-config overwrite gate. Rehearsal
verified these details with the existing runtime.

Do not add a CONFIG `apply` verb, another publisher, or per-action context maps.
If this low-level metadata is considered too exposed, retain the already-generated
`publish-config.mjs` interface rather than growing a framework solely for naming.

### Limits that matter

- Typed admission rejects canonical/wrong-audience contexts, and freezes selected
  receivers. **It does not strictly pin the descriptor's CONFIG spec**: current
  preparation prepends `--spec`, but a repeated explicit `--spec` can select
  another same-audience spec. This was reproduced. Do not promise that a focused
  family name is an unoverrideable definition boundary. Exact pinning, if wanted,
  needs a narrow adapter assertion/option restriction, not a new assembler.
- Publication does not rerun validators, rebuild, snapshot canonical bytes, or
  check a previously accepted hash. Human review followed by explicit apply is
  a workflow, not a durable receipt. Avoid concurrent stage changes during it.
- Whole-file copy replaces that file's native edits. It does not merge them.
  File delivery is atomic per entry; publication across files is sequential,
  not CONFIG assembly's shared rollback transaction.
- Bare `assemble.mjs`/`apply.mjs` can include other declared playbook work. Use
  the focused `*-config.mjs` family and selected recipe names for this interface.

# Editable strict-JSON facets

Give sources clear ownership. Ordinary object settings may recursively merge;
input order is authored order, then `LC_ALL=C` filename order **within each glob**.
Render-owned default facets must not repeatedly overwrite manually owned facets.
Seed/adopt personal files deliberately with preserve-existing semantics. Every
selected glob directory must exist even if empty.

Keep native schema metadata separate:

```json
{"$schema":"https://opencode.ai/config.json"}
```

```json
{"$schema":"https://opencode.ai/v2/cli.json"}
```

The server schema URL is editor metadata, not the source used to infer V2 shapes.
Every selected input is strict JSON. JSONC/JSON5 remains deferred under
`compfuzor-config-json-family`; JSON block-in-file is a different future capability.

## Bindings: literal V2 IDs and atomic values

Use one authoritative `cli/keybinds.json` facet initially:

```json
{
  "keybinds": {
    "session.tab.previous": "ctrl+h",
    "session.tab.next": "ctrl+l",
    "app.exit": ["ctrl+c", "ctrl+d"],
    "prompt.paste": {"key":"ctrl+v","preventDefault":false},
    "help.show": false
  },
  "leader": {"timeout":1500}
}
```

`session.tab.next` is one literal object key, not a nested path. A binding value
is atomic: string, alternatives array, object, `false`, or `"none"`. Replacing an
object must not retain stale `event`, `fallthrough` or `preventDefault` fields.

With one exclusive binding facet and no `keybinds` in ordinary settings/defaults,
the current merge does not combine two binding values. This is atomicity by
**exclusive ownership**, not a generic merge feature. `jq *` would recursively
merge overlapping object-valued bindings. Do not offer layered overlapping
keybinding facets under that behavior.

If layered binding facets are required now, the smallest clean extension is
explicit shallow map-entry placement, for example the **proposed, unsupported**
`place: {at: keybinds, as: entries}`. Each raw source map would assign literal
command IDs with whole JSON values replacing predecessors. Extend the current
compiler/placement branch only; no OpenCode-specific executor is needed.
Current `as: object` is insufficient: its filename supplies one slot and its
source must be an object, excluding scalar/array/false bindings. Recommended
initial choice: one native binding facet; add the small entry-placement feature
only if multiple overlapping facets are actually selected.

## Arrays: explicit ordered placement

Plugin facets contain raw arrays and use `place: {at: plugins, as: array}`.
Permission facets contain raw rule arrays and use
`place: {at: permissions, as: array}`. This already appends elements in declared
input/filename order. Do not wrap these files in `{"plugins":...}`, merge by
array index, or silently deduplicate entries.

Permissions use V2 ordered rules with last-match precedence. CLI plugin directives
are processed in order too. Preserve complete object-form plugin options. Server
plugins that expose TUI parts do not need duplicate CLI registration. Ship no
default auth-plugin entries. Reserve these keys to their facets rather than
repeating them in ordinary recursive object settings.

## MCPs: existing whole slots, neighboring changes

Use raw portable records only, placed at `mcp.servers.<filename stem>`. Existing
`as: object` assignment replaces the entire named record, so local-to-remote
replacement cannot retain old command fields. Exclude stale `etc_d` and
pre-wrapped MCP globs and adapter wrappers from the new input walk.

The neighboring commissioned implementation owns this addition:

```yaml
# Adopt after that implementation lands/review; not the inspected baseline.
initial: disabled
envsubst: {reference: '{env:%s}'}
```

That work owns OpenCode-only initial-disabled opt-in, state-preserving updates,
and portable `${VAR}` → native `{env:VAR}` reference adaptation. Other clients
remain initially active. Filename membership remains CONFIG's enablement state;
do not add a second lease/state model. Producer modernization owns portable
named collections and Context7/legacy producers. Enabling/rebuilding staged MCP
input is not live application when the operator uses copy publication.

# Native/manual edit adoption, not a preservation fiction

Prefer copying the aggregate: it leaves `cli.json` a regular native-writable
file, and valid edits reload in a running TUI. A later copy or direct assembly
still overwrites it. Preserve intent through deliberate adoption:

1. Inventory native files/overrides and current directory representation; retain
   a backup and migration evidence. Do not make a live file both input and output.
2. Adopt ordinary settings into personal facets, arrays into their ordered raw
   arrays, and CLI bindings into the authoritative binding facet. Preserve
   unrelated fields; do not reset native settings to playbook defaults.
3. Assemble staging and review differences before copying. After later TUI/manual
   edits, adopt the new values back into facets before another apply, or leave
   that recipe native-owned and do not apply it. Server and CLI remain separately
   selectable without having separate definition identities.

An existing whole-directory symlink is a deliberate migration prerequisite.
Convert it to a real directory while preserving agents, plugins, skills, secrets
and unrelated files. Stock publication guards exact physical-entry aliases but
does not forbid every symlinked parent directory. If modern apply promises to
refuse that legacy layout, add a small local precondition plus regression; do
not claim the publisher already enforces it. Reconcile an existing
`opencode.jsonc` explicitly; do not delete it or guess precedence when adding
`opencode.json`. Convert JSONC sources deliberately outside this deferred parser.

Do not restart services/clients as an assembly/publication side effect. Native
CLI reload is distinct from the server's existing operator-owned lifecycle.
Secondary instances keep their canonical explicit routing and do not acquire a
primary user receiver. No automatic pruning, directory migration or native JSON
editing capability is introduced here.

# Decision and handoff

| Choice | Assessment |
|---|---|
| **One definition, two recipes; primary live context; secondary canonical-only** | Recommended. Selected recipes already provide separate outputs; native modern assembly, staging and publication all reuse current code. |
| Two definitions with distinct authored action families | Works and was initially rehearsed, but requires extra grouping to avoid selector fanout; use only if independent ownership/lifecycle is actually wanted. |
| Generated live assembly described as stage-only | Incorrect: assembly already commits at the receiver. |
| New per-action audience/context map or staging framework | Unnecessary and currently unsupported; publication still reads canonical output. |

**Already supported:** recipe selection, joint assembly transaction, canonical
build/staging, primary user context, canonical-only secondaries, native modern
check/stdout/assembly, copy/link publication, and lower-level publish-as-apply
binding. No core change is required for these.

**Parent work:** playbook declarations and ownership, facet seeding/adoption,
primary-only receiver/alias, explicit directory migration policy, native routing
preservation, docs, and permanent integration coverage. Parent decides whether
`publish-config.mjs` is sufficient or `apply-config.mjs` is worth the one alias.

**Conditional changes only:** atomic entry placement if layered bindings are
selected; stricter spec pinning if a focused action must forbid explicit spec
overrides; local legacy-directory-link refusal if that is an interface promise.
JSON-family parsing, JSON block-in-file, automatic cleanup and acceptance receipts
remain separate work.

## Verification receipt

Ignored probes under `.test-agent/opencode-config-assembly/` reused the real
[complete-definition fixture](/tests/integration/config_definitions.test.py).
All managed effects targeted disposable directories under `/tmp/opencode`.

The final **one-definition** rehearsal generated real Ansible artifacts and used
the existing runtime to prove selected native `server` assembly leaves CLI absent,
CLI `--stdout` does not install it, canonical CLI assembly remains separate from
live config, typed `apply-config.mjs --strategy copy cli` publishes just that
output, and typed canonical receiver override fails. Controller compilation also
proved the context-free secondary defaults to canonical and contributes no typed
receiver actions. A separate same-audience alternate-spec test reproduced the
explicit `--spec` override limitation. The probe passed.

The earlier two-definition rehearsal proved separately grouped canonical assemble
leaves and typed publication work, but did not remove their grouping overhead.
It exposed the forward-link `force` requirement; the single-definition alias
rehearsal additionally exposed the explicit `dest` requirement. Both are reflected
above. No native OpenCode schema validation or live compatibility is claimed.

Permanent tests should cover personal-facet preservation, selected/both recipe
assembly, corrupt JSON retaining prior outputs, literal/atomic binding values,
exact array order/duplicates, primary-only live receivers, secondary routing,
fresh bin-link creation, and native-directory contents surviving per-file copy.
Add neighboring MCP state/reference regressions after integrating their actual
interface. These extend the existing
[recipe contract](/doc/config/consumer-toolkit.md#actions-and-recipe-selection),
[portable placement](/doc/config/consumer-toolkit.md#portable-json-inputs), and
[action domain binding](/doc/actions/README.md#domain-bindings), not a rival
OpenCode configuration framework.
