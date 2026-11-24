#!/usr/bin/env python3
"""Run the actual production playbook and LINKS runtime in private scratch."""
from __future__ import annotations

import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]
PLAY = ROOT / 'systemd-iface-ipvlan.etc.pb'
SCRATCH = ROOT / '.test-agent' / 'systemd-iface-ipvlan'
# Same address layout and metrics as the reviewed ranked profile, bench IPs.
CHILDREN = [
    {'name': 'iv-node', 'address': '198.18.1.8/22', 'metric': 100},
    {'name': 'iv-test1', 'address': '198.18.1.9/22', 'metric': 500},
    {'name': 'iv-dns', 'address': '198.18.1.2/22', 'metric': 600},
]
PEER = '198.18.1.7'
PARENT_CONFIG = '[Match]\nName=eno1\n\n[Network]\nDHCP=yes\nMulticastDNS=yes\n\n[DHCPv4]\nRouteMetric=1024\n'


def run(*args, env, fails=None):
    result = subprocess.run(args, cwd=ROOT, env=env, capture_output=True, text=True)
    output = result.stdout + result.stderr
    if fails is None:
        assert result.returncode == 0, output
    else:
        assert result.returncode != 0 and fails in output, output
    return output


def test_ipvlan_render_and_delivery():
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='render-', dir=SCRATCH) as temporary:
        scratch = Path(temporary)
        scratch.chmod(0o700)
        home = scratch / 'home'
        home.mkdir()
        network = scratch / 'network'
        network.mkdir()
        shim = scratch / 'shim'
        shim.mkdir()
        mock_file = scratch / 'state.json'
        mock_cmd = shim / 'networkctl'
        mock_cmd.write_text('''#!/usr/bin/python3
import json, os, pathlib, sys
s = json.loads(pathlib.Path(os.environ['IPVLAN_FIXTURE_STATE']).read_text())
command = pathlib.Path(sys.argv[0]).name
args = sys.argv[1:]
if command == 'networkctl' and args[:4] == ['--no-pager', '--lines=0', 'status', '--']:
    print('Network File:', s['network_files'].get(args[-1], 'n/a'))
elif command == 'ip' and args[0] == '-j':
    print(json.dumps(s['ip'][' '.join(args[1:])]))
else:
    sys.exit(f'Unexpected command {command} {args!r}')
''')
        mock_cmd.chmod(0o755)
        (shim / 'ip').symlink_to(mock_cmd)
        (shim / 'sudo').write_text('#!/bin/sh\necho "Unexpected privilege escalation: $*" >&2\nexit 1\n')
        (shim / 'sudo').chmod(0o755)
        env = os.environ | {
            # Ansible controller RPC needs a short Unix-domain socket pathname.
            'PATH': f"{shim}:/usr/bin:/bin", 'HOME': str(home), 'TMPDIR': str(SCRATCH),
            'ANSIBLE_CONFIG': str(ROOT / 'ansible.cfg'), 'ANSIBLE_LOCAL_TEMP': str(scratch / 'ansible-tmp'),
            'IPVLAN_FIXTURE_STATE': str(mock_file), 'COMPFUZOR_LINKS_SUDO': 'never',
        }
        profile = scratch / 'profile.yml'
        profile_data = {
            'INSTANCE': 'eno1', 'IPVLAN_PARENT_NETWORK': '10-cf-eno1', 'IPVLAN_CHILDREN': CHILDREN,
            'IPVLAN_PROBE_PEER': PEER, 'NETWORKD_CONFIG_DIR': str(network),
            'ETCS_DIR': str(scratch / 'etc-opt'), 'PREFIX_DIR': str(scratch),
            'SRVS_DIR': str(scratch / 'srv'), 'GLOBAL_BINS_BYPASS': True,
            'PKGS_BYPASS': True, 'APT_BYPASS': True, 'MODULES_BYPASS': True,
            'SYSTEMD_THUNK_BYPASS': True, 'REPO_BYPASS': True, 'ARCH_BYPASS': True,
            'ansible_python_interpreter': '/usr/bin/python3',
        }
        profile.write_text(json.dumps(profile_data))
        profile.chmod(0o600)
        command = ('ansible-playbook', '-i', 'localhost,', '-c', 'local', str(PLAY), '-e', f'@{profile}')
        run(*command, env=env)

        payload = scratch / 'systemd-iface-ipvlan-eno1'
        bin_dir = payload / 'bin'
        assert not list(network.iterdir()), 'Ansible must render without publishing or running networking'
        assert not (bin_dir / 'install.sh').exists() and not (bin_dir / 'install-link-records.sh').exists()
        plan = json.loads((payload / 'links.json').read_text())
        records = {Path(r['dest']): r for r in plan['links']}
        dropin = network / '10-cf-eno1.network.d' / '60-compfuzor-ipvlan-eno1.conf'
        expected = {dropin}
        for child in CHILDREN:
            stem = f'05-compfuzor-ipvlan-{child["name"]}'
            netdev, cfg = (payload / 'etc' / f'{stem}.{suffix}' for suffix in ('netdev', 'network'))
            assert netdev.read_text().splitlines()[1:] == [
                '[NetDev]', f'Name={child["name"]}', 'Kind=ipvlan', 'MACAddress=none', '', '[IPVLAN]', 'Mode=L2',
            ]
            assert cfg.read_text().splitlines()[1:] == [
                '[Match]', f'Name={child["name"]}', 'Kind=ipvlan', '', '[Network]', 'DHCP=no',
                'LinkLocalAddressing=no', 'IPv6AcceptRA=no', '', '[Address]',
                f'Address={child["address"]}', f'RouteMetric={child["metric"]}',
            ]
            expected.update((network / netdev.name, network / cfg.name))
        assert set(records) == expected
        assert all(r['scope'] == 'system' and r['compose'] is False and r['policy'] == 'preserve'
                   and r['id'] == f'system:{dest}'
                   and r['strategies'] == {'available': ['copy'], 'default': 'copy'}
                   for dest, r in records.items())
        assert (payload / 'etc' / dropin.name).read_text().splitlines()[1:] == [
            '[Network]', *(f'IPVLAN={child["name"]}' for child in CHILDREN),
        ]

        bad = [*CHILDREN[:-1], CHILDREN[-1] | {'metric': 500}]
        run(*command, '-e', json.dumps({'IPVLAN_CHILDREN': bad}), env=env, fails='distinct positive integer')
        main = network / '10-cf-eno1.network'
        original = network / 'en.network'
        state = {'network_files': {'eno1': str(original)}, 'ip': {
            '-d link show': [{'ifname': 'eno1', 'ifindex': 2}],
            '-4 addr show': [{'ifname': 'eno1', 'addr_info': [
                {'local': '198.18.0.172', 'prefixlen': 22, 'dynamic': True},
            ]}],
            '-4 route show table main': [
                {'dst': 'default', 'dev': 'eno1', 'protocol': 'dhcp', 'gateway': '198.18.1.1',
                 'prefsrc': '198.18.0.172', 'metric': 1024},
                {'dst': '198.18.0.0/22', 'dev': 'eno1', 'protocol': 'kernel', 'scope': 'link',
                 'prefsrc': '198.18.0.172', 'metric': 1024},
            ],
        }}

        def save_state():
            mock_file.write_text(json.dumps(state))

        save_state()
        publish = (bin_dir / 'apply.sh', '--publish-only')
        preflight = bin_dir / 'preflight.sh'
        original.write_text(PARENT_CONFIG.replace('Name=eno1', 'Name=en*'))
        run(*publish, env=env, fails='expected effective 10-cf-eno1.network')
        state['network_files']['eno1'] = str(main)
        save_state()
        main.write_text(PARENT_CONFIG.replace('Name=eno1', 'Name=en*'))
        run(*publish, env=env, fails='must be exactly eno1')
        main.write_text(PARENT_CONFIG)
        dropin.parent.mkdir()
        legacy = dropin.parent / 'EXTRA-ADDR.conf'
        legacy.write_text('[Address]\nAddress=198.18.1.8/32\nAddPrefixRoute=no\n')
        run(*publish, env=env, fails='is still configured on eno1')
        live_legacy = {'local': '198.18.1.9', 'prefixlen': 22}
        state['ip']['-4 addr show'][0]['addr_info'].append(live_legacy)
        save_state()
        assert run(preflight, '--migration-handoff', env=env).count('MIGRATION HANDOFF') == 2
        assert legacy.exists() and all(not dest.exists() for dest in records)
        legacy.unlink()  # operator-owned retirement, not apply
        run(*publish, env=env, fails='198.18.1.9/22 is live on eno1')
        state['ip']['-4 addr show'][0]['addr_info'].remove(live_legacy)
        save_state()

        foreign = network / '05-compfuzor-ipvlan-iv-node.netdev'
        foreign.write_text('preserve me\n')
        run(*publish, env=env, fails='conflicting destination')
        assert foreign.read_text() == 'preserve me\n' and not dropin.exists()
        foreign.unlink()
        assert 'was not reloaded' in run(*publish, env=env)
        run(*publish, env=env)  # idempotent copy only, real repository LINKS
        assert main.read_text() == PARENT_CONFIG
        for dest in records:
            assert not dest.is_symlink() and stat.S_IMODE(dest.stat().st_mode) == 0o644
            assert dest.read_bytes() == (payload / 'etc' / dest.name).read_bytes()

        for i, child in enumerate(CHILDREN, start=3):
            name = child['name']
            address = child['address'].split('/')[0]
            state['network_files'][name] = str(network / f'05-compfuzor-ipvlan-{name}.network')
            state['ip']['-d link show'].append({'ifname': name, 'ifindex': i, 'link': 'eno1',
                                               'linkinfo': {'info_kind': 'ipvlan', 'info_data': {'mode': 'l2'}}})
            state['ip']['-4 addr show'].append({'ifname': name, 'addr_info': [{'local': address, 'prefixlen': 22}]})
            state['ip']['-4 route show table main'].append({'dst': '198.18.0.0/22', 'dev': name,
                                                          'protocol': 'kernel', 'scope': 'link',
                                                          'metric': child['metric'], 'prefsrc': address})
        probe = [{'dst': PEER, 'dev': 'iv-node', 'prefsrc': '198.18.1.8'}]
        state['ip'][f'-4 route get {PEER}'] = probe
        save_state()
        status = bin_dir / 'status-ipvlan.sh'
        assert '3 L2 IPvlan connected routes' in run(status, env=env)
        probe[0]['prefsrc'] = '198.18.1.9'
        save_state()
        run(status, env=env, fails='expected iv-node src 198.18.1.8 directly')


if __name__ == '__main__':
    test_ipvlan_render_and_delivery()
    print('IPvlan Ansible render, guard, LINKS copy and status fixtures passed')
