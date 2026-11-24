#!/usr/bin/env node
// A lab TCP peer reports the source it actually saw. Run with --help for usage.
import { once } from 'node:events';
import { readlink } from 'node:fs/promises';
import { createConnection, createServer, isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { parseArgs } from 'node:util';

const help = `observe-source.ts serve --outer NETNS --peer IP [--count 1] [--port 18443]
observe-source.ts probe --outer NETNS --peer IP --expect IP [--bind IP] [--port 18443]

Capture NETNS on the real host with readlink /proc/self/ns/net; pass it unchanged
to both commands inside the lab. serve exits after --count connections or 30s.
Use RFC 2544 benchmark addresses or RFC 5737 documentation addresses.`;

function labAddress(value: string | undefined): string {
  if (!value || !isIPv4(value) || !/^(198\.(18|19)\.|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/.test(value)) {
    throw new Error(`Expected a benchmark or documentation IPv4 address, got ${value}`);
  }
  return value;
}

function integer(value: string, min: number, max: number): number {
  const n = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < min || n > max) {
    throw new Error(`Expected an integer in ${min}..${max}, got ${value}`);
  }
  return n;
}

async function main(args: string[]) {
  const { values: v, positionals } = parseArgs({ args, allowPositionals: true, options: {
    help: { type: 'boolean', short: 'h' }, outer: { type: 'string' }, peer: { type: 'string' },
    bind: { type: 'string' }, expect: { type: 'string' }, count: { type: 'string' }, port: { type: 'string' },
  }});
  if (v.help) { console.log(help); return; }
  const [action] = positionals;
  if (positionals.length !== 1 || !['serve', 'probe'].includes(action)) throw new Error(help);
  if (!v.outer || !/^net:\[\d+\]$/.test(v.outer) || await readlink('/proc/self/ns/net') === v.outer) {
    throw new Error('Run through the testnet CLI inside a lab role; --outer must identify your original host namespace');
  }
  const peer = labAddress(v.peer);
  const port = integer(v.port ?? '18443', 1024, 65535);
  const local = Object.values(networkInterfaces()).flat().filter(a => a?.family === 'IPv4' && !a.internal).map(a => a!.address);

  if (action === 'serve') {
    if (v.expect || v.bind || !local.includes(peer)) throw new Error('serve must run on the lab peer that owns --peer');
    const count = integer(v.count ?? '1', 1, 32);
    let seen = 0;
    const server = createServer(socket => {
      socket.setTimeout(2000, () => socket.destroy());
      socket.on('error', err => console.error(err.message));
      socket.end(`${socket.remoteAddress}\n`);
      if (++seen === count) server.close();
    });
    const closed = once(server, 'close');
    const deadline = setTimeout(() => server.close(), 30_000);
    try {
      server.listen(port, peer, () => console.log(`ready ${peer}:${port}`));
      await closed;
      if (seen !== count) throw new Error(`Timed out after ${seen}/${count} connections`);
    } finally { clearTimeout(deadline); }
    return;
  }

  const expect = labAddress(v.expect);
  const bind = v.bind === undefined ? undefined : labAddress(v.bind);
  if (v.count || !local.includes(expect) || (bind && !local.includes(bind))) {
    throw new Error('probe must run on the lab client that owns --expect and --bind');
  }
  const socket = createConnection({ host: peer, port, family: 4, localAddress: bind });
  socket.setTimeout(4000, () => socket.destroy(new Error('Timed out waiting for peer')));
  let line = '';
  for await (const bytes of socket) {
    line += bytes.toString();
    if (line.length > 32) throw new Error('Invalid source observation from peer');
  }
  if (line.trim() !== expect) throw new Error(`Peer saw ${line.trim()}, expected ${expect}`);
  console.log(`Peer saw ${expect} (${bind ? 'explicit bind' : 'route-selected'})`);
}

if (import.meta.main) await main(process.argv.slice(2));
