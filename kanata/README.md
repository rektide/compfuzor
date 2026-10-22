# kanata tooling

Reusable, dependency-free TypeScript tools for working with the kanata
remapper on this host: read-only **status** queries against a kanata TCP
server (current active layer, known layers), and a **simulate** runner that
drives `kanata_simulated_input` over JSON case files. Both are executable
CLIs and importable APIs.

This directory is tooling, **not installation**: nothing here installs,
configures, enables, or starts kanata or any service. Playbooks
(`kanata.src.pb`, `kanata.srv.pb`, `kanata-blueturn.srv.pb`) own deployment.

## Quick start

```sh
# Which layer is a kanata daemon ACTUALLY in right now?
node kanata/tools/status.ts --address 127.0.0.1:10000

# Which layers does its loaded config define?
node kanata/tools/status.ts --address 127.0.0.1:10000 --list

# Run the inert BlueTurn fixture cases through the real simulator.
node kanata/tools/simulate.ts \
  --config kanata/fixtures/blueturn-layers.kbd \
  --cases   kanata/fixtures/blueturn-layers.cases.json

# Same output layers, but WITHOUT the optional pedal chord controller.
node kanata/tools/simulate.ts \
  --config kanata/fixtures/blueturn-outputs.kbd \
  --cases kanata/fixtures/blueturn-outputs.cases.json

# Machine-readable variants.
node kanata/tools/status.ts   --address 127.0.0.1:10000 --json
node kanata/tools/status.ts   --address 127.0.0.1:10000 --list --json
node kanata/tools/simulate.ts --config ... --cases ... --json
```

Checks (from the repo root):

```sh
pnpm exec tsgo -p kanata/tsconfig.json --noEmit   # isolated typecheck
pnpm exec vitest run kanata/tests                 # unit + fake-server tests
pnpm exec vp fmt kanata --check                   # formatting
pnpm exec vp lint kanata                          # lint
```

## status.ts — current ACTIVE layer, or KNOWN layers

```sh
node kanata/tools/status.ts --address HOST:PORT [--timeout-ms 2000] [--json]
node kanata/tools/status.ts --address HOST:PORT --list [--timeout-ms 2000] [--json]
```

Two mutually exclusive modes; both send exactly one read-only request:

- default — current active layer:

  ```json
  { "RequestCurrentLayerName": {} }
  ```

  resolves on the daemon's reply:

  ```json
  { "CurrentLayerName": { "name": "alt-hl" } }
  ```

- `--list` — known layers (every layer in the loaded config, in
  daemon-reported order):

  ```json
  { "RequestLayerNames": {} }
  ```

  resolves on:

  ```json
  { "LayerNames": { "names": ["pages", "alt-hl", "win-hl"] } }
  ```

  `--list --json` prints `{"available":true,"layers":[…]}`. A `LayerNames`
  reply whose `names` is not an array of strings is a protocol error.

- The address is **required**; there is no default daemon.
- The wire protocol is newline-delimited JSON (kanata's `tcp_protocol` crate).
  A kanata server pushes **unsolicited** traffic on the same connection: a
  connect-time `{"LayerChange":{"new":"…"}}` announcing the current layer,
  later `LayerChange`s, `MessagePush`, `HoldActivated`/`TapActivated`,
  `ConfigFileReload`, unrelated responses (`HelloOk`, `CurrentLayerName` when
  listing, …), and `{"status":"Ok"}` acks. The tool filters all of that —
  including ignoring `LayerChange` in `--list` mode — reassembles fragmented
  lines, bounds what it reads (1 MiB default), and reports the first reply
  matching the active query (or `Error`/`{"status":"Error"}`).
- **Active layer vs base layer vs known layers**: the default answer is the
  daemon's _live active_ layer — what `layout.current_layer()` says right
  now, possibly a transient layer held by a key — **not** the persisted
  default/base layer from the config, for which there is no TCP message at
  all. Do not label the output a "default". `--list` answers a different
  question: which layers exist at all.
- Failures are values, not crashes: refused/unreachable → exit 2, timeout →
  exit 3, protocol/daemon error → exit 4; usage problems → exit 1. The tool
  never starts or enables services.

**Private endpoints**: this host's BlueTurn status deployment is documented in
[the private layer-status guide](/doc/input/kanata-status.md). Query inside its
network namespace with `sudo nsenter --target PID --net -- node …`; a refused
query from host loopback does not prove that a private endpoint is down. Main's
optional dial publisher is a separate deployment, not a reason to enable the
whole dial integration just to read pedal status. Endpoint installation and
service restarts are outside this tool.

Import API:

```ts
import { queryCurrentLayerName, queryLayerNames } from "./kanata/tools/status.ts";
const active = await queryCurrentLayerName("127.0.0.1:10000");
if (active.available) console.log(active.layer); // else active.kind / active.message
const known = await queryLayerNames("127.0.0.1:10000");
if (known.available) console.log(known.layers); // same failure contract
```

The TCP framing, deadline, budget, and error handling live in
`kanata/tools/protocol.ts` (`queryKanata`), shared by both queries; the
status module only contributes each reply's classifier and the CLI.

## simulate.ts — case files through kanata_simulated_input

```sh
node kanata/tools/simulate.ts \
  --config kanata/fixtures/blueturn-layers.kbd \
  --cases   kanata/fixtures/blueturn-layers.cases.json \
  [--simulator /usr/local/src/kanata-git/repo/target/debug/kanata_simulated_input] \
  [--timeout-ms 30000] [--keep-temp] [--json]
```

Case-file contract (array; every field required):

```json
[
  {
    "name": "three-layer cycle, either chord order, no leaked chord keys",
    "input": "d:pgup t:35 u:pgup t:200 …",
    "expectedEvents": ["↓PgUp", "↑PgUp", "↓PgDown", "↑PgDown"]
  }
]
```

- `input` is the simulation-file content for the fork's simulator:
  `d:`/`u:` press/release pairs (`↓pgup`/`↑pgup` also work), `t:35` ticks,
  plus `fakekey:`/`ls:` actions the fork adds. **Ticks matter**: kanata's
  state machine only flushes deferred output as time advances, so cases
  without `t:` steps can observe zero events.
- `expectedEvents` are exact tokens _without_ the `out:` prefix. Comparison is
  exact and ordered.
- Per case the tool writes `input` to a temp file under
  `.test-agent/kanata-tools/run-*/` and runs
  `simulator -c CONFIG -s TEMPFILE`, one fresh invocation per case (the
  simulator builds fresh state per `-s` file). The run directory is removed
  afterwards (`--keep-temp` retains it).
- **`-o`/`--out` is never passed** — that flag makes the simulator overwrite
  its input file. A `--simulator` whose basename is exactly `kanata` is
  refused; this tool only ever runs the pure simulator, never the live
  remapper (human config validation stays `kanata --check --cfg …`).

Output vocabulary the parser recognizes (`^out:` lines only):
`out:↓PgUp` / `out:↑H` key events (key names are KeyCode spellings:
`PgUp`, `PgDown`, `LAlt`, `LGui`, `H`…). Ignored: the fork simulator's stray
`42` debug lines, `t:100ms` markers, unicode/mouse/code/raw variants
(`outU:`, `out🖲:`, `out-code:`, `out-raw:`, `scroll:`), log lines, and the
stderr summary table — so a case with unicode/mouse output will show those
events only as an unexpected-pass/mismatch; extend `parseSimulatorOutput`
before asserting on them.

Exit codes: 0 all passed, 1 usage/contract error, 2 any case mismatch,
3 any case errored (simulator crash or deadline kill).

The default simulator is the existing debug build at
`/usr/local/src/kanata-git/repo/target/debug/kanata_simulated_input`
(a fork checkout; its `--help` documents `-c`/`-s`/`-o`). Pass `--simulator`
to pin another build explicitly.

Import API:

```ts
import { loadCases, parseSimulatorOutput, runSimulations } from "./kanata/tools/simulate.ts";
```

## Tests

### Output definitions versus optional gesture controller

`fixtures/blueturn-outputs.kbd` defines the three output layers using only
`pgup pgdn` as physical inputs. It is usable by itself: no chord interception,
no gesture recognition delay, but the layers remain externally selectable.
The output-only cases use simulator `ls:` commands to model external selection;
these commands are **not additional hardware inputs**.

`fixtures/blueturn-layers.kbd` includes those same definitions plus
`blueturn-gesture.kbd`, the optional both-pedal controller. Five controller cases
and four output-only cases exercise both entrypoints. None is installed or
registered with CONFIG. Their relative includes are fixture-local; production
receiver stanzas require validated absolute paths.

This demonstrates independently selectable **config contributions**. Toggling
the gesture live as a runtime overlay, or reconciling a watched file's ordered
overlay stack, is separate [Kanata source work](/design/kanata-layer-report/index.md),
not something these fixtures claim to implement.

`kanata/tests/` uses vitest with local fake TCP servers (success amid
unsolicited traffic, fragmentation, timeout, refusal, daemon errors, early
close, invalid lines, read-budget overflow, CLI end-to-end) and deterministic
fake simulators (exact match, mismatch diagnostics, deadline kill, scratch
cleanup, the `-o`/`kanata` guards). The final describe block runs the real
simulator against `kanata/fixtures/` when both exist — it skips otherwise;
the parent owns those fixtures.

## Layout & provenance

- `kanata/tools/protocol.ts` — the shared bounded TCP client (framing,
  deadline, read budget, error mapping) behind every status query.
- `kanata/tools/status.ts`, `kanata/tools/simulate.ts` — the tools (direct
  `node file.ts` execution; no build step, no dependencies beyond node).
- `kanata/tests/*.test.ts` — vitest suites.
- `kanata/tsconfig.json` — isolated tsgo typecheck (extends the root config).
- `kanata/fixtures/` — inert interaction fixtures, not enrolled/installed keymaps.
- `.test-agent/kanata-tools/` — gitignored scratch (see its README).

Knowledge-note convention for this repo asks for contributing sessions:
this tooling was written by opencode session
`opencode://ses_e9af75db6ffeGTiupmiWC7KRPK`, which also
verified the live TCP protocol against `/usr/local/src/kanata-git/repo`
sources (`src/tcp_server.rs`, `tcp_protocol/src/lib.rs`) and the simulator's
actual stdout/stderr shapes, and later added the `--list`/`queryLayerNames`
known-layers mode on top of the extracted `protocol.ts` client.

The parent session `opencode://ses_e9af7a661ffeaagXzuUaJeP4IM` contributed the
Page Up/Down-only BlueTurn fixture and private-endpoint deployment integration;
the operator has not selected that fixture as the live pedal mapping.
