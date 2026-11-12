#!/usr/bin/env -S node --strip-types
/** Dependency-free receiver for Sensel Morph OSC and WebSocket bridges. */
import { createSocket } from "node:dgram";
import { realpath } from "node:fs/promises";
import { isIP } from "node:net";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const USAGE = `Usage: sensel-watch.ts <osc|ws> [options]

  osc                 BIND a UDP receiver (the bridge sends to this address)
  ws                  Connect a WebSocket client to ws://HOST:PORT/
  --host HOST         Bind/connect host (default: 127.0.0.1)
  --port PORT         UDP/TCP port (default: osc 1560, ws 1561)
  --filter SUBSTRING  Match OSC address or raw WS text (case-sensitive).
                      With a filter, WS binary frames are excluded.
  --limit N           Exit successfully after N dumped messages (positive integer)
  --help, -h          Show this help

Each stdout line has a sequence number and monotonic elapsed seconds.
OSC bundles are expanded into messages; --limit counts messages, not datagrams.
WS JSON is compacted with type first when present. Binary payloads are summarized.
Diagnostics go to stderr. Ctrl-C / SIGTERM stops the watcher, not the bridge.`;

type Options = {
  mode: "osc" | "ws";
  host: string;
  port: number;
  filter?: string;
  limit?: number;
};

function positiveInteger(value: string, name: string, max = Number.MAX_SAFE_INTEGER): number {
  if (!/^[0-9]+$/.test(value)) throw new Error(`${name} must be a positive integer`);
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 1 || result > max) {
    throw new Error(`${name} must be between 1 and ${max}`);
  }
  return result;
}

function options(): Options | undefined {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    strict: true,
    options: {
      host: { type: "string", default: "127.0.0.1" },
      port: { type: "string" },
      filter: { type: "string" },
      limit: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const [mode] = positionals;
  if (positionals.length !== 1 || (mode !== "osc" && mode !== "ws")) {
    throw new Error("provide exactly one mode: osc or ws (see --help)");
  }
  if (!values.host.trim()) throw new Error("--host must not be empty");
  return {
    mode,
    host: values.host,
    port: values.port === undefined ? (mode === "osc" ? 1560 : 1561) : positiveInteger(values.port, "--port", 65535),
    filter: values.filter,
    limit: values.limit === undefined ? undefined : positiveInteger(values.limit, "--limit"),
  };
}

function preview(bytes: Buffer): string {
  return `[blob ${bytes.length} bytes: ${bytes.subarray(0, 16).toString("hex")}${bytes.length > 16 ? "…" : ""}]`;
}

/** A cursor local to a message/element: never read into a neighboring element. */
class OscReader {
  bytes: Buffer;
  offset = 0;

  constructor(bytes: Buffer) {
    this.bytes = bytes;
  }

  take(length: number): Buffer {
    if (length < 0 || this.offset + length > this.bytes.length) {
      throw new Error(`truncated OSC data at byte ${this.offset} (need ${length})`);
    }
    const value = this.bytes.subarray(this.offset, this.offset + length);
    this.offset += length;
    return value;
  }

  int32(): number {
    return this.take(4).readInt32BE();
  }

  string(): string {
    const start = this.offset;
    const end = this.bytes.indexOf(0, start);
    if (end < 0) throw new Error(`unterminated OSC string at byte ${start}`);
    const paddedLength = Math.ceil((end - start + 1) / 4) * 4;
    const value = this.take(paddedLength);
    if (value.subarray(end - start).some((byte) => byte !== 0)) {
      throw new Error(`nonzero OSC string padding at byte ${end}`);
    }
    return value.subarray(0, end - start).toString("utf8");
  }

  blob(): Buffer {
    const length = this.int32();
    if (length < 0) throw new Error("negative OSC blob length");
    const bytes = this.take(length);
    const padding = this.take((4 - (length % 4)) % 4);
    if (padding.some((byte) => byte !== 0)) throw new Error("nonzero OSC blob padding");
    return bytes;
  }
}

type OscMessage = { address: string; args: string[]; timetags: string[] };

/** OSC uses big-endian words. Bundle timetags are preserved, not scheduled. */
function* decodeOsc(bytes: Buffer, timetags: string[] = [], depth = 0): Generator<OscMessage> {
  if (depth > 32) throw new Error("OSC bundle nesting exceeds 32 levels");
  if (bytes.length === 0 || bytes.length % 4 !== 0) throw new Error("OSC packet size is not a positive multiple of 4");
  const reader = new OscReader(bytes);
  const address = reader.string();
  if (address === "#bundle") {
    const timetag = reader.take(8).toString("hex");
    const nestedTimetags = [...timetags, timetag === "0000000000000001" ? "immediate" : `0x${timetag}`];
    while (reader.offset < bytes.length) {
      const length = reader.int32();
      if (length <= 0 || length % 4 !== 0) throw new Error(`invalid OSC bundle element length ${length}`);
      yield* decodeOsc(reader.take(length), nestedTimetags, depth + 1);
    }
    return;
  }
  if (!address.startsWith("/")) throw new Error(`invalid OSC address ${JSON.stringify(address)}`);
  const tags = reader.string();
  if (!tags.startsWith(",")) throw new Error("OSC typetag string must begin with a comma");
  const args: string[] = [];
  for (const tag of tags.slice(1)) {
    switch (tag) {
      case "i": args.push(String(reader.int32())); break;
      // python-osc promotes large Morph timestamps to signed int64.
      case "h": args.push(String(reader.take(8).readBigInt64BE())); break;
      case "f": args.push(String(reader.take(4).readFloatBE())); break;
      case "d": args.push(String(reader.take(8).readDoubleBE())); break;
      case "s": args.push(JSON.stringify(reader.string())); break;
      case "b": args.push(preview(reader.blob())); break;
      case "T": args.push("true"); break;
      case "F": args.push("false"); break;
      case "N": args.push("null"); break;
      case "I": args.push("Impulse"); break;
      default: throw new Error(`unsupported OSC typetag ${JSON.stringify(tag)}`);
    }
  }
  if (reader.offset !== bytes.length) throw new Error(`OSC message has ${bytes.length - reader.offset} trailing bytes`);
  yield { address, args, timetags };
}

function compactText(text: string): string {
  try {
    const value: unknown = JSON.parse(text);
    if (value !== null && typeof value === "object" && !Array.isArray(value) && Object.hasOwn(value, "type")) {
      const { type, ...rest } = value as Record<string, unknown>;
      return JSON.stringify({ type, ...rest });
    }
    return JSON.stringify(value);
  } catch {
    // Non-JSON WS text is still data: quote it to keep a single output line.
    return JSON.stringify(text);
  }
}

/** Source: python/tools/sensel_morph_ws.py WS_RASTER_HEADER, pressure_packet,
 * labels_packet: struct.Struct("<4sBBHIIHHBBHIf"). Unknown versions stay opaque. */
function rasterSummary(bytes: Buffer): string {
  const generic = `binary ${preview(bytes)}`;
  if (bytes.length < 32) return generic;
  const magic = bytes.toString("ascii", 0, 4);
  const version = bytes.readUInt8(4);
  const kind = bytes.readUInt8(5);
  const headerSize = bytes.readUInt16LE(6);
  const payloadLength = bytes.readUInt32LE(24);
  if (version !== 1 || headerSize !== 32 || payloadLength !== bytes.length - headerSize ||
      !((magic === "SMPR" && kind === 1) || (magic === "SMLB" && kind === 2))) {
    return generic;
  }
  const flags = bytes.readUInt8(21);
  return `binary ${JSON.stringify({
    magic,
    version,
    kind: kind === 1 ? "pressure" : "labels",
    header_size: headerSize,
    frame_id: bytes.readUInt32LE(8),
    timestamp: bytes.readUInt32LE(12),
    width: bytes.readUInt16LE(16),
    height: bytes.readUInt16LE(18),
    bit_depth: bytes.readUInt8(20),
    flags,
    calibrated: Boolean(flags & 1),
    normalized: Boolean(flags & 2),
    rle: Boolean(flags & 4),
    reserved: bytes.readUInt16LE(22),
    payload_len: payloadLength,
    max_value: bytes.readFloatLE(28),
  })} payload=${preview(bytes.subarray(headerSize))}`;
}

function run(config: Options): void {
  const start = performance.now();
  let sequence = 0;
  let stopped = false;
  let close: () => void = () => {};

  function stop(code = 0): void {
    if (stopped) return;
    stopped = true;
    process.exitCode = code;
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    close();
    // The Python broadcaster sends only; it never reads a WS close handshake.
    // Bound the wait, but flush stdout before exiting (including piped output).
    if (config.mode === "ws") {
      setTimeout(() => process.stdout.write("", () => process.exit(code)), 250).unref();
    }
  }

  function onSignal(): void { stop(); }
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);
  process.stdout.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EPIPE") stop();
    else {
      console.error(error);
      stop(1);
    }
  });

  function dump(line: string): void {
    if (stopped) return;
    sequence += 1;
    console.log(`${sequence} +${((performance.now() - start) / 1000).toFixed(6)}s ${line}`);
    if (config.limit !== undefined && sequence >= config.limit) stop();
  }

  if (config.mode === "osc") {
    const socket = createSocket({ type: isIP(config.host) === 6 ? "udp6" : "udp4", reuseAddr: true });
    close = () => socket.close();
    socket.on("error", (error) => {
      console.error(`sensel-watch: UDP: ${error.message}`);
      stop(1);
    });
    socket.on("listening", () => {
      const bound = socket.address();
      console.error(`sensel-watch: receiving OSC on ${bound.address}:${bound.port}`);
    });
    socket.on("message", (bytes, remote) => {
      if (stopped) return;
      try {
        for (const message of decodeOsc(bytes)) {
          if (stopped) break;
          if (config.filter !== undefined && !message.address.includes(config.filter)) continue;
          const bundle = message.timetags.length ? ` bundle_timetags=${JSON.stringify(message.timetags)}` : "";
          // Escaping controls keeps unusual OSC addresses on a single line.
          const address = message.address.replace(/[\u0000-\u0020\u007f]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
          dump(`${address} ${message.args.join(" ")}${bundle}`.trimEnd());
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        console.error(`sensel-watch: invalid OSC from ${remote.address}:${remote.port}: ${reason}`);
        if (config.filter === undefined) dump(`OSC undecoded ${preview(bytes)} error=${JSON.stringify(reason)}`);
      }
    });
    socket.bind(config.port, config.host);
    return;
  }

  const host = isIP(config.host) === 6 ? `[${config.host}]` : config.host;
  const url = new URL(`ws://${host}:${config.port}/`);
  // Reject path/userinfo injection through --host rather than silently connecting elsewhere.
  if (url.pathname !== "/" || url.search || url.hash || url.username || url.password || Number(url.port || 80) !== config.port) {
    throw new Error("--host must be a hostname or an unbracketed IP address");
  }
  const ws = new WebSocket(url);
  ws.binaryType = "arraybuffer";
  close = () => ws.close();
  ws.addEventListener("open", () => console.error(`sensel-watch: connected to ${url}`));
  ws.addEventListener("message", (event) => {
    if (stopped) return;
    if (typeof event.data === "string") {
      if (config.filter !== undefined && !event.data.includes(config.filter)) return;
      dump(compactText(event.data));
    } else if (config.filter === undefined) {
      dump(rasterSummary(Buffer.from(event.data as ArrayBuffer)));
    }
  });
  ws.addEventListener("error", (event) => {
    if (stopped) return;
    console.error(`sensel-watch: WebSocket error: ${(event as ErrorEvent).message || "connection failed"}`);
    stop(1);
  });
  ws.addEventListener("close", (event) => {
    if (stopped) return;
    console.error(`sensel-watch: WebSocket closed code=${event.code} reason=${JSON.stringify(event.reason)}`);
    stop(event.wasClean ? 0 : 1);
  });
}

function main(): void {
  let config: Options | undefined;
  try {
    config = options();
  } catch (error) {
    console.error(`sensel-watch: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
  if (config) run(config);
}

// Resolve symlinks so an installed launcher behaves like the source script,
// while importing this file never opens sockets or parses the caller's argv.
if (process.argv[1]) {
  realpath(process.argv[1]).then((entry) => {
    if (pathToFileURL(entry).href === import.meta.url) main();
  });
}
