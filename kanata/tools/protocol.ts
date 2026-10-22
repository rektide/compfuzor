/**
 * kanata/tools/protocol.ts — shared bounded TCP client for kanata's
 * newline-delimited-JSON control protocol (tcp_protocol crate).
 *
 * One connection carries unsolicited traffic alongside replies: a
 * connect-time `{"LayerChange":{"new":…}}` announcement, later layer-change
 * events, MessagePush/HoldActivated/TapActivated/ConfigFileReload events,
 * unrelated responses, and `{"status":"Ok"}` acks. This client owns the
 * framing rules every query shares — explicit address (no default endpoint),
 * single deadline, bounded read budget, fragment-safe line reassembly,
 * non-JSON/oversize rejection, close-before-response, socket error mapping —
 * and lets each query plug in a classifier for the one reply shape it wants.
 * Daemon `{"Error":…}` / `{"status":"Error"}` lines fail every query.
 */

import { createConnection } from "node:net";

export const DEFAULT_TIMEOUT_MS: number = 2_000;
export const MAX_TIMEOUT_MS: number = 30_000;
/** Cap on bytes read while filtering unsolicited traffic (connect-time LayerChange, events, acks). */
export const DEFAULT_MAX_BUFFER_BYTES: number = 1_048_576;

export type ProtocolFailureKind =
  | "refused" // ECONNREFUSED — nothing is listening at the address
  | "unreachable" // DNS/routing failures (ENOTFOUND, EAI_AGAIN, EHOSTUNREACH, ENETUNREACH, ...)
  | "timeout" // deadline elapsed before a usable response
  | "closed" // peer closed the connection before answering
  | "error" // daemon replied with an Error message
  | "protocol"; // malformed or unusable response traffic

export type ProtocolFailure = {
  available: false;
  kind: ProtocolFailureKind;
  message: string;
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

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function preview(text: string, limit = 160): string {
  const flat = text.replaceAll("\n", "\\n");
  return flat.length > limit ? `${flat.slice(0, limit)}…` : flat;
}

/**
 * Classify daemon-level error messages common to every query: an
 * `{"Error":{"msg":…}}` or `{"status":"Error","msg":…}` line. Returns null
 * for anything else.
 */
export function classifyDaemonErrors(message: Record<string, unknown>): ProtocolFailure | null {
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

/** What a query classifier decides about one decoded server message. */
export type Classification<T> =
  | { type: "ignore" } // unsolicited traffic or another query's reply
  | { type: "ok"; value: T } // the reply this query wants
  | { type: "fail"; failure: ProtocolFailure }; // a reply with the right key, wrong shape

export type QueryRequest = {
  /** Full request line body (no trailing newline), e.g. `{"RequestLayerNames":{}}`. */
  request: string;
  /** Reply name used in timeout/close messages, e.g. `LayerNames`. */
  responseLabel: string;
  timeoutMs?: number;
  maxBufferBytes?: number;
};

export type QueryOutcome<T> = { available: true; value: T } | ProtocolFailure;

/**
 * Connect to an explicitly given kanata TCP server, send one request line,
 * and resolve with the first reply the classifier accepts. Never rejects
 * with anything but a TypeError for a malformed address (delivered as a
 * rejection, not a sync throw); daemon/network failures are values.
 */
export function queryKanata<T>(
  address: string,
  request: QueryRequest,
  classify: (message: unknown) => Classification<T>,
): Promise<QueryOutcome<T>> {
  const timeoutMs: number = request.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes: number = request.maxBufferBytes ?? DEFAULT_MAX_BUFFER_BYTES;
  const parsed = parseAddress(address);
  if (parsed === null) {
    return Promise.reject(
      new TypeError(`invalid --address (expected HOST:PORT or [v6]:PORT): ${address}`),
    );
  }
  const { host, port } = parsed;

  return new Promise<QueryOutcome<T>>((resolve) => {
    let settled = false;
    let pending: Buffer = Buffer.alloc(0);
    let bytesRead = 0;

    const socket = createConnection({ host, port });

    const finish = (outcome: QueryOutcome<T>): void => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      socket.destroy();
      resolve(outcome);
    };

    const deadline = setTimeout((): void => {
      finish({
        available: false,
        kind: "timeout",
        message: `no ${request.responseLabel} response within ${timeoutMs} ms`,
      });
    }, timeoutMs);

    socket.on("connect", (): void => {
      socket.write(`${request.request}\n`);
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
        if (!isRecord(message)) {
          finish({
            available: false,
            kind: "protocol",
            message: `non-object response line: ${preview(JSON.stringify(message))}`,
          });
          return;
        }
        const failure = classifyDaemonErrors(message);
        if (failure !== null) {
          finish(failure);
          return;
        }
        const verdict = classify(message);
        if (verdict.type === "ok") {
          finish({ available: true, value: verdict.value });
          return;
        }
        if (verdict.type === "fail") {
          finish(verdict.failure);
          return;
        }
      }
    });

    socket.on("close", (): void => {
      finish({
        available: false,
        kind: "closed",
        message: `connection closed before ${request.responseLabel} response`,
      });
    });

    socket.on("error", (err: NodeJS.ErrnoException): void => {
      finish(classifySocketError(err, host, port));
    });
  });
}

function classifySocketError(
  err: NodeJS.ErrnoException,
  host: string,
  port: number,
): ProtocolFailure {
  if (err.code === "ECONNREFUSED") {
    return {
      available: false,
      kind: "refused",
      message: `connection refused at ${host}:${port} — no kanata TCP server is listening there`,
    };
  }
  return {
    available: false,
    kind: "unreachable",
    message: `could not reach ${host}:${port}: ${err.code ?? err.message}`,
  };
}
