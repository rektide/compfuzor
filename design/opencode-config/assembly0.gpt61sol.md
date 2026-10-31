---
type: DesignProposal
title: Separate staged OpenCode server and CLI assemblies using ordinary CONFIG
description: A proved existing-code composition for independent strict-JSON facets, canonical staging, and deliberate copy/link application without another assembly framework.
resource: /design/opencode-config/assembly0.gpt61sol.md
status: proposal
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-10-31}
sources:
  - resource: opencode://ses_e6c5c8084ffeb4AhKyAQWK8gMi
    title: tidy-planet — independent assembly design, source inspection, isolated two-definition/action rehearsal, and supported-versus-proposed handoff before parent implementation
  - resource: /doc/config/README.md
    title: Current configuration subsystem and distinction from config-prefixed compositor leaves
  - resource: /doc/config/definitions.md
    title: Independent complete definitions, binding envelopes, and remote delivery boundaries
  - resource: /doc/config/consumer-toolkit.md
    title: Contexts, recipe selection, portable JSON placement, and copy/link publication
  - resource: /doc/actions/README.md
    title: Audience families, one context binding per audience, and typed admission
  - resource: /library/filter_plugins/config_definitions.py
    title: Complete-definition packaging, canonical build envelopes, and collisions
  - resource: /library/filter_plugins/config_context_compile.py
    title: Context selectors, reserved canonical context, and generated action contributions
  - resource: /library/filter_plugins/action_audiences.py
    title: Existing independent action-versus-operation descriptors and subsystem families
  - resource: /library/filter_plugins/action_contexts.py
    title: Audience-to-context mapping is not per action
  - resource: /library/filter_plugins/config_compile.py
    title: Existing input transforms, processors, and validation seams
  - resource: /library/filter_plugins/cfmerge.py
    title: Name-keyed BINS merge preserves authored operation annotations
  - resource: /tasks/compfuzor/sub_config.tasks
    title: Definition compilation and global default policy transport
  - resource: /tasks/compfuzor/gen_config.tasks
    title: Shared artifact synthesis, not a second runtime
  - resource: /files/config/assembly.ts
    title: Assembly is already a complete validated output mutation
  - resource: /files/config/publication.ts
    title: Publication reads canonical output and performs whole-file copy or link
  - resource: /files/config/install.ts
    title: Install distinguishes input-seeding assembly from whole-output publication
  - resource: /files/config/runtime.ts
    title: Typed admission freezes receiver selectors and rejects canonical receiver use
  - resource: /files/config-processor.sh
    title: Strict JSON deep merge, atomic named object slots, and ordered array placement
  - resource: /files/config-run.sh
    title: Sole candidate validation and assembly commit/rollback boundary
  - resource: /files/actions/operations.ts
    title: Existing CONFIG operation admission independent of public family verb
  - resource: /files/links/delivery.ts
    title: File publication atomicity and physical-entry alias protection
  - resource: /tests/integration/config_definitions.test.py
    title: Reused isolated generation harness and existing complete-definition evidence
  - resource: /tests/integration/config_graph.test.py
    title: Existing array placement, native MCP slots, and strict input transaction evidence
  - resource: /opencode.src.pb
    title: Current monolithic declaration, legacy fragments, directory link assumptions, and service ownership
  - resource: https://opencode.ai/v2/docs/config
    title: OpenCode V2 server configuration and native environment references
  - resource: https://opencode.ai/v2/docs/cli/config
    title: Separate global cli.json, runtime reload, and binding value forms
  - resource: https://opencode.ai/v2/docs/cli/keybinds
    title: Literal dotted V2 command IDs and current bindings
  - resource: https://opencode.ai/v2/docs/permissions
    title: Ordered V2 permission arrays with last-matching-rule precedence
  - resource: https://opencode.ai/v2/docs/build/plugins
    title: Server plugins can expose TUI components without duplicate CLI registration
  - resource: https://opencode.ai/v2/docs/cli/plugins
    title: CLI-only ordered plugin directives and native local discovery
---

# Recommendation

Use **two complete CONFIG definitions**, `opencode-server` and `opencode-cli`.
Each has one canonical aggregate, treated as a staged file, and one ordinary
`live` user context selecting just its native filename in the existing OpenCode
config directory. Reuse the current worker, processors, spec packaging, action
compositor, and copy/link publication unchanged.

Expose these focused operations:

| Public family | Meaning |
|---|---|
| `assemble-opencode-server.mjs` | Assemble/validate the staged `opencode.json`; never write live config. |
| `assemble-opencode-cli.mjs` | Assemble/validate the staged `cli.json`; never write live config. |
| `apply-opencode-server.mjs --strategy copy` | Deliberately replace only live `opencode.json` with its staged aggregate. |
| `apply-opencode-cli.mjs --strategy copy` | Deliberately replace only live `cli.json` with its staged aggregate. |

`--strategy link` is the explicit per-file alternative, **not the recommended
editable/native-TUI arrangement**. Never replace or symlink the whole
`~/.config/opencode` directory. The parent owns playbook integration, placement,
and any later live migration; this document implements none of those.

This composition was rehearsed with real isolated Ansible generation and the
existing built runtime. The design does not depend on the concurrent MCP work.
No other authors' same-wave design documents were read.

## Why this is reuse, not another framework

- [Complete definitions](/doc/config/definitions.md) already isolate specs,
  recipes, remotes, contexts, outputs, and status while sharing one engine.
- [Assembly](/files/config/assembly.ts) already builds, validates, and commits
  the selected output. Point that output at staging; do not add a second
  candidate/install engine around it.
- [Publication](/files/config/publication.ts) copies or links
  `spec.configs[recipe].output` to the selected context's output. It does not
  read another arbitrary context's output and does not reassemble.
- [Install](/files/config/install.ts) with `assemble` seeds context inputs and
  assembles **at that context's destination**. With `copy`/`link`, it publishes
  the canonical whole output. Neither operation is a new acceptance protocol.
- [Action families](/doc/actions/README.md) aggregate existing complete
  operations. A public `apply` family can already contain a CONFIG `publish`
  operation: public action and domain operation are separate descriptor fields.

The important constraint is real: `action_contexts: {user: live}` binds that
audience to `live` for **all** generated CONFIG actions. There is no supported
`assemble: stage, publish: live` context map. Canonical is deliberately excluded
from typed receiver audiences. Do not invent either feature to solve this case.

# Material and ownership

Choose a user-writable, deployment-owned material root **outside** live config,
using existing placement/ownership primitives. A reasonable playbook default is
under `${XDG_DATA_HOME:-$HOME/.local/share}/compfuzor/config/<NAME>/`; resolve it
to an absolute path during rendering. This is an example material location, not
a new global CONFIG root API. Keep runtime/spec paths in the existing deployment.

```text
<material>/
  server/
    schema.json
    defaults.d/*.json           # render-owned ordinary object defaults
    settings.d/*.json           # manually maintained ordinary object facets
    plugins.d/*.json            # raw ordered arrays
    permissions.d/*.json        # raw ordered rule arrays
    mcp.d/*.json[.disabled]      # portable records; no client wrapper
    assembled/opencode.json    # canonical aggregate, not an editable source
  cli/
    schema.json
    defaults.d/*.json           # no keybinds or plugins here
    settings.d/*.json           # presentation/session/input/etc. objects
    keybinds.json               # one authoritative native keybinds facet now
    plugins.d/*.json            # CLI-only raw ordered plugin arrays
    assembled/cli.json          # canonical aggregate
```

Directories selected by globs must exist, even when empty. Render-owned defaults
may use ordinary `ETC_FILES`; **do not repeatedly template manually owned
facets**. Adopt/seed those deliberately with preserve-existing semantics, or
leave creation to the operator. Re-rendering must not erase a personal facet.
Canonical aggregate refresh is expected; source-facet replacement is not.

Keep the native schemas separate:

```json
{"$schema":"https://opencode.ai/config.json"}
```

```json
{"$schema":"https://opencode.ai/v2/cli.json"}
```

The server schema URL is editor metadata; it was not consulted to infer V2
fields. The V2 guides own the native shapes. JSONC/JSON5 parsing remains deferred
under `compfuzor-config-json-family`: every source below is strict JSON. This
proposal does not add a parser, change suffix discovery, or implement JSON
block-in-file editing.

# Exact existing declaration shape

The following uses only currently implemented CONFIG fields. `<material>` is
represented by the playbook-local absolute variable `OPENCODE_CONFIG_MATERIAL`.
`CONFIG_DEFAULT` controls only the unqualified low-level CONFIG exposure; it
does not make the CLI definition dependent on the server definition.

```yaml
ACTION_AUDIENCES:
  default: user
  available: [user, system]

CONFIG_DEFAULT: opencode-server
CONFIG_DEFINITIONS:
  opencode-server:
    etc: "{{ OPENCODE_CONFIG_MATERIAL }}/server"
    context: live
    install_owner: opencode-config
    audiences: {available: []}
    configs:
      assembled/opencode.json:
        name: server
        processor: json-deep-merge
        validate: 'jq -e ''type == "object"'' "$CONFIG_CANDIDATE" >/dev/null'
        inputs:
          - file: schema.json
          - {glob: defaults.d/*.json, name: defaults}
          - {glob: settings.d/*.json, name: settings}
          - glob: plugins.d/*.json
            name: plugins
            place: {at: plugins, as: array}
          - glob: permissions.d/*.json
            name: permissions
            place: {at: permissions, as: array}
          - glob: mcp.d/*.json
            name: mcp
            remote: true
            place: {at: mcp.servers, as: object}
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
              0: "{{ OPENCODE_CONFIG_MATERIAL }}/server/schema.json"
              defaults: "{{ OPENCODE_CONFIG_MATERIAL }}/server/defaults.d"
              settings: "{{ OPENCODE_CONFIG_MATERIAL }}/server/settings.d"
              plugins: "{{ OPENCODE_CONFIG_MATERIAL }}/server/plugins.d"
              permissions: "{{ OPENCODE_CONFIG_MATERIAL }}/server/permissions.d"
              mcp: "{{ OPENCODE_CONFIG_MATERIAL }}/server/mcp.d"

  opencode-cli:
    etc: "{{ OPENCODE_CONFIG_MATERIAL }}/cli"
    context: live
    install_owner: opencode-config
    audiences: {available: []}
    configs:
      assembled/cli.json:
        name: cli
        processor: json-deep-merge
        validate: 'jq -e ''type == "object"'' "$CONFIG_CANDIDATE" >/dev/null'
        inputs:
          - file: schema.json
          - {glob: defaults.d/*.json, name: defaults}
          - {glob: settings.d/*.json, name: settings}
          - file: keybinds.json
          - glob: plugins.d/*.json
            name: plugins
            place: {at: plugins, as: array}
    contexts:
      live:
        scope: user
        root: config
        subpath: opencode
        install: copy
        configs:
          cli:
            output: cli.json
            inputs:
              0: "{{ OPENCODE_CONFIG_MATERIAL }}/cli/schema.json"
              defaults: "{{ OPENCODE_CONFIG_MATERIAL }}/cli/defaults.d"
              settings: "{{ OPENCODE_CONFIG_MATERIAL }}/cli/settings.d"
              3: "{{ OPENCODE_CONFIG_MATERIAL }}/cli/keybinds.json"
              plugins: "{{ OPENCODE_CONFIG_MATERIAL }}/cli/plugins.d"
```

Why the seemingly deliberate omissions/settings:

- `audiences: {available: []}` suppresses automatic CONFIG action contributions
  **for these definitions only**, not the deployment's other action families.
  Otherwise generated `assemble-config.mjs` would mean live receiver assembly.
- `install_owner: opencode-config` also suppresses generic config installation.
  Explicit apply is not silently folded into a normal install. Low-level
  CONFIG commands remain deliberately available; this is not access control.
- Absolute live input bindings reuse canonical facets for status/evaluation;
  they avoid fabricating another `.d` hierarchy inside live config. They are
  not a request to synchronize inputs onto themselves. Do not run input sync
  against this context; copy/link application publishes only the aggregate.
- The two definitions have distinct canonical outputs and distinct native
  output bindings. Both may have a `live` context without collision.
- The global audience policy must still reflect **all** playbook leaves.
  The example allows system provisioning work, but these config families
  contribute user work only. Do not convert unscoped existing installers into
  supposedly user-safe operations merely by changing the global default.

The object-only validator is intentionally modest: it is not an upstream V2
schema validator. Keep syntax/shape checks distinct from native compatibility.

# Modern names without changing context semantics

## Stage assembly: two tiny ordinary BINS leaves

For each definition, declare an explicitly user-scoped canonical assembly leaf.
The example intentionally takes no arguments; low-level CONFIG already exposes
check/stdout/list without duplicating that parser in a shell wrapper.

```yaml
BINS:
  - name: assemble-opencode-server-stage.sh
    action: assemble
    scope: user
    subsystem: opencode-server
    helpers: false
    deployment_rooted: true
    bypass: false
    basedir: false
    content: |
      test "$#" -eq 0 || {
        echo 'Use config-assemble.sh --definition opencode-server --context canonical for options' >&2
        exit 2
      }
      exec "$DIR/bin/config-assemble.sh" --definition opencode-server --context canonical

  - name: assemble-opencode-cli-stage.sh
    action: assemble
    scope: user
    subsystem: opencode-cli
    helpers: false
    deployment_rooted: true
    bypass: false
    basedir: false
    content: |
      test "$#" -eq 0 || {
        echo 'Use config-assemble.sh --definition opencode-cli --context canonical for options' >&2
        exit 2
      }
      exec "$DIR/bin/config-assemble.sh" --definition opencode-cli --context canonical
```

These are ordinary composition leaves, not typed canonical receiver operations.
Their physical deployment rooting and fixed arguments prevent an inherited
foreign `DIR` or forwarded context option from redirecting their work. The
existing compositor emits `assemble-opencode-{server,cli}[-user].mjs` plus the
overall `assemble[-user].mjs` aggregate. Do not name a leaf after a reserved
generated subsystem compositor.

## Apply: annotate the existing publication envelopes

The following lower-level BINS metadata is already consumed by
[action_audiences.py](/library/filter_plugins/action_audiences.py). It is not a
new `CONFIG_DEFINITIONS` field or a second publishing command implementation.
The ordinary name-keyed generated BINS merge adds the emitted link/descriptor
fields while preserving these authored `action_operations` annotations.

```yaml
  - name: config-opencode-server-publish.sh
    force: true
    action_operations:
      - action: apply
        subsystem: opencode-server
        audiences:
          user:
            kind: domain
            domain: config
            operation: publish
            context: live
            envelope: bin/config-opencode-server-publish.sh
            spec: etc/config/opencode-server/spec.json

  - name: config-opencode-cli-publish.sh
    force: true
    action_operations:
      - action: apply
        subsystem: opencode-cli
        audiences:
          user:
            kind: domain
            domain: config
            operation: publish
            context: live
            envelope: bin/config-opencode-cli-publish.sh
            spec: etc/config/opencode-cli/spec.json
```

`force: true` is necessary in this composition: the authored name may appear
before `config/command.mjs` in fresh link materialization. Without it the isolated
first render failed on the not-yet-created symlink target. It permits declaring
that pending bin link; it is **not** a live-config force/overwrite policy.

This produces focused typed apply families using the existing CONFIG admission
barrier, strategy parsing, receiver freezing and prepared-operation transport.
Canonical receiver misuse and conflicting operation/spec overrides fail rather
than redirecting authored effects. It is a useful existing **lower-level seam**;
if the parent uses it, add a permanent integration regression rather than
presenting it as a previously documented high-level playbook convenience.

No new CONFIG `apply` verb, action context matrix, generic staging registry, or
per-output runtime bundle is required.

## Commands and acceptance meaning

```sh
# Stage either output independently. Nothing is applied to live config here.
bin/assemble-opencode-server.mjs
bin/assemble-opencode-cli.mjs

# Review candidate bytes or staged drift through the existing low-level API.
bin/config-assemble.sh --definition opencode-cli --context canonical --stdout cli
bin/config-assemble.sh --definition opencode-server --context canonical --check server

# Human decision: copy exactly the selected staged native file.
bin/apply-opencode-cli.mjs --strategy copy
bin/apply-opencode-server.mjs --strategy copy

# Deliberate alternative: link one whole file, never the directory.
bin/apply-opencode-server.mjs --strategy link

# Observe each binding independently.
bin/config-status.sh --definition opencode-cli --context live
bin/config-status.sh --definition opencode-server --context canonical
```

The same low-level apply is already available as:

```sh
bin/config-publish.sh --definition opencode-cli --context live --strategy copy cli
```

The explicit apply command expresses the operator's acceptance **now**. It does
not create a durable receipt or verify a previously approved hash. Publication
does not rerun validators or reassemble, and admission does not snapshot canonical
source bytes. Avoid concurrent edits/reassembly between review and apply; a future
expected-digest contract would be separate work, not an implied guarantee.

Copy atomically replaces one regular file/symlink entry. It does not recursively
merge live JSON or preserve edits to that file. Publication across two recipes
or definitions is sequential, not a shared rollback transaction. Assembly's
candidate transaction must not be confused with that publication behavior.
Bare `apply.mjs --strategy copy` may aggregate both outputs and other declared
apply work; use focused families when changing just one surface.

# Facet semantics: objects, bindings, arrays, and MCP records differ

## Ordinary objects

Use recursive object merge for provider settings, model maps, theme/session/input
preferences and other ordinary objects. Inputs execute in declaration order;
each glob executes in `LC_ALL=C` filename order. Put generated defaults before
personal settings. Do not claim that sorting across separate globs creates one
global filename order.

Reserved facets must have a clear owner: `plugins`, server `permissions`, CLI
`keybinds`, and MCP server records must not be repeated in ordinary settings
facets. Parent integration should test that its shipped defaults respect this
contract; unrestricted recursive merge is not the semantic model for these keys.

## V2 bindings: literal IDs, complete values

The current no-core-change route uses **one authoritative** CLI keybinding
facet. Its native contents are, for example:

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

`session.tab.previous` is one literal key beneath `keybinds`, **not** the nested
path `keybinds.session.tab.previous`. Each binding value is atomic: changing
an object binding means replacing its full object; an old `event`, `fallthrough`,
or `preventDefault` must not leak into the new value. Strings, arrays, objects,
`false`, and `"none"` retain their native meanings.

With exactly one keybinding source and no earlier `keybinds`, current assembly
does not combine two binding values. This is atomicity by **exclusive facet
ownership**, not a new feature of `json-deep-merge`. Existing `jq *` recursively
merges object-valued bindings when multiple inputs redefine the same ID; that
would violate the desired contract. Do not advertise layered keybinding facets
on the existing generic merge alone.

If layered keybinding facets are required in the parent's first slice, the
smallest clean extension is an explicit map-entry placement, for example:

```yaml
# PROPOSED, NOT SUPPORTED TODAY: do not paste into current declarations.
- glob: keybinds.d/*.json
  name: keybinds
  place: {at: keybinds, as: entries}
```

Each file would contain a raw map such as
`{"session.tab.next":"ctrl+l","prompt.paste":{"key":"ctrl+v"}}`.
The worker would shallowly assign each **literal entry key** at `keybinds`, with
the complete JSON value replacing its predecessor. This is a narrow extension
to `_json_input_settings` and the current placement branch, not an OpenCode
processor/framework. Preserve `as: object` validation and filename-slot semantics
for MCPs. Current `as: object` is insufficient for this job: it uses the filename
as a slot and requires each source to be an object, excluding native scalar,
array and boolean binding values.

**Recommended initial choice:** one native `keybinds.json` facet now; no generic
merge change merely to divide a handful of personal bindings into more files.
If the parent selects layered binding facets, implement/test atomic entry
placement first rather than silently weakening atomic semantics. JSON-family
parsing remains deferred in either case.

## Ordered arrays

Use the already implemented `place: {at: plugins, as: array}` and
`place: {at: permissions, as: array}`. Each file contains a **raw array**, not
`{"plugins":[...]}` or `{"permissions":[...]}`. Elements concatenate in authored
input/filename order; do not deep-merge objects by array position or silently
deduplicate package/rule entries.

V2 permission rules are ordered and the last match wins. Keep broad rules before
specific exceptions when that is the intended policy. CLI plugin directives are
also processed in order, including native disable directives. Preserve each
object-form plugin's complete options. Server plugins with TUI parts need not be
duplicated in CLI plugins; reserve CLI lists for local CLI-only intent. Ship no
default auth-plugin entries in this adoption.

## Portable MCPs and the concurrent producer work

Keep just raw portable records in the new MCP input and use existing whole-slot
placement at `mcp.servers.<filename stem>`. Replacing a local record with a
remote one must remove stale `command`/environment fields; the existing
`as: object` assignment already does this. Do not carry forward stale `etc_d`
inputs, pre-wrapped `mcp` globs, or old MCP adapter wrappers into the new design.

Coordinate with the commissioned neighboring implementation, without claiming
its changes were present in the inspected baseline:

```yaml
# Add after the commissioned per-input support lands; not baseline syntax.
- glob: mcp.d/*.json
  name: mcp
  remote: true
  initial: disabled
  place: {at: mcp.servers, as: object}
  envsubst: {reference: '{env:%s}'}
```

That work owns OpenCode-only initial-disabled opt-in, state-preserving updates,
and translating portable environment references into native `{env:VAR}` strings.
Other clients remain active by default. This design does not add a second
enablement state: CONFIG filename membership is authoritative. Enabling a staged
input/rebuilding canonical output is still **not** live application; follow with
review and explicit apply. The separate producer modernization owns portable
named collections and Context7/legacy producer cleanup.

# Preserve native/manual edits by deliberate adoption

Copy is preferred because it leaves `cli.json` a normal native-writable file;
valid native edits reload in a running TUI. But later copy still overwrites that
file. There is no honest automatic preservation guarantee without a different
JSON editing/ownership capability.

Use this explicit workflow:

1. Inventory native files, project/system overrides, the current directory
   representation, and existing manual/TUI values. Keep a backup and make the
   current native state the migration evidence. Do not automatically ingest a
   live file as both assembly input and output.
2. Adopt ordinary fields into personal settings facets. Move plugin/permission
   arrays into their raw-array facets and CLI bindings into the single native
   binding facet. Preserve unrelated native fields; adoption is not a reset to
   playbook defaults. Convert any JSONC source deliberately outside this parser.
3. Assemble only staging, compare it with native files, and resolve differences
   in facets. Apply only the selected file after review.
4. After later TUI/manual changes, either adopt the changed values back into
   facets before applying again, or consciously keep native config authoritative
   and do not apply that CONFIG. Independence lets the server remain managed
   while the CLI is temporarily native-only, or vice versa.

An existing whole-directory symlink is a **migration prerequisite**, not an
instruction to replace it automatically. Convert it deliberately into a real
directory while preserving agents, plugins, skills, secrets and unrelated files.
The stock publisher rejects exact physical source/destination aliases but does
not forbid every symlinked parent directory. If the parent promises that modern
apply refuses the legacy directory-link layout, add a small local precondition
and an isolated regression; do not claim that the generic publisher already
enforces that policy. Likewise reconcile an existing `opencode.jsonc` explicitly;
do not delete it or guess precedence while installing a second config file.

Do not automatically restart servers/clients as a side effect of assemble or
copy. CLI valid-edit reload is native behavior; server activation/restart belongs
to its existing operator-owned lifecycle. Secondary server instances must not
all publish the account-global `cli.json`; the parent should expose the CLI
receiver only on the intended owner, while keeping server destinations explicit.

# Options for the parent's architectural decision

| Choice | Payoff and cost | Recommendation |
|---|---|---|
| Two definitions; canonical staging; ordinary assemble leaves; typed publish-as-apply annotations | Independent native surfaces, current runtime only, explicit acceptance; a few playbook-level descriptors. | **Select this.** Add permanent integration coverage of the lower-level annotation seam. |
| One definition with `server` and `cli` recipes | Both can already be selected by positional recipe name; joint staging can share one CONFIG transaction. Less independent ownership/defaults; focused action envelopes need recipe binding. | Viable if parent values a single config lifecycle more than the requested separation. No need to invent a framework either way. |
| Bind generated CONFIG actions to `live` and call `assemble-config.mjs` | Fewest declarations, but assemble immediately writes live files. | Does not meet stage-before-apply intent. |
| Stage context plus live context with per-action audience context maps | Would need a currently absent API; publish still reads canonical, not arbitrary stage context. | Reject for this slice. |
| Four plain shell leaves around existing assemble/publish commands | Also possible without core changes; simpler data but loses typed receiver admission unless carefully re-bound. | Fallback if lower-level operation annotations are unwelcome, not a reason for a new engine. |

## Changes actually needed versus already supported

**Already supported and rehearsed:** independent complete definitions; explicit
canonical aggregate paths; native live output overrides; reused canonical input
bindings; user-only focused modern families; publication as a typed `apply`
family; explicit `--strategy copy|link`; independent output selection; rejection
of canonical receiver misuse. No engine/API change is needed for those.

**Parent playbook work:** declarations, writable source-material placement and
ownership, separate schema/default/personal facets, modern family contributions,
per-instance receiver ownership, no implicit live install, deliberate legacy
migration policy, updated instructions, and permanent integration fixtures.

**Conditional small core change:** atomic map-entry placement only if multiple
overlapping keybinding facets are selected now. A single authoritative native
binding facet needs no such extension. Keep reserved-facet ownership visible.

**Neighboring commissioned changes:** per-remote-input initial disabled and
native env-reference adaptation, plus named portable producer collections. Adopt
their actual landed interface after review, rather than creating a rival path.

**Explicitly not done:** JSONC/JSON5; JSON block-in-file; live file/directory
migration; live apply/restart; pruning old files/wrappers; native OpenCode schema
validation; a cross-definition transaction; a persistent acceptance/hash receipt.

## Evidence and the next useful tests

An ignored scratch probe under `.test-agent/opencode-config-assembly/` reused
the isolated fixture from
[config_definitions.test.py](/tests/integration/config_definitions.test.py).
All managed effects targeted a disposable directory under `/tmp/opencode`.
It generated both definitions and modern families with real Ansible, assembled
each stage through the existing runtime, applied separate whole-file copies,
confirmed stage changes did not affect live copies or the other output, applied
an explicit per-file link, and verified typed apply rejects `canonical`.
The first render exposed the alias ordering issue; adding `force: true` to the
annotated existing publish aliases resolved it. The final probe passed.

This establishes the reuse seam, not compatibility of a live OpenCode deployment.
The parent's permanent fixtures should additionally check:

- generated default facets never overwrite adopted personal files;
- no new input includes stale wrapper directories or default auth plugins;
- CLI V2 dotted binding IDs survive literally, including full object values and
  disable values; if layering is selected, object-to-object replacement removes
  old flags, and object/string/array/false transitions are atomic;
- plugin/permission array concatenation preserves exact order and duplicates;
- corrupt selected JSON retains prior stage and cannot silently apply;
- MCP fresh-disabled, disabled-update and active-update behavior follows the
  neighboring implementation, without prematurely applying canonical changes;
- native real-directory contents survive per-file copy, and a promised legacy
  directory-symlink refusal is actually enforced;
- same-owner fresh render works before any prior runtime symlink exists;
- generated bare aggregates do not acquire unintended legacy install/apply work.

These connect directly to the maintained
[definition interface](/doc/config/definitions.md),
[consumer toolkit](/doc/config/consumer-toolkit.md#actions-and-recipe-selection),
[portable placement](/doc/config/consumer-toolkit.md#portable-json-inputs), and
[action admission contract](/doc/actions/README.md#domain-bindings). They do not
require an independent OpenCode-specific configuration executor.
