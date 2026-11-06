---
type: DeploymentRecord
title: Mise and Zim gen2 adoption
description: Current rollout state, live nanomachine evidence, contributor trials, and promotion to ordinary names.
resource: /doc/config/gen2-cutover.md
status: active
generated: {at: '2026-11-05', by: 'model:openai/gpt-6-astra#high'}
updated: {at: '2026-11-06', by: 'model:openai/gpt-6-astra#high'}
sources:
  - resource: opencode://ses_e53a9a82bffe0MuLfaxfOapIU2
    title: Live comparison, explicit activation, baseline verification and orchestration of Git, pnpm and Atuin contributor trials
  - resource: opencode://ses_e53a4250affe0e7PPySpfXXElb
    title: Sol's independent read-only assessment of the two playbook generations
  - resource: opencode://ses_e52aaf27cffew97XQpzFbKHeqi
    title: Terra's Debian baseline implementation and package simulation
  - resource: /mise2.opt.pb
    title: Isolated config deployment and fresh-shell status
  - resource: /zim2.opt.pb
    title: Prepared shell initialization and projected startup wiring
  - resource: /files/flow/runtime.ts
    title: Shipped catalog execution over executable handlers
  - resource: /files/catalog/runtime.ts
    title: Compiled flow selection and duplicate rejection
  - resource: /files/config/input-state.ts
    title: Healthy consumer-local inputs are informational, not drift
  - resource: /doc/config/zimtest-rehearsal.md
    title: Prior isolated-account verification, including Mise config alignment
  - resource: /design/runtime-direction/index.md
    title: Larger runtime redesign remains separately proposed
---

# Mise and Zim gen2 adoption

## Current decision and checklist

The operator selected **full gen2**, first proving the explicit connection,
then promoting it to ordinary `mise`/`zim` names and paths. Config isolation
was an experiment boundary, not the intended permanent architecture.

| Work | State | Next action |
| --- | --- | --- |
| Nanomachine Mise2 → Zim2 activation | **Done, live** | Fresh shells select the isolated config; effective tool selections preserved. |
| Missing-Mise failure and fresh-shell health | **Done, tested and deployed to nanomachine** | Installation fails before startup edits if Mise is missing; status detects a missing import. |
| Completion-setting divergence | **Fixed in source** | Next Zim render/install must deliberately disable the existing consumer's npm-completion input and project `insert-tab true`. |
| Debian package baseline | **Applied by operator, verified** | Native package status exits 0; all twelve declared packages satisfy requirements. See [the baseline](/doc/debian-baseline.md). |
| Debian deployment-root group access | **Applied by operator, verified** | All five declared roots are staff-group writable; status exits 0. [Scope](/doc/debian-permissions.md). |
| Git, mise-pnpm and Atuin contributor trials | **Complete; parent review closed** | All three live; declared-unavailable and failed-inventory paths preserve configuration. [Trial evidence](/doc/config/contributor-trials.md). |
| Ordinary-name promotion and local cutover | **In progress** | G owns source promotion/tests; parent owns backed-up live migration, nanomachine first and local workhorse second. |
| Activation transaction redesign / hash freshness | **Follow-up** | Not prerequisites for this bounded adoption. |
| Larger Effect-native runtime | **Separate unfinished work** | Use the [runtime reading map](/design/runtime-direction/index.md); the shell cutover does not complete it. |

Local operator shells still run the original `mise-main`/`zim-main` deployments.
No local shell rewiring or directory rename occurred in this pass. Local
`~/.config/mise2/config/config.toml` contains an unrelated ProtonGE experiment;
it must not replace the operator's working global tool config.

### Ordinary-name promotion commissioned

The operator requested execution after the contributor trials closed. G session
`ses_e51416895ffen14P5TPyt5lkOg` owns source consolidation and focused tests;
the parent owns live migration. Target: one normal pair of playbooks, normal
deployment/config/cache names, prepared startup loaders and catalog execution,
with the newer named CONFIG-definition integration retained.

Pre-change inventories and private backups are complete:

- Nanomachine: `~/.local/state/compfuzor/canonical-promotion/20261106T024647Z/`.
  Its active `mise2/config` is authoritative; migrate its five selected tools
  and the verified Git/pnpm/Atuin/OpenCode contributions into canonical state.
- Local workhorse: `~/.local/state/compfuzor/canonical-promotion/20261106T024716Z/`.
  Its ordinary Mise config is authoritative. Preserve its Android SDK,
  bright and tta contributions, and leave the separate ProtonGE experiment intact.
  The backup omits rebuildable `.zwc` bytecode (including an unreadable root-owned
  file in the dormant numbered deployment), recording exclusions in its manifest.

Migration inventory corrected another earlier observation: the extra local Bash
Mise activations are **mislabelled `opencode-git` blocks**, not markerless content.
Only blocks whose read-back bodies match those exact activation commands are
eligible for retirement. Both hosts also retain old `mise-main` `.zprofile`
blocks, active on nanomachine and commented out locally. Nanomachine's existing
`.profile` must remain in its login chain when the normal Bash profile is created.

Local scripts/receipts: `.test-agent/canonical-promotion/`. No host rename or
startup switch has happened at this preparation checkpoint.

After the operator applied both installers, SSH verification on 2026-11-05
returned **0 for all four checks**: baseline package status, permissions status,
Mise2 catalog status and Zim2 catalog status. Fresh-shell Mise status still selects
`~/.config/mise2/config` and `npm.package_manager=pnpm`. The package gate is cleared;
contributor trials now precede ordinary-name promotion. The receipt directory below also
holds `mise-status-post-baseline.txt` and `zim-status-post-baseline.txt`.

### Contributor trials commissioned 2026-11-06

G session `ses_e51d24e5bffenVvk1zgVn1WrTD` owns sequential implementation and
live verification; this parent owns integration and the promotion decision.
The first checkpoint completed: Git import/defaults/overrides/repeat installation
and disable/re-enable were verified, with existing tools/contributions retained
and both domain statuses clean. [Detailed evidence](/doc/config/contributor-trials.md)
also records the explicit Zim cache rebuild needed after generic CONFIG toggles.

Parent approved phase 26 for pnpm, preservation of existing selected tools, and
a current-shell initialization heuristic for the Atuin contributor. Existing
host-roster ownership stays in place. The final return supplied live results
for both contributors and fixture evidence for missing-tool/duplicate-init cases.
The review rejected an unsupported duplicate-history claim: stock Zsh
`add-zsh-hook` deduplicates function names. Repeated initialization effects must
be measured against the actual Atuin implementation, not inferred from repeated
hook registration calls.

G's completed trial return reports phase-26 pnpm deployed with both bin paths
present exactly once across shell modes, initial prompt, directory changes and
nested shells. Wrappers preserve project cwd and explicit config overrides;
missing-tool fixtures fail loudly. Existing Node/pnpm/Rust/Yarn selections are
unchanged. Atuin **18.24.5** is the only added tool, selected by `atuin = "latest"`.
Its host-first/contributor-alone/repeated/nested cases were checked, along with
real terminal bindings and fixture-history recording. The observed repeated-init
fault was duplicated autosuggest strategy, not duplicated hook arrays. Mise and
Zim statuses remain clean. Parent reviewed the source and accepted this evidence.

The installer review corrections are complete and deployed:

- `c8b42c25` distinguishes an undeclared tool from a declared-but-unavailable
  selection; the latter fails with a pin-preserving installation remedy, without
  writing a new declaration. Fixture pins `npm:pnpm=12.6.0` and `atuin=18.20.0`
  were retained byte-for-byte and not downloaded.
- `5a520823` separately handles failed inventory observation: capture the listing,
  stop on nonzero/empty output, retain diagnostic stderr, then match the captured
  output without a producer pipe. Failed-listing fixtures made no use/install
  calls and left configuration untouched. Healthy installers still skip with
  declarations preserved; Mise and Zim statuses remain 0.

Parent inspected the final source and accepts the reported fixtures/live checks;
the three-trial gate is closed. Inventory name matching remains a bounded
heuristic for the inspected tool-key forms, not a semantic resolver for arbitrary
aliases. Atuin initialization detection remains the documented current-shell
heuristic tested against 18.24.5. These limits travel with ordinary-name promotion.

| Trial | Evidence needed before calling it successful |
| --- | --- |
| Git environment/functions | Explicit consumer import, defaults and caller overrides, function availability, repeat install and disable/re-enable, existing contributions retained. Git push helpers need only be inspected, not invoked. |
| mise-pnpm | Existing Node/pnpm backend/version preserved; expected PATH entries survive activation, first prompt, directory changes and nested shells; wrappers preserve cwd and explicit context, execute the real tool, and fail instead of recursively selecting themselves. |
| Atuin | One initialization per shell with the existing host modules; fresh nested shells initialize even with inherited session variables; history hooks and real terminal widgets remain functional. |

For Atuin the operator accepts a small version-specific initialization heuristic
inside its contributor. Prefer evidence of actual current-shell functions/hooks
over an inherited environment marker alone. Revisit the heuristic when upstream
initialization changes. Tests use disposable history/config where needed and do
not require account login, sync, or edits to existing history.

Keep the explicit selected host throughout these trials. Capture before/after
tool selections and catalog/domain status, and preserve rollback receipts before
live changes. The trial is also a normal repeat-install test of the generated
artifacts; status noise and stale descriptor failures must be accounted for.

## What was actually missing on nanomachine

Zim2 was active and functional. Mise2's provider fragment existed but its user
installer had not been completed: no isolated config root, staged Bash files,
or imported `10-mise2-config.conf`. Fresh shells therefore used ordinary Mise.
Advertising `zim-provider.json` does not itself import a contribution; explicit
consumer installation is part of this design.

This was a missed installation step, not evidence that Mise was broken or the
whole gen2 runtime inactive. The earlier chat also overstated two findings:

- Config isolation **had** been verified in the prior `zimtest` account.
- Valid `input local` rows are **severity ok**. They do not cause exit 1 merely
  because the host donor catalog does not contain contributed inputs.

## Executed on nanomachine, 2026-11-05

1. Preserved configs, wiring and environment cache in a private rollback archive.
2. Copied ordinary Mise config into `~/.config/mise2/config`.
3. Compared effective tools **before activation**. This caught changed precedence
   against `~/.tool-versions`: its old `nodejs 24.11.1` pin became effective under
   the new config root, selecting an uninstalled version.
4. Consolidated the still-active Yarn declaration (`1.22.19`) into the new
   `[tools]` table and moved the legacy `.tool-versions` into the rollback receipt.
   The currently effective Node, pnpm and Rust declarations stayed intact.
5. Ran the actual catalog install, after its dry run:

   ```sh
   ZIM_HOST_DIR=/opt/zim2-main /opt/mise2-main/bin/compfuzor-flow.sh --dry-run install
   ZIM_HOST_DIR=/opt/zim2-main /opt/mise2-main/bin/compfuzor-flow.sh install
   /opt/mise2-main/bin/config-mise-cache.ts
   ```

   The flow invokes `install-user.sh`, which sets `npm.package_manager=pnpm`,
   writes the staged Bash files and imports the contribution into Zim2. Its
   environment cache rebuilds through the normal domain installer.
6. Verified fresh noninteractive and PTY-backed interactive login shells:
   `MISE_CONFIG_DIR=~/.config/mise2/config`, Node **26.13.0**, pnpm **12.7.0**,
   Rust **1.99.1**, Yarn **1.22.19**. Compared selected-tool lists and
   Node/pnpm/rustc executable paths before and after; they match. Interactive
   Mise hook exists. The actual tool commands `node --version` and
   `pnpm --version` pass. Rust/Yarn selection was checked, not compilation/builds.
7. Deployed the missing-Mise guard and new status reporter from committed source,
   using render-only Ansible over SSH (package/repository/bin execution bypassed).
   The source snapshot was `a414275e`, with `mise2.opt.pb` updated to `e67d7168`.
8. Verified a negative case: a fresh shell with an empty alternate `ZDOTDIR`
   fails the new status check even if its parent supplies a matching
   `MISE_CONFIG_DIR`. A matching inherited variable cannot hide a missing import.

**Result:** Mise catalog status and direct Zim status exit **0**. Zim aggregate
catalog status exits **1 solely for the four missing apt packages**. Bash files
are staged under `~/.config/mise2/`; this does not wire ordinary Bash startup.

### Receipts and rollback

On nanomachine:

```text
~/.local/state/compfuzor/gen2-cutover/20261105T201218Z/
  before.tar                      configs, wiring, early cache and legacy tool file
  tool-versions.retired            exact old ~/.tool-versions
  mise-deployment-before.tar       /opt/mise2-main and /etc/opt/mise2-main
  tools-{before,staged,after}.txt   sorted selected versions
  paths-{before,after}.txt          selected executable paths
  plan.txt / install.txt           catalog plan and actual installation
  fresh-shell.txt / catalog.txt
  mise-status-updated.txt / mise-status-negative.txt
  zim-status.txt / zim-flow-status.txt
```

The preceding `20261105T201127Z` receipt records the stopped precedence probe.
Local scratch scripts/logs live under `.test-agent/gen2-cutover/`.

Rollback is explicit: restore the pre-change Zim2 consumer config and early
cache from `before.tar`, restore `.tool-versions`, then start a fresh shell.
The original ordinary Mise config is retained. Restore deployment artifacts
from `mise-deployment-before.tar` if reversing the reporter/guard deployment too.
Do not blindly extract over later intentional edits. Shared Mise tool installs
were not upgraded, pruned or cleared.

## Runtime: shipped capability versus remaining ambition

| Layer | Actual standing |
| --- | --- |
| Shared CONFIG/Zim domain operations, compiled specs, explicit import, prepared loaders | Shipped and exercised live. Much of this implementation is shared by both playbook generations. |
| `RUNTIME_FLOW_EXECUTION: true` | Grants catalog execution authority and installs `compfuzor-flow.sh`. Dry-run/install/status exercised on nanomachine. |
| Flow execution implementation | Sequential exec handlers over generated scripts. Mise's catalog entry still delegates to a user compositor; Zim's install includes apt/Arch/domain commands. Ordinary `install.sh` is not automatically replaced. |
| Advertised provider discovery | Metadata is not accepted consumer membership; the Zim directory importer still performs the actual connection. |
| Effect-native reusable composition, shared init, broader resource/bootstrap design | Separate proposals/probes. Not delivered by adding the flow flag or dropping `2` from names. |

### Redeploy issue actually encountered

Compiled flow filenames include a sequence number. Inserting a reporter before
`mise-cache.ts` generated `50-status-003-legacy-mise-cache-ts.json` while the
old `50-status-002-legacy-mise-cache-ts.json` remained. Both represented the same
ID; the runner rejected the ambiguous plan with exit 2 before running it.

The correction appends the new reporter, preserving existing filenames.
After rerender, the two superseded files from this attempt were compared
byte-for-byte against their replacements and moved into the receipt directory.
The catalog status then passed. No automatic pruning was introduced.

**Follow-up:** changes to compiled ordering need deliberate artifact retirement
or a better exact-membership publication model. This is a normal-redeploy gap,
not an activation-transaction corner case; carry it into runtime work.

## Next stage: promote the behavior, not just directory names

After the package baseline:

1. Put the gen2 loader/wiring/runtime behavior under ordinary `zim.opt.pb` and
   `mise.opt.pb`. Keep their current independent CONFIG-definition integration.
   Consolidate duplicate declarations rather than maintaining two evolving rosters.
2. Use the ordinary global Mise config as the final selection, preserve each
   host's existing tools/settings, and remove isolation-only `MISE2_*` branches
   once their consumers have switched. Recheck `.tool-versions` precedence.
3. Rebuild against final paths; do not just move `init.zsh` or deployments:
   generated fragments, cached module references, registries and loaders contain
   paths. Carry all deliberately imported contributions and disabled selections.
4. Keep the existing explicit host selection during rehearsal. Once the ordinary
   host owns the canonical registry, ordinary contributor discovery can select it
   without a permanent override. Retire the numbered locator deliberately.
5. Confirm noninteractive/interactive/emergency shells, selected tools, direct
   domain status, and catalog plans/status. Make Bash wiring a conscious part
   of adoption and remove only verified duplicate activation blocks.

The local checkout has concurrent Zim template/substitution work, now committed
as `5794d30c` with its own verification. The nanomachine Mise render deliberately
used the earlier committed snapshot; it did not publish that separate Zim change.
Include its actual runtime/helper prerequisites in the next full Zim render.

## Verification and checkpoints

- `063db25a`: both Mise installers fail visibly on missing binary; new fresh-shell
  status. `python3 tests/integration/mise_cache.test.py` passed, including missing
  prerequisite/no child mutation, missing import despite inherited config, correct
  import, wrong settings and explicit custom root.
- `a414275e`: Zim2 npm completion disabled in source, empty-prompt tab restored;
  Zim2 Ansible syntax check passed. Consumer adoption remains pending full Zim install.
- `e67d7168`: append reporter; remote rerender plus exact superseded-file retirement
  and catalog dry-run/status verified the existing-deployment case.
- `3f4cbf47`: Terra's bounded Debian baseline; syntax/render/status and read-only
  nanomachine apt simulation. See [baseline verification](/doc/debian-baseline.md#observed-check).
