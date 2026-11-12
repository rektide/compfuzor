---
type: Report
title: OpenCode bus-proxy discovery cutover — deployment and playbook hardening
description: 2026-11-11/12 cutover of the operator OpenCode stack to bus-proxy discovery routing, the three compfuzor commits that harden activation, live-state evidence, verification status of every piece, and outstanding risks.
resource: doc/opencode/bus-proxy-cutover-2026-11.md
status: draft
generated:
  at: 2026-11-12
  by: model:zai-coding-plan/glm-5.3#max
sources:
  - resource: opencode://ses_e3361e703ffeL6GHO9L5AZ8X5s
    title: calm-engine — cutover execution, playbook hardening commits, and this report
  - resource: opencode://ses_e3e2218b2ffe6AqQvlWcAambJj
    title: stellar-pixel — restart-loop triage that became the bus-proxy assessment and cutover runbook
  - resource: opencode://ses_e38785da
    title: proud-planet — event-feed SubscriberOverflow storm diagnosis (the cutover's motivation)
tags: [opencode, bus-proxy, compfuzor, discovery, deployment]
verification: live-state checks re-run read-only 2026-11-12; cutover script's fixed revision is source-committed but not re-rendered (see Skew)
---

# OpenCode bus-proxy discovery cutover — deployment and playbook hardening

## Context

The origin's legacy broadcast event feed was the engine of a chronic
reconnect storm: `EventFeed.SubscriberOverflow` kills subscribers whose
queue fills, clients reconnect, refill, and die again (~734
reconnects ≈ 858 overflows per waking hour; ses_e38785da). The bus proxy
fixes the topology (one controlled upstream, per-client delivery), and
`experimental.session_streaming` on clients opts into selective delivery —
the actual load fix. On 2026-11-11 the operator stack was cut over to
discovery routing through the proxy; on 2026-11-12 compfuzor gained the
hardening commits below.

## Live state (evidence, read-only, 2026-11-12)

| Check | Result |
|---|---|
| Discovery record contact | `url: http://127.0.0.1:49372` (proxy); origin identity retained (pid 1492538, version `0.0.0-local-202611111645`), `endpoints.proxy` markup present |
| Units | origin active since 2026-11-11 18:43:30 EST; proxy active since 18:37:49 EST (untouched since) |
| Proxy journal | `native discovery contribution published … mode=Cooperate` after the new origin epoch; 0 reconnects in the last 10 minutes |
| `verify-discovery.sh` | all checks pass (client usage ratio 1.000 at every observation; 8/8, 6/6, 3/3 across the day as clients opened/closed) |
| Live client config | `~/.config/opencode/cli.json` has **no** `experimental` key — selective delivery is NOT on anywhere live |

Rollback remains: rerender both playbooks without
`OPENCODE_BUS_PROXY_DISCOVERY=true`, restart both units; the proxy's
graceful stop restores its last contributed record and the origin's next
publication reclaims the slot.

## Commits (compfuzor)

### 6abda529 — cutover + verify scripts (`files/opencode-bus-proxy/`, `opencode-bus-proxy.src.pb`)

`cutover-discovery.sh` runs the README activation sequence as one
command: record clients (tmux panes with an opencode foreground, sid via
`cotail find-id`, deduped by pane for linked windows) → clients down →
origin restart → proxy port-occupancy precheck + restart → wait for the
journal contribution line → clients back into their panes → exec verify.
It self-escapes the `opencode.service` cgroup via
`systemd-run --user --scope` because that unit's restart kills its whole
cgroup and `setsid` does not escape a cgroup kill — the 2026-11-11
incident where a detached runner died mid-sequence. It owns client
record/relaunch itself because the deployed `restart-clients.sh` treats
argv[0] as a directory positional: plain `opencode` TUIs are never
recorded (killed, never relaunched) while `/usr/local/bin/opencode-bus-proxy`
is misrecorded as a client and would be TERM'd.

`verify-discovery.sh` (read-only): proxy health, record contact + retained
origin identity, forwarded `/api/info` pid+version parity (the
build-stamp clients check), controlled-feed probe
(`event-feed.ready` + `session-streaming` profile), journal contribution
vs reconnect-storm signature, usage ratio, and an advisory
`session_streaming` readout. Exit 0/1/2 (pass/fail/incomplete).

README updated: activation leads with the script (manual four-command
sequence kept as fallback), install `enable --now` behavior documented
(install STARTS a stopped unit), cgroup hazard explained.

### 860e6404 — session-streaming opt-in (`vars/opencode.yaml`, `opencode.src.pb`)

`OPENCODE_BUS_PROXY_SESSION_STREAMING` (default false) contributes
`experimental.session_streaming: true` to the managed cli config via
`cli/facets/20-session-streaming.json`. Authored as `content:` (raw JSON
text), not `json:` — the off state is a literal `{}` facet, inert under
json-deep-merge; templated `json:` booleans risk rendering as truthy
strings. Both render states were validated (`{}` and the real object,
valid JSON). Selective delivery needs BOTH this and the discovery
opt-in; routed-but-broadcast otherwise. Safe for direct `--server`
clients (the origin serves the controlled feed natively).

### 8913f52e — bookmark-conflict preflight (`tasks/compfuzor/repo_jj_archive.tasks`)

Fails the playbook early, with remediation, when the deployment repo has
a conflicted bookmark after fetch — previously a raw mid-deploy error
(the 2026-11-11 render died at task 102 on opencode-git's `working`).
Verified by firing: the preflight blocked a no-bypass render with the
resolution message (resolve deliberately or `-e JJ_BYPASS=true`).

## Verification status — per piece

| Piece | Status |
|---|---|
| Live cutover (units, record, routing) | done 2026-11-11; re-verified read-only 2026-11-12 |
| `verify-discovery.sh` rendered | equals committed source; ran live 3× (pass each) |
| `cutover-discovery.sh` dry-run | ran twice live (record/plan phases correct; exposed dup-pane, log-dup, ghost-wait, output-swallow bugs — all fixed in source) |
| `cutover-discovery.sh` fixed revision | **source-committed only — never rendered or run**. The bin currently installed under `/usr/local/src/opencode-bus-proxy-git/bin/` predates the final fixes (explicit dry-run labels, no ghost 20s wait, `systemd-run --pipe`) |
| Session-streaming facet | both states render-validated; never applied to any live config |
| Bookmark preflight | fired as designed on the real conflicted repo |

## Skew and outstanding risks

1. **Rendered-vs-committed skew**: one bus-proxy playbook render is
   needed to install the fixed cutover script. Until then, the installed
   bin is the older revision (functional for a real cutover; dry-run
   cosmetics wrong).
2. **Staged facet is ON**: `/usr/local/src/opencode-git/etc/cli/facets/20-session-streaming.json`
   currently holds the ON form from validation. Staging only — config
   apply is a separate explicit step — but a future apply assuming
   default-off would silently enable selective delivery. Restore with a
   no-flag render of `opencode.src.pb` (`-e JJ_BYPASS=true` still needed,
   see 3).
3. **`working` bookmark conflict unresolved** in
   `/usr/local/src/opencode-git/repo`: local = compose line `64981def`
   (the deployed, running source), `working@rektide`/`working@upstream` =
   Nov-1 fork-line export `44725cb6`; neither an ancestor of the other.
   Every future render without `-e JJ_BYPASS=true` will block on the new
   preflight until this is deliberately resolved (bookmark set + push is
   the operator's call).
4. **`restart-clients.sh` argv[0] bug** is in the opencode repo (compose
   line), not fixed anywhere. Everything here routes around it; the
   manual fallback in the README now warns about it. Fix belongs in
   `~/s/opencode-working`.
5. **The fixed cutover script has never executed a real cutover.** Its
   next real use should be rehearsed with `--dry-run` first (post-render).

## Deliberately not done

- No push of anything (compfuzor commits are local; the opencode fork's
  bookmark divergence untouched).
- No fix to `restart-clients.sh` upstream.
- No enablement of session streaming on any live config.
- No changes to the separate zimtest stack (origin 49473 / proxy 49472,
  its own proxy at `/home/zimtest/.local/bin/opencode-bus-proxy`).
- No auto-prune/reconciliation behavior anywhere.

## Operating

```sh
# verify (read-only, any time)
/usr/local/src/opencode-bus-proxy-git/bin/verify-discovery.sh

# rehearse / run activation (after the next render installs the fixed bin)
/usr/local/src/opencode-bus-proxy-git/bin/cutover-discovery.sh --dry-run
/usr/local/src/opencode-bus-proxy-git/bin/cutover-discovery.sh

# enable selective delivery (staged config; apply is still explicit)
cd ~/s/compfuzor && ansible-playbook -i 'localhost,' -c local opencode.src.pb \
  -e OPENCODE_BUS_PROXY_DISCOVERY=true -e OPENCODE_BUS_PROXY_SESSION_STREAMING=true -e JJ_BYPASS=true
```
