import type { Inventory, RankedRole, Side } from './model.ts';
import { childRoles, device, host, parentDevice, peerDevice, rankedRoles } from './model.ts';

type Runner = (side: Side, argv: string[]) => Promise<string>;
type Receipt = (record: object) => void;
type Link = { ifname: string; ifalias?: string; link?: string; flags: string[];
  linkinfo?: { info_kind?: string; info_data?: { mode?: string } } };
type Addr = { addr_info: { local: string; prefixlen: number }[] };
type Route = { dst?: string; dev: string; protocol?: string; scope?: string;
  metric?: number; prefsrc?: string; src?: string; gateway?: string };

const ownership = 'compfuzor.ipvlan-testnet.ranked';
const buildOrder = ['dns', 'test', 'node'] as const; // deliberately not installed in selection order
const json = async <T>(run: Runner, side: Side, args: string[]) => JSON.parse(await run(side, ['ip', '-j', ...args])) as T;
async function links(run: Runner, side: Side) { return json<Link[]>(run, side, ['-d', 'link', 'show']); }

function expectedLink(link: Link | undefined, name: string, kind: 'veth' | 'ipvlan') {
  if (link?.linkinfo?.info_kind !== kind || !link.flags.includes('UP') ||
      (kind === 'ipvlan' && (link.ifalias !== ownership || link.linkinfo.info_data?.mode !== 'l2' || link.link !== parentDevice))) {
    throw new Error(`unexpected or unowned ${name}; inspect the lab or start a fresh session`);
  }
}

async function addressState(run: Runner, side: Side, name: string, cidr: string) {
  const [link] = await json<Addr[]>(run, side, ['-4', 'address', 'show', 'dev', name]);
  // ip -j -4 omits a known link entirely until it has an IPv4 address.
  // A missing device instead makes ip fail, which the runner propagates.
  if (!link) return false;
  const existing = link.addr_info.map(info => `${info.local}/${info.prefixlen}`);
  if (existing.length && (existing.length !== 1 || existing[0] !== cidr)) {
    throw new Error(`unexpected IPv4 addresses on ${name}; use a fresh session for a changed inventory`);
  }
  return !!existing.length;
}

async function installAddress(run: Runner, side: Side, name: string, address: string, metric?: number) {
  await run(side, ['ip', 'address', 'add', address, ...(metric === undefined ? [] : ['metric', String(metric)]), 'dev', name]);
}

async function installChild(run: Runner, inv: Inventory, role: typeof childRoles[number]) {
  const name = device(role);
  await run('node', ['ip', 'link', 'add', 'link', parentDevice, 'name', name, 'type', 'ipvlan', 'mode', 'l2']);
  // IPvlan creation can succeed without applying IFLA_IFALIAS on NEWLINK.
  // Set it on the existing link so subsequent ownership checks see the tag.
  await run('node', ['ip', 'link', 'set', 'dev', name, 'alias', ownership, 'up']);
  await installAddress(run, 'node', name, inv[role].address, inv[role].metric);
}

export async function routeTable(run: Runner, inv: Inventory, expected: readonly RankedRole[]) {
  const actual = (await json<Route[]>(run, 'node', ['-4', 'route', 'show', 'table', 'main', 'exact', inv.prefix]))
    .map(route => ({ dst: route.dst, dev: route.dev, src: route.prefsrc, protocol: route.protocol,
      metric: route.metric, scope: route.scope, gateway: route.gateway }))
    .sort((a, b) => (a.metric ?? 0) - (b.metric ?? 0));
  if (actual.length !== expected.length || actual.some((route, i) => {
    const role = expected[i];
    return route.dst !== inv.prefix || route.dev !== device(role) || route.src !== host(inv[role].address) ||
      route.metric !== inv[role].metric || route.protocol !== 'kernel' || route.scope !== 'link' || !!route.gateway;
  })) throw new Error(`unexpected connected routes for ${inv.prefix}: ${JSON.stringify(actual)}`);
  return actual;
}

export async function applyRanked(run: Runner, inv: Inventory) {
  const [nodeLinks, peerLinks] = await Promise.all([links(run, 'node'), links(run, 'peer')]);
  const find = (name: string) => nodeLinks.find(link => link.ifname === name);
  expectedLink(find(parentDevice), parentDevice, 'veth');
  expectedLink(peerLinks.find(link => link.ifname === peerDevice), peerDevice, 'veth');
  const remote = await addressState(run, 'peer', peerDevice, inv.peer);
  const addressed = new Set<RankedRole>();
  for (const role of rankedRoles) {
    const name = device(role);
    const link = find(name);
    if (!link) continue;
    if (role !== 'parent') expectedLink(link, name, 'ipvlan');
    if (await addressState(run, 'node', name, inv[role].address)) addressed.add(role);
  }
  for (const side of ['node', 'peer'] as const) {
    if ((await json<Route[]>(run, side, ['-4', 'route', 'show', 'default'])).length) {
      throw new Error(`unexpected IPv4 default route on ${side}; use a clean session`);
    }
  }
  // Refuse conflicting addresses, existing routes or metrics before mutation. Never replace them.
  await routeTable(run, inv, rankedRoles.filter(role => addressed.has(role)));
  if (!remote) await installAddress(run, 'peer', peerDevice, inv.peer);
  if (!addressed.has('parent')) await installAddress(run, 'node', parentDevice, inv.parent.address, inv.parent.metric);
  for (const role of buildOrder) {
    if (!find(device(role))) await installChild(run, inv, role);
    else if (!addressed.has(role)) await installAddress(run, 'node', device(role), inv[role].address, inv[role].metric);
  }
  return routeTable(run, inv, rankedRoles);
}

async function ping(run: Runner, side: Side, destination: string, source?: string) {
  await run(side, ['ping', '-4', '-nq', '-c', '1', '-W', '1', ...(source ? ['-I', source] : []), destination]);
}

async function proveSelection(run: Runner, inv: Inventory, remaining: readonly RankedRole[], emit: Receipt) {
  const remote = host(inv.peer);
  const role = remaining[0];
  const routes = await routeTable(run, inv, remaining);
  const [got] = await json<Route[]>(run, 'node', ['-4', 'route', 'get', remote]);
  const src = got?.prefsrc ?? got?.src;
  if (got?.dev !== device(role) || src !== host(inv[role].address) || got?.gateway) {
    throw new Error(`expected ${device(role)} src ${host(inv[role].address)}, got ${JSON.stringify(got)}`);
  }
  await ping(run, 'node', remote);
  emit({ event: 'selected', role, dev: got.dev, src, routes, ping: 'ok' });
}

export async function checkRanked(run: Runner, inv: Inventory, emit: Receipt) {
  await applyRanked(run, inv);
  const removed: typeof childRoles[number][] = [];
  const errors: unknown[] = [];
  try {
    for (const role of childRoles) {
      const source = host(inv[role].address);
      await ping(run, 'peer', source);
      await ping(run, 'node', host(inv.peer), source);
      emit({ event: 'explicit-bind', role, src: source, pingFromPeer: 'ok', pingToPeer: 'ok' });
    }
    await proveSelection(run, inv, rankedRoles, emit);
    for (const [i, role] of childRoles.entries()) {
      removed.push(role); // even if the user-space command fails after deleting it
      await run('node', ['ip', 'link', 'del', 'dev', device(role)]);
      await proveSelection(run, inv, rankedRoles.slice(i + 1), emit);
    }
  } catch (error) { errors.push(error); }
  if (removed.length) {
    try {
      // Reuse the idempotent projection; it also accepts a still-present link on error.
      await applyRanked(run, inv);
      await proveSelection(run, inv, rankedRoles, receipt => emit({ ...receipt, event: 'restored' }));
    } catch (error) { errors.push(error); }
  }
  if (errors.length) throw new AggregateError(errors, 'ranked check failed; inspect the lab or tear it down with down');
}
