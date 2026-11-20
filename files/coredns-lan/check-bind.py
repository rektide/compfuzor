#!/usr/bin/env python3
"""Fail closed if activation would collide with another DNS service."""

import json
import re
import socket
import subprocess
import sys


def output(*args):
    return subprocess.check_output(args, text=True)


def main(iface, address, unit, expect_active=False):
    assigned = json.loads(output('/usr/sbin/ip', '-j', '-4', 'addr', 'show', 'dev', iface, 'scope', 'global'))
    if not any(info['local'] == address for link in assigned for info in link['addr_info']):
        sys.exit(f'{address} is not assigned to {iface}; service was not activated')

    pid = int(output('/usr/bin/systemctl', 'show', '-p', 'MainPID', '--value', unit).strip() or 0)
    owned = set()
    for line in output('/usr/bin/ss', '-H', '-lntup', 'sport = :53').splitlines():
        parts = line.split(maxsplit=6)
        proto, endpoint = parts[0], parts[4]
        pids = set(re.findall(r'\bpid=(\d+)', parts[6] if len(parts) > 6 else ''))
        if expect_active and pid and str(pid) in pids and endpoint != f'{address}:53':
            sys.exit(f'{unit} owns an unexpected port 53 socket: {line}')
        host = endpoint.rsplit(':', 1)[0].split('%', 1)[0]
        if host not in {address, f'[::ffff:{address}]', '*', '0.0.0.0', '[::]'}:
            continue
        if endpoint != f'{address}:53' or not pid or pids != {str(pid)}:
            sys.exit(f'Port 53 listener collision: {line}')
        owned.add(proto)

    if owned == {'udp', 'tcp'}:
        print(f'{unit} owns UDP and TCP on {address}:53')
    elif expect_active or owned:
        sys.exit(f'{unit} does not own both DNS transports on {address}:53: {sorted(owned)}')
    else:
        # Verify the kernel agrees, including conflicts with non-listening TCP
        # sockets. Leave the actual daemon bind as the final race-safe check.
        for kind in (socket.SOCK_STREAM, socket.SOCK_DGRAM):
            with socket.socket(socket.AF_INET, kind) as sock:
                if kind == socket.SOCK_STREAM:
                    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                sock.bind((address, 53))
                if kind == socket.SOCK_STREAM:
                    sock.listen(1)
        print(f'{address} is assigned to {iface}; UDP and TCP port 53 are available')


if __name__ == '__main__':
    main(*sys.argv[1:4], expect_active=(sys.argv[4:] == ['--active']))
