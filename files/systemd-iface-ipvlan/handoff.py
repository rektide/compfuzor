#!/usr/bin/python3
"""First migration from existing networkd extra-address files. Ordinary updates use apply.sh."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import socket
import stat
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ipvlan import Deployment, SYSTEM_NETWORK_DIR, entries, ip, network_file, require, run, selected_files, validate

STATE_HOME = Path('/var/lib/compfuzor')

def regular(path):
    require(not path.is_symlink() and stat.S_ISREG(path.stat().st_mode), f'expected regular file: {path}')
    return path.read_bytes()


def inspect(dep, settings):
    """List exact before/after bytes; no publication or network operations."""
    require(settings and settings.get('host') == socket.gethostname(), 'set IPVLAN_HANDOFF.host for this machine')
    old = settings['old_network']
    require(re.fullmatch(r'[\w.-]+\.network', old) and old > dep.base, 'new exact .network must sort before old owner')
    parent = dep.root / old
    require(network_file(dep.parent) == parent, f'{parent} must be the current parent owner')
    require('/' not in old and old not in ('.','..') and
            not any(k == 'Address' and v.split('/')[0] in dep.ips for _,k,v in entries(parent)),
            'old parent must not declare static child addresses in its base file')
    keep, retire = settings['keep'], settings['retire']
    require(isinstance(keep, list) and isinstance(retire, dict) and set(keep).isdisjoint(retire), 'invalid drop-in handoff')
    names = set(keep) | set(retire)
    require(all(re.fullmatch(r'[\w.-]+\.conf', k) for k in names) and set(retire.values()) == set(dep.children),
            'declare each old child address and preserved drop-in')
    olddir = dep.root / (old + '.d'); newdir = dep.root / (dep.base + '.d')
    require(set(selected_files(dep.roots, old + '.d', '*.conf')) == {olddir / n for n in names}, 'old drop-in list has drifted')
    require(not list(selected_files(dep.roots, dep.base + '.d', '*.conf')) and
            not list(selected_files(dep.roots, '', dep.base)), 'target parent configuration is already owned')
    match = settings['old_match']
    require([v for s,k,v in entries(parent) if (s,k)==('Match','Name')] == [match], 'old [Match] has drifted')
    body, n = re.subn(rb'(?m)^([ \t]*Name[ \t]*=[ \t]*)'+re.escape(match.encode())+rb'[ \t]*$',
                      lambda m: m[1] + dep.parent.encode(), regular(parent))
    require(n == 1, 'could not narrow exactly one Name=')
    records = {dep.root / dep.base: (None, body)}
    for name in keep:
        require(not any(s == 'Match' or k in ('Address','IPVLAN') for s,k,v in entries(olddir/name)),
                f'review preserved drop-in with link or address declarations: {name}')
        records[newdir/name] = (None, regular(olddir/name))
    for name, child in retire.items():
        p=olddir/name
        require(list(entries(p)) == [('Network','Address',dep.children[child]['address'])], f'not the declared legacy address: {p}')
        records[p] = (regular(p), None)
    # A previously rendered service unit can move its existing bound-address
    # check to a child. No other byte change to the unit is accepted.
    if g := settings.get('move_bind_guard'):
        require(g['child'] in dep.children and re.fullmatch(r'[\w.-]+\.service',g['unit']), 'invalid bind guard')
        dest=Path('/etc/systemd/system')/g['unit']; active=regular(dest)
        addr=dep.children[g['child']]['address'].split('/')[0].encode()
        require(b'addr show dev '+dep.parent.encode()+b' to '+addr+b'/32' in active, 'unexpected existing service guard')
        candidate=regular(Path(g['rendered_unit']))
        require(candidate==active.replace(dep.parent.encode(),g['child'].encode()), 'staged service differs beyond interface change')
        records[dest]=(active,candidate)
    dep.check_copies(); dep.check_live(migration=True)
    require(not set(dep.children).intersection(x['ifname'] for x in ip('link','show')), 'child already exists')
    managed={dep.root/k:(None,v.encode()) for k,v in dep.files.items()}
    require(not records.keys() & managed.keys(), 'ambiguous destination')
    for p,(before,_) in (records | managed).items():
        require(not p.parent.is_symlink(),f'symlinked directory: {p.parent}')
        if before is None: require(not os.path.lexists(p), f'destination already exists: {p}')
        else: require(stat.S_IMODE(p.stat().st_mode)==0o644 and p.stat().st_uid==0 and p.stat().st_gid==0,
                      f'expected a root-owned 0644 file: {p}')
    return records, managed


def replace(path, before, after):
    require(not path.is_symlink() and not path.parent.is_symlink(),f'symlinked destination: {path}')
    current = regular(path) if path.exists() else None
    if current == after: return
    require(current == before, f'file has changed outside migration: {path}')
    if after is None: path.unlink(); return
    if not path.parent.exists():
        path.parent.mkdir(); path.parent.chmod(0o755)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write(after); f.flush(); os.fchmod(f.fileno(),0o644); os.fsync(f.fileno())
    os.replace(f.name,path)


def rollback(saved, timer=False):
    require(os.geteuid()==0 and saved.stat().st_uid==0 and stat.S_IMODE(saved.stat().st_mode)==0o700, 'invalid recovery directory')
    lock=(saved/'lock').open('a'); fcntl.flock(lock,fcntl.LOCK_EX)
    if timer and not (saved/'pending').exists(): return
    if (saved/'restored').exists(): return
    p=json.loads((saved/'profile.json').read_text()); validate(p)
    rows=json.loads((saved/'restore.json').read_text())
    for row in reversed(rows):
        target,old,new=row
        replace(Path(target),new.encode() if new is not None else None,old.encode() if old is not None else None)
    run('systemctl','daemon-reload'); run('networkctl','reload')
    links={l['ifname']:l for l in ip('-d','link','show')}
    for child in p['children']:
        l=links.get(child['name']);
        if l:
            require(l.get('link')==p['parent'] and l.get('linkinfo',{}).get('info_kind')=='ipvlan', 'unexpected child; inspect before removing')
            run('ip','link','del','dev',child['name'])
    run('networkctl','reconfigure',p['parent']); (saved/'pending').unlink(missing_ok=True); (saved/'restored').touch()
    print('Restored previous files and reconfigured '+p['parent'])


def main():
    if sys.argv[1:] in (['--rollback'],['--timer']):
        rollback(Path(__file__).resolve().parent,sys.argv[1]=='--timer'); return
    parser=argparse.ArgumentParser(); parser.add_argument('profile',type=Path); parser.add_argument('handoff',type=Path)
    parser.add_argument('action',choices=['plan','switch','confirm','rollback'],default='plan',nargs='?'); args=parser.parse_args()
    p=json.loads(args.profile.read_text()); validate(p); dep=Deployment(p,args.profile)
    h=json.loads(args.handoff.read_text()); require(h.get('host')==socket.gethostname(),'IPVLAN_HANDOFF.host does not match')
    saved=STATE_HOME/('ipvlan-handoff-'+dep.parent); unit='cf-ipvlan-recover-'+dep.parent
    if args.action != 'plan': require(os.geteuid()==0 and dep.root==SYSTEM_NETWORK_DIR,'run migration locally as root')
    if args.action=='rollback': rollback(saved); return
    if args.action=='confirm':
        lock=(saved/'lock').open('a'); fcntl.flock(lock,fcntl.LOCK_EX)
        dep.verify(); require((saved/'pending').exists(),'no pending migration')
        (saved/'pending').unlink(); run('systemctl','stop',unit+'.timer'); print('Confirmed; saved rollback is still available.'); return
    records, managed=inspect(dep,h)
    for path,(old,new) in (records|managed).items(): print('add' if old is None else 'retire' if new is None else 'move guard',path,flush=True)
    print(f'Recovery: sudo /usr/bin/python3 -I {saved}/handoff.py --rollback',flush=True)
    if args.action=='plan': return
    require(not saved.exists(),'a previous recovery snapshot exists; inspect and archive it explicitly before retrying')
    saved.mkdir(parents=True,mode=0o700); saved.chmod(0o700)
    (saved/'restore.json').write_text(json.dumps([[str(k),a.decode() if a is not None else None,b.decode() if b is not None else None] for k,(a,b) in (records|managed).items()]))
    (saved/'profile.json').write_text(json.dumps(p))
    for name in ('ipvlan.py','handoff.py'): shutil.copyfile(Path(__file__).resolve().with_name(name),saved/name)
    (saved/'pending').touch()
    run('systemd-run','--collect','--unit='+unit,'--on-active=6min','--timer-property=AccuracySec=1s',
        '/usr/bin/python3','-I',str(saved/'handoff.py'),'--timer')
    try:
        for path,(a,b) in records.items(): replace(path,a,b)
        run('systemctl','daemon-reload');run('networkctl','reload');run('networkctl','reconfigure',dep.parent)
        # Do not put an address on a child until networkd has released it on the old parent.
        for attempt in range(30):
            try: dep.preflight(); break
            except ValueError:
                if attempt==29: raise
                time.sleep(1)
        dep.apply(False)
    except BaseException:
        rollback(saved); raise
    print('Check external connectivity, DNS, NodePort and the existing NFS mount, then run migrate.sh confirm within six minutes.')


if __name__=='__main__':
    try: main()
    except (ValueError,OSError) as e: sys.exit(f'ipvlan handoff: {e}')
