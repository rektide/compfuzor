import { readFile } from 'node:fs/promises';
import { isIPv4 } from 'node:net';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

export const sides = ['node', 'peer'] as const;
export type Side = typeof sides[number];
export const parentDevice = 'lab-uplink';
export const peerDevice = 'lab-peer';
export const childRoles = ['node', 'test', 'dns'] as const;
export type ChildRole = typeof childRoles[number];
export const rankedRoles = [...childRoles, 'parent'] as const;
export type RankedRole = typeof rankedRoles[number];
export type Station = { address: string; metric: number };
export type Inventory = { prefix: string; peer: string } & Record<RankedRole, Station>;
export const device = (role: RankedRole) => role === 'parent' ? parentDevice : `lab-${role}`;
export const host = (cidr: string) => cidr.split('/')[0];

function record(value: unknown, keys: string[], name: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) {
    throw new Error(`${name} must contain exactly: ${keys.join(', ')}`);
  }
  return value as Record<string, unknown>;
}

function addressNumber(value: unknown, name: string) {
  if (typeof value !== 'string' || !value.endsWith('/22') || !isIPv4(host(value))) {
    throw new Error(`${name} must be a canonical IPv4 /22 in 198.18.0.0/15`);
  }
  const [a, b, c, d] = host(value).split('.').map(Number);
  if (value !== `${a}.${b}.${c}.${d}/22` || a !== 198 || ![18, 19].includes(b)) {
    throw new Error(`${name} must be a canonical IPv4 /22 in 198.18.0.0/15`);
  }
  return (b * 256 + c) * 256 + d;
}

export function validateInventory(value: unknown): Inventory {
  const input = record(value, ['prefix', 'peer', ...rankedRoles], 'inventory');
  const prefix = addressNumber(input.prefix, 'prefix');
  if (prefix % 1024 !== 0) throw new Error('prefix must be a /22 network boundary');
  const seen = new Set<number>();
  function validateHost(addr: unknown, name: string): string {
    const int = addressNumber(addr, name);
    if (int <= prefix || int >= prefix + 1023 || seen.has(int)) {
      throw new Error(`${name} must be a distinct usable address in ${input.prefix}`);
    }
    seen.add(int);
    return addr as string;
  }
  const peer = validateHost(input.peer, 'peer');
  const stations = {} as Record<RankedRole, Station>;
  let previous = 0;
  for (const role of rankedRoles) {
    const station = record(input[role], ['address', 'metric'], role);
    if (typeof station.metric !== 'number' || !Number.isInteger(station.metric) ||
        station.metric <= previous || station.metric > 4294967295) {
      throw new Error('metrics must be positive uint32s, strictly increasing: node < test < dns < parent');
    }
    stations[role] = { address: validateHost(station.address, role), metric: station.metric };
    previous = station.metric;
  }
  return { prefix: input.prefix as string, peer, ...stations };
}

export const defaultInventory = new URL('./ranked.json', import.meta.url);
export async function loadInventory(path?: string) {
  return validateInventory(JSON.parse(await readFile(path ?? defaultInventory, 'utf8')));
}

const note = '# IPvlan testnet only. Review artifact; do not install on the host.\n';
function network(name: string, kind: 'veth' | 'ipvlan', address: string, metric?: number) {
  return `${note}[Match]\nName=${name}\nKind=${kind}\n\n` +
    '[Link]\nRequiredForOnline=no\n\n' +
    '[Network]\nDHCP=no\nLinkLocalAddressing=no\nIPv6AcceptRA=no\n\n' +
    `[Address]\nAddress=${address}\nAddPrefixRoute=yes\n` +
    (metric === undefined ? '' : `RouteMetric=${metric}\n`);
}

export function networkdFiles(inventory: Inventory): Record<string, string> {
  const parent = 'networkd/node/10-lab-uplink.network';
  const files: Record<string, string> = {
    [parent]: network(parentDevice, 'veth', inventory.parent.address, inventory.parent.metric),
    [`${parent}.d/20-ranked-ipvlan.conf`]:
      `${note}# Applies only to the exact Name= and Kind= in ${parentDevice}'s base .network.\n` +
      '[Network]\n' + childRoles.map(role => `IPVLAN=${device(role)}\n`).join(''),
    'networkd/peer/10-lab-peer.network': network(peerDevice, 'veth', inventory.peer),
  };
  for (const role of childRoles) {
    const name = device(role);
    // networkd's enum is case-sensitive (L2); the iproute2 command uses l2.
    files[`networkd/node/20-${name}.netdev`] = `${note}[NetDev]\nName=${name}\nKind=ipvlan\n\n[IPVLAN]\nMode=L2\n`;
    files[`networkd/node/20-${name}.network`] = network(name, 'ipvlan', inventory[role].address, inventory[role].metric);
  }
  return files;
}

export const usage = `Usage: ipvlan-testnet.ts <command> [options]

Preview only (no namespaces or daemons):
  plan   [--inventory FILE] [--output NEW_DIR] [--name NAME] [--state-dir DIR]
  render [--inventory FILE] --output NEW_DIR [--name NAME] [--state-dir DIR]
  --help

Only after reviewing the plan and approving a run:
  up     --run-isolated [--name NAME] [--state-dir DIR]    # bare veth topology
  status [--name NAME] [--state-dir DIR]                 # describe existing lab
  exec   --run-isolated [--name NAME] [--state-dir DIR] node|peer -- COMMAND [ARG...]
  apply  --run-isolated [--name NAME] [--state-dir DIR] [--inventory FILE]
  check  --run-isolated [--name NAME] [--state-dir DIR] [--inventory FILE]
  down   [--name NAME] [--state-dir DIR]                 # stop own lab keeper

NAME defaults to ranked. State DIR defaults to XDG_RUNTIME_DIR. Use an existing
private (0700) user-owned directory. Inventory defaults to the staged ranked.json.
Never use sudo. networkd artifacts are never installed or started by this kit.`;

const commandOptions = {
  plan: ['inventory', 'output', 'name', 'state-dir'],
  render: ['inventory', 'output', 'name', 'state-dir'],
  up: ['run-isolated', 'name', 'state-dir'],
  status: ['name', 'state-dir'],
  exec: ['run-isolated', 'name', 'state-dir'],
  apply: ['run-isolated', 'inventory', 'name', 'state-dir'],
  check: ['run-isolated', 'inventory', 'name', 'state-dir'],
  down: ['name', 'state-dir'],
} as const;

export type Options = {
  command: keyof typeof commandOptions;
  name: string;
  stateDir?: string;
  inventory?: string;
  output?: string;
  run: boolean;
  side?: Side;
  child: string[];
};

export function parseCli(argv: string[]): Options | undefined {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') return undefined;
  if (!Object.hasOwn(commandOptions, command)) throw new Error(`unknown command: ${command}`);
  const action = command as Options['command'];
  // Only the first -- belongs to us. Do not parse or reconstruct the child argv.
  const end = action === 'exec' ? rest.indexOf('--') : -1;
  const child = end === -1 ? [] : rest.slice(end + 1);
  const { values, positionals, tokens } = parseArgs({
    args: end === -1 ? rest : rest.slice(0, end), allowPositionals: true, strict: true, tokens: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      name: { type: 'string' },
      'state-dir': { type: 'string' },
      inventory: { type: 'string' },
      output: { type: 'string' },
      'run-isolated': { type: 'boolean' },
    },
  });
  if (values.help) return undefined;
  const allowed: readonly string[] = commandOptions[action];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    if (!allowed.includes(token.name)) throw new Error(`${action} does not accept --${token.name}`);
    if (seen.has(token.name)) throw new Error(`duplicate --${token.name}`);
    seen.add(token.name);
  }
  const side = positionals[0] as Side | undefined;
  if (action === 'exec') {
    if (positionals.length !== 1 || !side || !sides.includes(side) || !child[0]) {
      throw new Error('exec requires node|peer -- COMMAND [ARG...]');
    }
  } else if (positionals.length) throw new Error(`unexpected argument: ${positionals[0]}`);
  const name = values.name ?? 'ranked';
  if (!/^[a-z0-9][a-z0-9-]{0,30}$/.test(name)) throw new Error('invalid session name (use 1–31 lowercase letters, digits, or hyphens)');
  const { output, inventory, 'state-dir': stateDir } = values;
  if ([output, inventory, stateDir].includes('')) throw new Error('file and directory arguments cannot be empty');
  if (action === 'render' && !output) throw new Error('render requires --output NEW_DIR');
  return { command: action, name, stateDir, inventory, output: output && resolve(output), run: values['run-isolated'] ?? false, side, child };
}

export function requireApproval(options: Options) {
  if (['up', 'exec', 'apply', 'check'].includes(options.command) && !options.run) {
    throw new Error(`${options.command} requires --run-isolated after plan review and approval`);
  }
}
