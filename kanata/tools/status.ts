#!/usr/bin/env node
/**
 * kanata/tools/status.ts — read-only query for a kanata daemon's CURRENT ACTIVE
 * layer over its optional TCP server.
 *
 * Usage (see `--help` for the full text):
 *
 *   node kanata/tools/status.ts --address 127.0.0.1:10000 [--timeout-ms 2000] [--json]
 *
 * The address is REQUIRED and has no default. An endpoint may live inside a
 * private network namespace; this tool never starts, stops, or enables services. It sends
 * exactly one request — `{"RequestCurrentLayerName":{}}` — and reports the
 * daemon's live active layer (which may be a transient layer held by a key),
 * NOT the persisted/default layer. It has no layer-changing command.
 *
 * Importable API:
 *
 *   import { queryCurrentLayerName } from "./tools/status.ts";
 *   const result = await queryCurrentLayerName("127.0.0.1:10000");
 *   if (result.available) console.log(result.layer);
 */

import { createConnection } from "node:net";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/** The single request line this tool ever sends. Externally tagged, per kanata's tcp_protocol. */
export const REQUEST_CURRENT_LAYER_NAME: string = '{"RequestCurrentLayerName":{}}';

export const DEFAULT_TIMEOUT_MS: number = 2_000;
export const MAX_TIMEOUT_MS: number = 30_000;
/** Cap on bytes read while filtering unsolicited traffic (connect-time LayerChange, events, acks). */
export const DEFAULT_MAX_BUFFER_BYTES: number = 1_048_576;

export type LayerQueryOk = {
  available: true;
  /** Live active layer name reported by the daemon (not the persisted default). */
  layer: string;
};

export type LayerQueryFailureKind =
  | "refused" // ECONNREFUSED — nothing is listening at the address
  | "unreachable" // DNS/routing failures (ENOTFOUND, EAI_AGAIN, EHOSTUNREACH, ENETUNREACH, ...)
  | "timeout" // deadline elapsed before a usable response
  | "closed" // peer closed the connection before answering
  | "error" // daemon replied with an Error message
  | "protocol"; // malformed or unusable response traffic

export type LayerQueryFailure = {
  available: false;
  kind: LayerQueryFailureKind;
  message: string;
};

export type LayerQueryResult = LayerQueryOk | LayerQueryFailure;

export type LayerQueryOptions = {
  /** Overall deadline (ms) for connect plus response. Bounded to MAX_TIMEOUT_MS by the CLI. */
  timeoutMs?: number;
  /** Bound on bytes read while filtering unsolicited messages. Default 1 MiB. */
  maxBufferBytes?: number;
};

export type ParsedAddress = { host: string; port: number };

/**
 * Parse an explicit `HOST:PORT` address. Accepts IPv4 hosts, named hosts, and
 * bracketed IPv6 (`[::1]:10000`). Returns null when the shape is wrong; there
 * is deliberately NO default address.
 */
export function parseAddress(address: string): ParsedAddress | null {
  const trimmed = address.trim();
  let host: string;
  let portText: string;
  if (trimmed.startsWith("[")) {
    const close = trimmed.indexOf("]");
    if (close === -1) return null;
    host = trimmed.slice(1, close);
    const rest = trimmed.slice(close + 1);
    if (!rest.startsWith(":")) return null;
    portText = rest.slice(1);
  } else {
    const colon = trimmed.lastIndexOf(":");
    if (colon === -1) return null;
    host = trimmed.slice(0, colon);
    portText = trimmed.slice(colon + 1);
  }
  if (host.length === 0) return null;
  if (!/^\d+$/.test(portText)) return null;
  const port: number = Number.parseInt(portText, 10);
  if (port < 1 || port > 65_535) return null;
  return { host, port };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function preview(text: string, limit = 160): string {
  const flat = text.replaceAll("\n", "\\n");
  return flat.length > limit ? `${flat.slice(0, limit)}…` : flat;
}

/**
 * Classify one decoded server line. Returns null for messages this query
 * ignores — kanata pushes unsolicited traffic on the same connection:
 * the connect-time `LayerChange`, later `LayerChange`s, `MessagePush`,
 * `HoldActivated`/`TapActivated`, `ConfigFileReload`, unrelated responses
 * (`LayerNames`, `FakeKeyNames`, `CurrentLayerInfo`, `HelloOk`,
 * `ReloadResult`), and `{"status":"Ok"}` acks.
 */
function classifyMessage(message: unknown): LayerQueryResult | null {
  if (!isRecord(message)) {
    return {
      available: false,
      kind: "protocol",
      message: `non-object response line: ${preview(JSON.stringify(message))}`,
    };
  }
  if ("CurrentLayerName" in message) {
    const body = message["CurrentLayerName"];
    if (isRecord(body) && typeof body["name"] === "string") {
      return { available: true, layer: body["name"] };
    }
    return {
      available: false,
      kind: "protocol",
      message: `malformed CurrentLayerName response: ${preview(JSON.stringify(message))}`,
    };
  }
  if ("Error" in message) {
    const body = message["Error"];
    const msg =
      isRecord(body) && typeof body["msg"] === "string" ? body["msg"] : JSON.stringify(body);
    return { available: false, kind: "error", message: `daemon error: ${msg}` };
  }
  if (message["status"] === "Error") {
    const msg =
      typeof message["msg"] === "string" ? message["msg"] : JSON.stringify(message["msg"]);
    return { available: false, kind: "error", message: `daemon error: ${msg}` };
  }
  return null;
}

function classifySocketError(
  err: NodeJS.ErrnoException,
  host: string,
  port: number,
): LayerQueryFailure {
  if (err.code === "ECONNREFUSED") {
    return {
      available: false,
      kind: "refused",
      message: `connection refused at ${host}:${port} — no kanata TCP server is listening there`,
    };
  }
  const kind: LayerQueryFailureKind = "unreachable";
  return {
    available: false,
    kind,
    message: `could not reach ${host}:${port}: ${err.code ?? err.message}`,
  };
}

/**
 * Connect to an explicitly given kanata TCP server, send the read-only
 * RequestCurrentLayerName query, and resolve with the daemon's current active
 * layer. Never rejects with anything but a TypeError for a malformed address
 * (delivered as a rejection, not a sync throw); daemon/network failures are
 * values, not exceptions.
 */
export function queryCurrentLayerName(
  address: string,
  options: LayerQueryOptions = {},
): Promise<LayerQueryResult> {
  const timeoutMs: number = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes: number = options.maxBufferBytes ?? DEFAULT_MAX_BUFFER_BYTES;
  const parsed = parseAddress(address);
  if (parsed === null) {
    return Promise.reject(
      new TypeError(`invalid --address (expected HOST:PORT or [v6]:PORT): ${address}`),
    );
  }
  const { host, port } = parsed;

  return new Promise<LayerQueryResult>((resolve) => {
    let settled = false;
    let pending: Buffer = Buffer.alloc(0);
    let bytesRead = 0;

    const socket = createConnection({ host, port });

    const finish = (result: LayerQueryResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      socket.destroy();
      resolve(result);
    };

    const deadline = setTimeout((): void => {
      finish({
        available: false,
        kind: "timeout",
        message: `no CurrentLayerName response within ${timeoutMs} ms`,
      });
    }, timeoutMs);

    socket.on("connect", (): void => {
      socket.write(`${REQUEST_CURRENT_LAYER_NAME}\n`);
    });

    socket.on("data", (chunk: Buffer): void => {
      bytesRead += chunk.length;
      if (bytesRead > maxBytes) {
        finish({
          available: false,
          kind: "protocol",
          message: `exceeded ${maxBytes} byte read budget while filtering unsolicited messages`,
        });
        return;
      }
      pending = Buffer.concat([pending, chunk]);
      let newline = pending.indexOf(0x0a);
      while (newline !== -1) {
        const line = pending.subarray(0, newline).toString("utf8").trimEnd();
        pending = pending.subarray(newline + 1);
        newline = pending.indexOf(0x0a);
        if (line.length === 0) continue;
        let message: unknown;
        try {
          message = JSON.parse(line);
        } catch {
          finish({
            available: false,
            kind: "protocol",
            message: `non-JSON response line: ${preview(line)}`,
          });
          return;
        }
        const outcome = classifyMessage(message);
        if (outcome !== null) {
          finish(outcome);
          return;
        }
      }
    });

    socket.on("close", (): void => {
      finish({
        available: false,
        kind: "closed",
        message: "connection closed before CurrentLayerName response",
      });
    });

    socket.on("error", (err: NodeJS.ErrnoException): void => {
      finish(classifySocketError(err, host, port));
    });
  });
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

export type StatusCliOptions = {
  address: string;
  timeoutMs: number;
  json: boolean;
};

export type ParseOk<T> = { ok: true; value: T };
export type ParseFailure = { ok: false; error: string };
export type ParseResult<T> = ParseOk<T> | ParseFailure;

export const STATUS_HELP: string = `kanata status — read-only query of a kanata daemon's CURRENT ACTIVE layer

Usage:
  status.ts --address HOST:PORT [--timeout-ms N] [--json]

Options:
  -a, --address HOST:PORT   kanata TCP server to query (REQUIRED — no default;
                            accepts 127.0.0.1:10000, localhost:10000, [::1]:10000)
  -t, --timeout-ms N        overall deadline for connect+response
                            (default ${DEFAULT_TIMEOUT_MS}, max ${MAX_TIMEOUT_MS})
      --json                machine-readable result on stdout
  -h, --help                this text

Protocol (kanata tcp_protocol, newline-delimited JSON):
  this tool sends exactly one line:  {"RequestCurrentLayerName":{}}
  and resolves on the response:      {"CurrentLayerName":{"name":"<layer>"}}
  unsolicited traffic is filtered: the connect-time {"LayerChange":{"new":…}}
  announcement, later LayerChange/MessagePush/HoldActivated/TapActivated/
  ConfigFileReload events, unrelated responses, and {"status":"Ok"} acks.
  A daemon {"Error":{"msg":…}} or {"status":"Error"} line is reported as an error.

Semantics:
  reports the daemon's LIVE ACTIVE layer — the layer the state machine is in
  right now (possibly a transient layer held by a key) — NOT the persisted
  default/base layer from the config. There is no layer-changing command here.
  An endpoint may live inside a private network namespace; query it from that
  namespace. If nothing answers, report "unavailable", never a guessed layer.
  This tool never starts or enables services.

Exit codes:
  0  success (layer printed)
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
  const { address, timeoutMs, json } = parsed.value;
  if (parseAddress(address) === null) {
    process.stderr.write(
      `error: invalid --address (expected HOST:PORT or [v6]:PORT): ${address}\n`,
    );
    return 1;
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
