#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspect } from 'node:util';
import { applyRanked, checkRanked } from './ranked.ts';
import { defaultInventory, device, loadInventory, networkdFiles, parentDevice, parseCli, peerDevice, rankedRoles,
  requireApproval, usage } from './model.ts';
import type { Inventory, Options } from './model.ts';
import { captured, enter, inherited, inside, keeper, nonRootLinux, peer, privateDirectory, showState, start,
  requireDriver, statePaths, stateRoot, status, stop } from './session.ts';

const entry = fileURLToPath(import.meta.url);
const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));
const emit = (value: object) => console.log(JSON.stringify(value));
const sha256 = (content: string | Buffer) => createHash('sha256').update(content).digest('hex');

async function preview(options: Options, inventory: Inventory) {
  const state = await statePaths(options, true);
  const output = options.output ? join(await privateDirectory(await realpath(dirname(options.output))), basename(options.output)) : undefined;
  const content = { 'inventory.json': `${JSON.stringify(inventory, null, 2)}\n`, ...networkdFiles(inventory) };
  const files = Object.entries(content).map(([relativePath, text]) => ({
    path: output ? join(output, relativePath) : relativePath,
    sha256: sha256(text),
  }));
  const kitDir = dirname(entry);
  const kitPaths = ['ipvlan-testnet.ts', 'model.ts', 'ranked.ts', 'session.ts', 'ranked.json'].map(file => join(kitDir, file));
  if (basename(kitDir) === 'bin') kitPaths.push(join(dirname(kitDir), 'README.md'));
  const plan = {
    mode: 'preview-only',
    kit: { entry, files: await Promise.all(kitPaths.map(async path => ({ path, sha256: sha256(await readFile(path)) }))) },
    inventorySource: options.inventory ? resolve(options.inventory) : fileURLToPath(defaultInventory),
    session: options.name,
    topology: { rootless: true, node: ['lo', parentDevice], peer: ['lo', peerDevice],
      attachment: `${parentDevice} <-> ${peerDevice} (one private veth pair; no host-side link)` },
    ranked: { prefix: inventory.prefix, peer: inventory.peer,
      selection: rankedRoles.map(role => ({ role, dev: device(role), ...inventory[role] })),
      check: 'verify explicit binds and kernel connected routes, delete IPvlan children in rank order, then recreate them' },
    review: { output: output ?? null, manifest: output ? join(output, 'PLAN.json') : null, files },
    laterRuntime: {
      state: state ?? '$XDG_RUNTIME_DIR/ipvlan-testnet-<boot-id>/<session> (or choose --state-dir before review)',
      activation: 'up, exec, apply and check require --run-isolated; review and user go-ahead come first',
      networkd: 'not supported by the runtime: rendered files are never installed or loaded',
      drivers: 'veth and ipvlan must be built in or already loaded; the kit does not load modules',
      hostDestinations: [],
    },
    recovery: [
      'End any exec shell or helper processes in both namespaces.',
      `Run ipvlan-testnet.ts down --name ${options.name} with the same --state-dir (or XDG_RUNTIME_DIR).`,
      'If startup failed, first save keeper.log from the session state path above; down removes it.',
      'Do not use ip netns delete, arbitrary PID kills, or systemctl/networkctl on the host. See doc/ipvlan-testnet/README.md.',
    ],
  };
  if (options.command === 'render' && output) {
    await mkdir(output, { mode: 0o700 }); // must be new: never overwrite a reviewed render
    for (const [path, text] of Object.entries(content)) {
      const target = join(output, path);
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      await writeFile(target, text, { flag: 'wx', mode: 0o600 });
    }
    await writeFile(join(output, 'PLAN.json'), `${JSON.stringify(plan, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  }
  print(plan);
}

async function main(argv: string[]) {
  const [internal, argument, ...rest] = argv;
  if (internal === '__keeper') return keeper(JSON.parse(argument), entry);
  if (internal === '__peer') return peer(JSON.parse(argument));
  if (internal === '__inside') return inside(JSON.parse(argument), rest);
  const locked = internal === '__locked';
  const input = locked ? argv.slice(1) : argv;
  const options = parseCli(input);
  if (!options) { console.log(usage); return; }
  const { command } = options;
  requireApproval(options);
  nonRootLinux();
  if (command === 'plan' || command === 'render') return preview(options, await loadInventory(options.inventory));
  // Validate input before touching runtime state or starting processes.
  const inventory = command === 'apply' || command === 'check' ? await loadInventory(options.inventory) : undefined;
  if (command === 'up') await requireDriver('veth');
  if (inventory) await requireDriver('ipvlan');
  const state = await statePaths(options);
  if (!state) throw new Error('no session state path');
  const available = await stateRoot(state, command === 'up');
  if (!available && (command === 'status' || command === 'down')) return print(showState(state, undefined));
  if (!available) throw new Error('no lab session; run up after approval');

  // Serialize create/apply/check/stop without blocking another terminal's interactive exec.
  if (!locked && ['up', 'apply', 'check', 'down'].includes(command)) {
    process.exitCode = await inherited('flock', ['--close', '--exclusive', state.root, process.execPath, entry, '__locked', ...input]);
    return;
  }
  if (command === 'up') return print(showState(state, await start(state, entry)));
  if (command === 'down') { await stop(state); return print(showState(state, undefined)); }
  const session = await status(state);
  if (command === 'status') return print(showState(state, session));
  if (!session?.peer) throw new Error('lab topology is not ready; run up after approval');
  if (command === 'exec' && options.side) {
    process.exitCode = await enter(session, options.side, entry, options.child);
    return;
  }
  if (!inventory) throw new Error('no ranked inventory');
  const run = captured(session, entry);
  if (command === 'apply') return print({ event: 'applied', routes: await applyRanked(run, inventory) });
  if (command === 'check') await checkRanked(run, inventory, emit);
}

const invoked = process.argv[1];
if (invoked) {
  realpath(invoked).then(path => {
    if (path === entry) return main(process.argv.slice(2));
  }).catch(error => {
    console.error(`ipvlan-testnet: ${error.message}`);
    if (error.cause) console.error(inspect(error.cause, { depth: 3 }));
    if (error instanceof AggregateError) for (const detail of error.errors) console.error(inspect(detail, { depth: 3 }));
    process.exitCode ||= 1;
  });
}
