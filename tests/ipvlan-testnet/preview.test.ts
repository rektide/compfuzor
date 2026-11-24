import assert from 'node:assert/strict';
import test from 'node:test';
import { device, host, loadInventory, networkdFiles, parentDevice, parseCli, peerDevice, rankedRoles,
  requireApproval, validateInventory } from '../../files/ipvlan-testnet/model.ts';
import type { Inventory, Side } from '../../files/ipvlan-testnet/model.ts';
import { applyRanked, checkRanked } from '../../files/ipvlan-testnet/ranked.ts';
import { assertSession } from '../../files/ipvlan-testnet/session.ts';
import type { Identity, Session } from '../../files/ipvlan-testnet/session.ts';

const profile = await loadInventory();

test('parseArgs consumes only the first argv delimiter and never parses the child', () => {
  const child = ['/usr/bin/node', '--no-warnings', ' ', '', '--help', '--', '$(exit 3)', '--state-dir', '/etc'];
  const options = parseCli(['exec', '--name=multi-2', 'peer', '--run-isolated', '--', ...child])!;
  assert.equal(options.name, 'multi-2');
  assert.equal(options.side, 'peer');
  assert.deepEqual(options.child, child);
  assert.doesNotThrow(() => requireApproval(options));
  assert.equal(parseCli(['exec', '--help']), undefined);
  assert.throws(() => parseCli(['exec', 'node', 'node', '--', 'true']), /requires/);
});

test('preview and runtime flags are distinct; malformed or unapproved actions fail closed', () => {
  for (const argv of [['up'], ['apply'], ['check'], ['exec', 'node', '--', 'true']]) {
    assert.throws(() => requireApproval(parseCli(argv)!), /after plan review and approval/);
  }
  for (const argv of [['plan', '--run-isolated'], ['render'], ['up', '--name=../etc'], ['up', '--name=a', '--name=b'],
    ['exec', 'host', '--', 'true'], ['exec', 'node', 'ip'], ['exec', 'node', '--'], ['down', '--inventory=anything']]) {
    assert.throws(() => parseCli(argv));
  }
  assert.doesNotThrow(() => requireApproval(parseCli(['plan'])!));
});

test('inventory admits only ranked, distinct /22 roles within the benchmark block', () => {
  assert.deepEqual(rankedRoles.map(role => profile[role].metric), [100, 500, 600, 1024]);
  const substitute = JSON.parse(JSON.stringify(profile).replaceAll('198.18.', '198.19.'));
  substitute.test.metric = 444;
  assert.equal(validateInventory(substitute).test.metric, 444);
  const invalid = [
    { ...profile, prefix: '198.18.1.0/22' }, { ...profile, peer: profile.node.address },
    { ...profile, peer: '198.18.3.255/22' }, { ...profile, peer: '198.18.4.1/22' },
    { ...profile, node: { address: '192.168.1.8/22', metric: 100 } },
    { ...profile, node: { address: '198.18.1.8/32', metric: 100 } },
    { ...profile, node: { address: profile.node.address, metric: 500 } },
    { ...profile, parent: { address: profile.parent.address, metric: 4294967296 } },
    { ...profile, unexpected: 'eno1' },
  ];
  for (const data of invalid) assert.throws(() => validateInventory(data));
});

test('networkd projection targets exact private links and uses automatic prefix routes', () => {
  const files = networkdFiles(profile);
  assert.equal(Object.keys(files).length, 9);
  assert.match(files['networkd/node/10-lab-uplink.network'], /\[Match\]\nName=lab-uplink\nKind=veth\n/);
  assert.match(files['networkd/peer/10-lab-peer.network'], /\[Match\]\nName=lab-peer\nKind=veth\n/);
  const dropIn = files['networkd/node/10-lab-uplink.network.d/20-ranked-ipvlan.conf'];
  assert.deepEqual(dropIn.match(/^IPVLAN=.*$/gm), ['IPVLAN=lab-node', 'IPVLAN=lab-test', 'IPVLAN=lab-dns']);
  for (const role of ['node', 'test', 'dns'] as const) {
    assert.match(files[`networkd/node/20-${device(role)}.netdev`], /Kind=ipvlan\n\n\[IPVLAN\]\nMode=L2\n/);
    assert.ok(files[`networkd/node/20-${device(role)}.network`].includes(`Name=${device(role)}\nKind=ipvlan\n`));
  }
  const networks = Object.values(files).filter(text => text.includes('[Address]'));
  for (const role of rankedRoles) {
    assert.ok(networks.some(text => text.includes(`[Address]\nAddress=${profile[role].address}\nAddPrefixRoute=yes\nRouteMetric=${profile[role].metric}\n`)));
  }
  assert.doesNotMatch(Object.values(files).join('\n'), /PreferredSource=|\[Route\]|\/32|DHCP=yes|192\.168\./);
});

test('keeper identity may not be the caller or share a netns between sides', () => {
  const id = (user: number, net: number): Identity => ({ user: `user:[${user}]`, net: `net:[${net}]` });
  const origin = id(100, 200);
  const good: Session = { version: 1, origin, node: { pid: 1000, ns: id(101, 201) }, peer: { pid: 1001, ns: id(101, 202) } };
  assert.doesNotThrow(() => assertSession(good, origin));
  assert.throws(() => assertSession(good, id(100, 300)), /this caller/);
  assert.throws(() => assertSession({ ...good, node: { ...good.node, ns: origin } }, origin), /isolated/);
  assert.throws(() => assertSession({ ...good, peer: { ...good.peer!, ns: id(101, 200) } }, origin), /isolated/);
  assert.throws(() => assertSession({ ...good, peer: { ...good.peer!, ns: id(101, 201) } }, origin), /isolated/);
  assert.throws(() => assertSession({ ...good, peer: { ...good.peer!, ns: id(102, 202) } }, origin), /isolated/);
});

// No child processes, IP commands, daemon or real sockets. Model the subset of
// iproute2's interface/connected-route JSON that the runner consumes.
function mock() {
  type FakeLink = { up: boolean; kind: 'veth' | 'ipvlan'; alias?: string; address?: string; metric?: number };
  const links: Record<Side, Map<string, FakeLink>> = {
    node: new Map([[parentDevice, { up: true, kind: 'veth' }]]),
    peer: new Map([[peerDevice, { up: true, kind: 'veth' }]]),
  };
  const writes: string[][] = [];
  const bindings: string[][] = [];
  let badPing = false;
  const routes = () => Array.from(links.node, ([dev, link]) => ({
    dst: profile.prefix, dev, prefsrc: link.address && host(link.address), metric: link.metric, scope: 'link', protocol: 'kernel',
  })).filter(route => route.prefsrc);
  async function run(side: Side, argv: string[]) {
    const table = links[side];
    const [app, ...args] = argv;
    if (app === 'ping') {
      if (args.includes('-I')) bindings.push([side, args[args.indexOf('-I') + 1], args.at(-1)!]);
      if (badPing && !links.node.has('lab-node')) { badPing = false; throw new Error('simulated ping failure'); }
      return '';
    }
    assert.equal(app, 'ip');
    const key = args.slice(0, 4).join(' ');
    if (key === '-j -d link show') return JSON.stringify(Array.from(table, ([ifname, link]) => ({
      ifname, flags: link.up ? ['UP'] : [], ifalias: link.alias, link: link.kind === 'ipvlan' ? parentDevice : undefined,
      linkinfo: { info_kind: link.kind, info_data: link.kind === 'ipvlan' ? { mode: 'l2' } : {} },
    })));
    if (key === '-j -4 address show') {
      const link = table.get(args.at(-1)!);
      if (!link) throw new Error('Device does not exist');
      const addr = link.address;
      return JSON.stringify(addr ? [{ addr_info: [{ local: host(addr), prefixlen: Number(addr.split('/')[1]) }] }] : []);
    }
    if (key === '-j -4 route show') return JSON.stringify(args.at(-1) === 'default' ? [] : routes());
    if (key === '-j -4 route get') {
      const [best] = routes().sort((a, b) => a.metric! - b.metric!);
      return JSON.stringify([best]);
    }
    writes.push([side, ...args]);
    if (args[0] === 'link' && args[1] === 'add') {
      assert.deepEqual(args.slice(-4), ['type', 'ipvlan', 'mode', 'l2']);
      table.set(args[5], { up: false, kind: 'ipvlan' });
    } else if (args[0] === 'link' && args[1] === 'set') {
      const link = table.get(args[3])!;
      if (args.includes('alias')) link.alias = args[args.indexOf('alias') + 1];
      link.up = args.includes('up');
    } else if (args[0] === 'link' && args[1] === 'del') {
      assert.ok(table.delete(args[3]));
    } else if (args[0] === 'address' && args[1] === 'add') {
      const link = table.get(args.at(-1)!)!;
      assert.ok(!link.address);
      link.address = args[2];
      link.metric = args[3] === 'metric' ? Number(args[4]) : undefined;
    } else assert.fail(`unmodelled command: ${argv.join(' ')}`);
    return '';
  }
  return { run, links, writes, bindings, failAfterWithdrawal: () => { badPing = true; } };
}

test('ranked apply is idempotent and refuses an existing route with the wrong metric', async () => {
  const m = mock();
  const initial = await applyRanked(m.run, profile);
  assert.deepEqual(initial.map(route => route.metric), [100, 500, 600, 1024]);
  assert.deepEqual(m.writes.filter(([, kind, action]) => kind === 'link' && action === 'add').map(row => row[6]),
    ['lab-dns', 'lab-test', 'lab-node']);
  const count = m.writes.length;
  assert.deepEqual(await applyRanked(m.run, profile), initial);
  assert.equal(m.writes.length, count);
  const changed: Inventory = { ...profile, test: { ...profile.test, metric: 501 } };
  await assert.rejects(applyRanked(m.run, changed), /unexpected connected routes/);
  assert.equal(m.writes.length, count);
});

test('ranked check asserts bind argv, route withdrawal order, restoration, and repeatability', async () => {
  const m = mock();
  const receipts: { event?: string; role?: string }[] = [];
  for (let i = 0; i < 2; i++) {
    receipts.length = 0;
    await checkRanked(m.run, profile, event => receipts.push(event));
    assert.deepEqual(receipts.filter(r => r.event === 'selected').map(r => r.role), [...rankedRoles]);
    assert.equal(receipts.filter(r => r.event === 'restored')[0].role, 'node');
    assert.deepEqual(m.bindings.slice(-3), rankedRoles.slice(0, 3).map(role => ['node', host(profile[role].address), host(profile.peer)]));
  }
  assert.equal(m.writes.some(([, kind]) => kind === 'route'), false);
});

test('ranked check restores even after a failure during withdrawal', async () => {
  const m = mock();
  m.failAfterWithdrawal();
  await assert.rejects(checkRanked(m.run, profile, () => {}), { name: 'AggregateError' });
  for (const role of rankedRoles) assert.equal(m.links.node.get(device(role))?.metric, profile[role].metric);
});
