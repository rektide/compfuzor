#!/usr/bin/env node
/**
 * kanata/tools/status.ts — read-only queries against a kanata daemon's TCP
 * control server: the CURRENT ACTIVE layer (default) or the daemon's KNOWN
 * LAYERS (`--list`).
 *
 * Usage (see `--help` for the full text):
 *
 *   node kanata/tools/status.ts --address 127.0.0.1:10000 [--timeout-ms 2000] [--json]
 *   node kanata/tools/status.ts --address 127.0.0.1:10000 --list [--json]
 *
 * The address is REQUIRED and has no default. An endpoint may live inside a
 * private network namespace; this tool never starts, stops, or enables services.
 * Each mode sends exactly one request — `{"RequestCurrentLayerName":{}}` or
 * `{"RequestLayerNames":{}}` — and reports the daemon's live answer. The
 * default mode reports the live active layer (which may be a transient layer
 * held by a key), NOT the persisted/default layer; `--list` reports every
 * layer in the loaded config, in daemon-reported order. It has no
 * layer-changing command.
 *
 * Importable API:
 *
 *   import { queryCurrentLayerName, queryLayerNames } from "./tools/status.ts";
 *   const active = await queryCurrentLayerName("127.0.0.1:10000");
 *   const known = await queryLayerNames("127.0.0.1:10000");
 */

import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_TIMEOUT_MS,
  MAX_TIMEOUT_MS,
  isRecord,
  parseAddress,
  preview,
  queryKanata,
  type Classification,
  type ProtocolFailure,
  type ProtocolFailureKind,
} from "./protocol.ts";

export { parseAddress } from "./protocol.ts";
export type { ParsedAddress } from "./protocol.ts";
export { DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS, DEFAULT_MAX_BUFFER_BYTES } from "./protocol.ts";

/** The request line the default (current-layer) mode sends. Externally tagged, per kanata's tcp_protocol. */
export const REQUEST_CURRENT_LAYER_NAME: string = '{"RequestCurrentLayerName":{}}';
/** The request line `--list` mode sends. */
export const REQUEST_LAYER_NAMES: string = '{"RequestLayerNames":{}}';

export type LayerQueryOk = {
  available: true;
  /** Live active layer name reported by the daemon (not the persisted default). */
  layer: string;
};

export type LayerQueryFailureKind = ProtocolFailureKind;
export type LayerQueryFailure = ProtocolFailure;

export type LayerQueryResult = LayerQueryOk | LayerQueryFailure;

export type LayerNamesQueryOk = {
  available: true;
  /** Every layer in the daemon's loaded config, in daemon-reported order. */
  layers: string[];
};

export type LayerNamesQueryResult = LayerNamesQueryOk | LayerQueryFailure;

export type LayerQueryOptions = {
  /** Overall deadline (ms) for connect plus response. Bounded to MAX_TIMEOUT_MS by the CLI. */
  timeoutMs?: number;
  /** Bound on bytes read while filtering unsolicited messages. Default 1 MiB. */
  maxBufferBytes?: number;
};

function classifyCurrentLayerName(message: unknown): Classification<string> {
  if (isRecord(message) && "CurrentLayerName" in message) {
    const body = message["CurrentLayerName"];
    if (isRecord(body) && typeof body["name"] === "string") {
      return { type: "ok", value: body["name"] };
    }
    return {
      type: "fail",
      failure: {
        available: false,
        kind: "protocol",
        message: `malformed CurrentLayerName response: ${preview(JSON.stringify(message))}`,
      },
    };
  }
  return { type: "ignore" };
}

function classifyLayerNames(message: unknown): Classification<string[]> {
  if (isRecord(message) && "LayerNames" in message) {
    const body = message["LayerNames"];
    const names = isRecord(body) ? body["names"] : undefined;
    if (Array.isArray(names) && names.every((name: unknown): boolean => typeof name === "string")) {
      return { type: "ok", value: names as string[] };
    }
    return {
      type: "fail",
      failure: {
        available: false,
        kind: "protocol",
        message: `malformed LayerNames response: ${preview(JSON.stringify(message))}`,
      },
    };
  }
  return { type: "ignore" };
}

/**
 * Connect to an explicitly given kanata TCP server, send the read-only
 * RequestCurrentLayerName query, and resolve with the daemon's current active
 * layer. Never rejects with anything but a TypeError for a malformed address
 * (delivered as a rejection, not a sync throw); daemon/network failures are
 * values, not exceptions.
 */
export async function queryCurrentLayerName(
  address: string,
  options: LayerQueryOptions = {},
): Promise<LayerQueryResult> {
  const outcome = await queryKanata<string>(
    address,
    {
      request: REQUEST_CURRENT_LAYER_NAME,
      responseLabel: "CurrentLayerName",
      timeoutMs: options.timeoutMs,
      maxBufferBytes: options.maxBufferBytes,
    },
    classifyCurrentLayerName,
  );
  return outcome.available ? { available: true, layer: outcome.value } : outcome;
}

/**
 * Connect to an explicitly given kanata TCP server, send the read-only
 * RequestLayerNames query, and resolve with the daemon's known layers (every
 * layer in its loaded config, in daemon-reported order). Failure contract
 * matches queryCurrentLayerName.
 */
export async function queryLayerNames(
  address: string,
  options: LayerQueryOptions = {},
): Promise<LayerNamesQueryResult> {
  const outcome = await queryKanata<string[]>(
    address,
    {
      request: REQUEST_LAYER_NAMES,
      responseLabel: "LayerNames",
      timeoutMs: options.timeoutMs,
      maxBufferBytes: options.maxBufferBytes,
    },
    classifyLayerNames,
  );
  return outcome.available ? { available: true, layers: outcome.value } : outcome;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

export type StatusCliOptions = {
  address: string;
  timeoutMs: number;
  json: boolean;
  /** List the daemon's known layers instead of querying the current active layer. */
  list: boolean;
};

export type ParseOk<T> = { ok: true; value: T };
export type ParseFailure = { ok: false; error: string };
export type ParseResult<T> = ParseOk<T> | ParseFailure;

export const STATUS_HELP: string = `kanata status — read-only queries of a kanata daemon's TCP server

Modes (mutually exclusive; default: current active layer):
  (default)  current ACTIVE layer the daemon is in right now
  --list     every KNOWN layer in the daemon's loaded config

Usage:
  status.ts --address HOST:PORT [--timeout-ms N] [--json]
  status.ts --address HOST:PORT --list [--timeout-ms N] [--json]

Options:
  -a, --address HOST:PORT   kanata TCP server to query (REQUIRED — no default;
                            accepts 127.0.0.1:10000, localhost:10000, [::1]:10000)
  -t, --timeout-ms N        overall deadline for connect+response
                            (default ${DEFAULT_TIMEOUT_MS}, max ${MAX_TIMEOUT_MS})
      --list                list known layers instead of the current active layer
      --json                machine-readable result on stdout
  -h, --help                this text

Protocol (kanata tcp_protocol, newline-delimited JSON):
  default mode sends:  {"RequestCurrentLayerName":{}}
  and resolves on:     {"CurrentLayerName":{"name":"<layer>"}}
  --list mode sends:   {"RequestLayerNames":{}}
  and resolves on:     {"LayerNames":{"names":["<layer>",…]}}
  unsolicited traffic is filtered in both modes: the connect-time
  {"LayerChange":{"new":…}} announcement, later LayerChange/MessagePush/
  HoldActivated/TapActivated/ConfigFileReload events, unrelated responses,
  and {"status":"Ok"} acks. A daemon {"Error":{"msg":…}} or
  {"status":"Error"} line is reported as an error. A LayerNames reply must
  carry a names array of strings; anything else is a protocol error.

Semantics:
  default reports the daemon's LIVE ACTIVE layer — the layer the state
  machine is in right now (possibly a transient layer held by a key) — NOT
  the persisted default/base layer from the config. --list reports the
  config's full layer set in daemon-reported order; it is a different
  question from which layer is active. There is no layer-changing command
  here. An endpoint may live inside a private network namespace; query it
  from that namespace. If nothing answers, report "unavailable", never a
  guessed layer. This tool never starts or enables services.

Exit codes:
  0  success (result printed)
  1  usage error (bad/missing arguments)
  2  unavailable (connection refused / unreachable)
  3  timeout
  4  protocol or daemon error (Error response, malformed line, early close)`;

/** Parse CLI arguments for the status tool. `--help` is reported as ok with a help flag. */
export function parseStatusArgs(
  argv: readonly string[],
): ParseResult<StatusCliOptions & { help: boolean }> {
  const value: StatusCliOptions & { help: boolean } = {
    address: "",
    timeoutMs: DEFAULT_TIMEOUT_MS,
    json: false,
    list: false,
    help: false,
  };
  const need = (flag: string, i: number): string => {
    const next = argv[i + 1];
    if (next === undefined) throw new Error(`${flag} requires a value`);
    return next;
  };
  try {
    for (let i = 0; i < argv.length; i++) {
      const arg = argv[i];
      if (arg === "-h" || arg === "--help") {
        value.help = true;
      } else if (arg === "-a" || arg === "--address") {
        value.address = need(arg, i++);
      } else if (arg === "-t" || arg === "--timeout-ms") {
        const text = need(arg, i++);
        if (!/^\d+$/.test(text)) throw new Error(`--timeout-ms expects an integer, got: ${text}`);
        const parsed = Number.parseInt(text, 10);
        if (parsed < 1 || parsed > MAX_TIMEOUT_MS) {
          throw new Error(`--timeout-ms must be 1..${MAX_TIMEOUT_MS}, got: ${text}`);
        }
        value.timeoutMs = parsed;
      } else if (arg === "--list") {
        value.list = true;
      } else if (arg === "--json") {
        value.json = true;
      } else {
        throw new Error(`unknown argument: ${arg}`);
      }
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  if (!value.help && value.address === "") {
    return { ok: false, error: "--address is required (there is no default daemon address)" };
  }
  return { ok: true, value };
}

function exitCodeFor(kind: LayerQueryFailureKind): number {
  if (kind === "refused" || kind === "unreachable") return 2;
  if (kind === "timeout") return 3;
  return 4;
}

function hintFor(failure: LayerQueryFailure): string | null {
  if (failure.kind === "refused" || failure.kind === "unreachable") {
    return `check the endpoint address and network namespace; this tool never enables services`;
  }
  if (failure.kind === "timeout") {
    return `no usable response before the deadline; check reachability and daemon responsiveness`;
  }
  return null;
}

/** Run the status CLI against `argv` (no process name). Returns the exit code; never throws. */
export async function runCli(argv: readonly string[]): Promise<number> {
  const parsed = parseStatusArgs(argv);
  if (!parsed.ok) {
    process.stderr.write(`error: ${parsed.error}\n\n${STATUS_HELP}\n`);
    return 1;
  }
  if (parsed.value.help) {
    process.stdout.write(`${STATUS_HELP}\n`);
    return 0;
  }
  const { address, timeoutMs, json, list } = parsed.value;
  if (parseAddress(address) === null) {
    process.stderr.write(
      `error: invalid --address (expected HOST:PORT or [v6]:PORT): ${address}\n`,
    );
    return 1;
  }

  if (list) {
    const result = await queryLayerNames(address, { timeoutMs });
    if (result.available) {
      if (json) {
        process.stdout.write(
          `${JSON.stringify({ available: true, layers: result.layers }, null, 2)}\n`,
        );
      } else {
        process.stdout.write(`known layers (${result.layers.length}):\n`);
        for (const layer of result.layers) {
          process.stdout.write(`  ${layer}\n`);
        }
        process.stdout.write(`(every layer in the daemon's loaded config, in reported order)\n`);
      }
      return 0;
    }
    if (json) {
      process.stdout.write(
        `${JSON.stringify({ available: false, kind: result.kind, message: result.message }, null, 2)}\n`,
      );
    } else {
      process.stderr.write(`unavailable (${result.kind}): ${result.message}\n`);
      const hint = hintFor(result);
      if (hint !== null) process.stderr.write(`${hint}\n`);
    }
    return exitCodeFor(result.kind);
  }

  const result = await queryCurrentLayerName(address, { timeoutMs });
  if (result.available) {
    if (json) {
      process.stdout.write(
        `${JSON.stringify({ available: true, layer: result.layer }, null, 2)}\n`,
      );
    } else {
      process.stdout.write(`current active layer: ${result.layer}\n`);
      process.stdout.write(`(live active layer from the daemon, not the persisted default)\n`);
    }
    return 0;
  }
  if (json) {
    process.stdout.write(
      `${JSON.stringify({ available: false, kind: result.kind, message: result.message }, null, 2)}\n`,
    );
  } else {
    process.stderr.write(`unavailable (${result.kind}): ${result.message}\n`);
    const hint = hintFor(result);
    if (hint !== null) process.stderr.write(`${hint}\n`);
  }
  return exitCodeFor(result.kind);
}

// Direct-invocation detection: compare the realpath of argv[1] with this module
// so importing the library never runs the CLI. Async realpath per repo convention.
function detectInvocation(argv1: string): Promise<boolean> {
  return realpath(argv1)
    .then((invoked) =>
      realpath(fileURLToPath(import.meta.url)).then((self): boolean => invoked === self),
    )
    .catch((): boolean => false);
}

if (process.argv[1] !== undefined) {
  void detectInvocation(process.argv[1])
    .then(async (isMain): Promise<void> => {
      if (!isMain) return;
      process.exitCode = await runCli(process.argv.slice(2));
    })
    .catch((error: unknown): void => {
      process.stderr.write(
        `unexpected failure: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      process.exitCode = 1;
    });
}
