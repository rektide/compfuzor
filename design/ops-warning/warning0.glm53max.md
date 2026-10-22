# System-ops warning services — wave 0: idea capture and mechanism sketch

Wave 0 by glm-5.3 max (zai), 2026-10-22, session
`ses_e9a7ba039ffeusmNsL98LxZ5ba`, from operator direction the same day.
Exploration only: nothing here is implemented or verified beyond the cited
host facts. Enduring work waits until the design ticket grounds it.

## Situation

Scheduled system-impacting operations run invisibly. The anchor example is
[cargo-sweep](/cargo-sweep.opt.pb): its `cargo-sweep-main-src` and
`cargo-sweep-main-archive` services delete Rust build artifacts under timers,
take a shared flock, and can make the machine feel slow while they work — with
no queryable answer to "what is the system doing to itself right now?".

This effort gives that class of work a first-class systemd presence: warning
units whose only job is to say "oh man, stuff be slow", plus a notification
path so operations announce themselves.

Today no notification daemon runs in the session: the Umbriel compositor is
alone, no shell/noctalia, the [mako](/mako.srv.pb) playbook exists but is not
the active path, and [rofication](/rofication.src.pb) is a TODO stub. D-Bus
notifications must therefore degrade gracefully now and get a real sink when
supnot (below) exists.

## What was asked for

Captured from operator direction, 2026-10-22:

- A class of systemd services — "system-operations" services like cargo-sweep
  that can impact the system — which, when they run, raise a **warning
  service**: a placeholder unit that exists to mark "the system is busy".
- The warning exists at two levels:
  - a **general central service**, active while ANY warning instance runs;
  - **per-work instance services** that can carry specific status (which
    operation, what it is doing).
- Work services shut down their own warning instance when they finish.
- A **monitor service** is expected: it watches instance services and
  activates/deactivates the central service. Manual non-instance execution of
  the central unit is confusing and explicitly not required — it should refuse
  manual start.
- Good D-Bus messaging to user notifications.
- First consumer: cargo-sweep (src + archive services).

## Mechanism sketch (to verify in the design ticket)

Grounding fact already verified on this host (systemd 262, during the
[btrfs backup review](/design/btrfs-opencode-backup/enhancements0.glm53.md)):
specifier expansion inside dependency values works and has shipped-unit
precedent — `OnFailure=e2scrub_fail@%i.service`, `pg_dump@.service`'s
`Wants=postgresql@%i.service`, `systemd-pcrfs@.service`'s `BindsTo=%i.mount`.

Proposed shape, user scope first (cargo-sweep is `SYSTEMD_SCOPE: user`):

| Unit | Role |
|---|---|
| `ops-warning@.service` | shared template; one instance per running operation |
| `ops-warning@<work>.service` | instance; bound to its work unit; placeholder body |
| `ops-warning.service` | central general unit; active iff any instance is active |

- **Instance lifecycle without scripts**: the work unit declares
  `Wants=ops-warning@<id>.service` (+ `After=`), so the instance starts as a
  dependency whenever the work unit starts. The template carries
  `BindsTo=`/`After=` (or `PartOf=`) the work unit via `%i`/`%I`, so the
  instance is torn down when the work unit goes inactive — work services shut
  down their own instance declaratively. `PropagatesStopTo=` on the work unit
  is the inverse-direction alternative.
- **Instance identity**: `%n` of the work unit is the obvious id
  (`ops-warning@cargo-sweep-main-src.user.service`), but systemd instance-name
  escaping needs care: `-` is legal in unit names, yet the `%i` (escaped) vs
  `%I` (unescaped) distinction matters, and compfuzor's user-scope `.user`
  service suffix lands inside the instance string. Decide explicit short ids
  vs full unit names in design.
- **Placeholder body / specific status**: `Type=oneshot`,
  `RemainAfterExit=yes`, `ExecStart=/bin/true` gives a pure placeholder whose
  `Description` names the operation. Richer status ("sweeping ~/src, 3 of 40
  projects") needs either `Type=notify` with a tiny holder process fed by
  `systemd-notify --status=`, or the monitor writing status. Placeholder-only
  first is probably right.
- **Central unit**: instances carry `Wants=ops-warning.service`, so any
  instance start pulls the central unit up despite `RefuseManualStart=yes`
  (dependency pulls are not manual starts). The monitor then only ever stops
  it, on the active-set-to-empty transition. This yields "active while any
  instance runs" without refcounting. Alternative: the monitor owns both start
  and stop — simpler mental model, more monitor responsibility. Decide in
  design.
- **Monitor**: subscribes to the user manager D-Bus
  (`org.freedesktop.systemd1`: `UnitNew`/`PropertiesChanged` on `ActiveState`,
  `JobRemoved`), maintains the active instance set, stops the central unit
  when it empties, and can maintain aggregated `StatusText` on the central
  unit (the list of running operations) if the central unit has a notify
  holder. Generated and deployed by compfuzor as its own user service.
- **Notifications**: instance activation (and completion, perhaps with result)
  emits `org.freedesktop.Notifications.Notify`. Where it fires from — instance
  `ExecStartPost`/`ExecStopPost`, or the monitor — is open; monitor-side gives
  one place with full instance info. A failure path could reuse the
  `OnFailure=` template precedent (`e2scrub_fail@%i`). With no daemon
  listening today the call must fail soft.

### Compfuzor integration sketch

Systemd generation consumes per-root `SYSTEMD_UNITS`/`SYSTEMD_SERVICES`/...
dicts ([vars/systemd.yaml](/vars/systemd.yaml),
[tasks/compfuzor/vars_systemd_unit.tasks](/tasks/compfuzor/vars_systemd_unit.tasks)).
A warning class would be a declarative opt-in per service root — e.g.
`SYSTEMD_WARNING: true` (or a dict allowing description/status overrides) —
that:

- emits the work unit's `Wants=ops-warning@<id>.service` wiring,
- renders per-work instance declarations when per-instance `Description` is
  needed (a shared template alone cannot carry per-instance descriptions),
- installs the shared template, central unit, and monitor once — likely a
  dedicated playbook owning the shared units, with per-playbook declarations
  joining the class.

Open: one template shared across playbooks vs per-playbook instances; who
owns the central + monitor units (a dedicated playbook, most likely).

## supnot — CLI-first notification daemon with a persistent log

The other half of the direction: a Rust notification daemon at `~/src/supnot`
("name disliked, location settled"). Operator direction: command-line
oriented, keeps a log over time, zbus, built on `~/src/kopacetic`, multi-crate
domain-grouped workspace (kopacetic-style `crates/<domain>/`). The repo is
currently a bare TS skeleton (package.json, empty `supnot.ts`) to be replaced.

Sketch:

- `org.freedesktop.Notifications` server over zbus: `Notify`,
  `CloseNotification`, `GetCapabilities`, `GetServerInformation`, plus action
  invocation.
- Persistent history: every notification recorded durably and queryable later.
  The kopacetic backend choice (rkyv complete snapshots suit small durable
  domain values; caminus field-per-file trees; turso rows) is a design
  decision for the handoff.
- CLI client: emit, recall/query the log, maybe watch.
- Presentation under Umbriel is open — "CLI + log" may be the whole v1
  surface (a daemon whose UI is the terminal), with sinks like
  [wob](/wob.srv.pb) later.
- Crate layout: a D-Bus spec-surface crate, a store crate over kopacetic, a
  CLI crate — exact grouping belongs to the handoff.

Tracking: beads initialized in `~/src/supnot` (prefix `supnot`); the build
epic and children live there. The immediate frontier is a self-contained
handoff document (like the
[btrfs backup handoff](/design/btrfs-opencode-backup/handoff.glm53.md)):
spec survey, kopacetic backend choice, crate layout — written once the
requirements are grounded, so a fresh session can implement.

## Open questions

- Instance identity and systemd instance-name escaping; the `.user` suffix
  inside instance ids.
- `BindsTo` vs `PartOf` vs `PropagatesStopTo` for instance teardown.
- Central unit semantics: `RefuseManualStart` + instance `Wants` +
  monitor-stops, vs monitor-owns-both.
- Status richness: placeholder-only first? Who writes `StatusText`?
- Where notifications fire from, and for which events (start, success,
  failure, duration).
- System-scope class later (root-impacting ops); user scope first.
- Does lock-waiting count as busy? (It should: cargo-sweep's shared flock
  wait happens inside `ExecStart`, so the work unit is active while waiting.)
- kopacetic backend for supnot history; supnot crate grouping; action and
  capability surface.
- Relationship to mako (inactive playbook) and rofication (stub): supersede
  or coexist.

## Tickets

Created 2026-10-22 (session `ses_e9a7ba039ffeusmNsL98LxZ5ba`):

| Ticket | Scope |
|---|---|
| `compfuzor-ops-warning` | epic: the warning service class |
| `compfuzor-ops-warning-design` | ground and decide the mechanism (this sketch, verified) |
| `compfuzor-ops-warning-units` | declarative warning-class support in systemd generation |
| `compfuzor-ops-warning-monitor` | monitor service: instance set to central unit lifecycle |
| `compfuzor-ops-warning-notify` | D-Bus notification emission, graceful without a daemon |
| `compfuzor-ops-warning-cargo-sweep` | first consumer: cargo-sweep src/archive |
| `compfuzor-supnot-support` | route warning notifications through supnot once it exists |
| `supnot-daemon` (+ children) | the daemon build, tracked in `~/src/supnot` |
