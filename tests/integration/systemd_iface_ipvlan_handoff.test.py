#!/usr/bin/env python3
"""Rehearse the actual first-migration and timer restoration against private networkd files."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'files/systemd-iface-ipvlan'))
import handoff as h


def rehearse():
    scratch=ROOT/'.test-agent/systemd-iface-ipvlan';scratch.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch) as tmp:
        top=Path(tmp);net=top/'network';old=net/'en.network.d';old.mkdir(parents=True)
        etc=top/'etc';etc.mkdir(); base=net/'en.network';base.write_text('[Match]\nName=en*\n[Network]\nDHCP=yes\n')
        keep=old/'mdns.conf';keep.write_text('[Network]\nMulticastDNS=yes\n')
        legacy=old/'extra.conf';legacy.write_text('[Network]\nAddress=198.18.1.8/22\n');legacy.chmod(0o644)
        profile={'parent':'eno1','parent_network':'10-cf-eno1','children':[{'name':'iv-node','address':'198.18.1.8/22','metric':100}],
                 'network_dir':str(net),'peer':'198.18.1.7','link_local':'no','ipv6_accept_ra':False}
        p=etc/'ipvlan.json';p.write_text(json.dumps(profile));q=etc/'handoff.json'
        q.write_text(json.dumps({'host':socket.gethostname(),'old_network':'en.network','old_match':'en*','keep':['mdns.conf'],'retire':{'extra.conf':'iv-node'}}))
        dep=h.Deployment(profile,p)
        for k,v in dep.files.items(): (etc/Path(k).name).write_text(v)
        def files(): return {k.relative_to(net):k.read_bytes() for k in net.rglob('*') if k.is_file()}
        initial=files();calls=[]
        def apply(current,_):
            for k,v in current.files.items(): h.replace(net/k,None,v.encode())
        prefix=['handoff',str(p),str(q)]
        with patch.object(h,'SYSTEM_NETWORK_DIR',net), patch.object(h,'STATE_HOME',top/'state'), patch.object(h,'network_file',return_value=base), \
             patch.object(h,'run',side_effect=lambda *cmd:calls.append(cmd)), patch.object(h,'ip',return_value=[]), \
             patch.object(h.Deployment,'check_live'), patch.object(h.Deployment,'preflight'), patch.object(h.Deployment,'apply',new=apply):
            with patch.object(sys,'argv',prefix+['plan']): h.main()
            assert files()==initial and not calls
            with patch.object(sys,'argv',prefix+['switch']): h.main()
            assert calls[0][0]=='systemd-run' and '--on-active=6min' in calls[0]
            assert not legacy.exists() and keep.exists() and base.read_bytes()==initial[Path('en.network')]
            assert (net/'10-cf-eno1.network').read_bytes()==base.read_bytes().replace(b'Name=en*',b'Name=eno1')
            saved=top/'state/ipvlan-handoff-eno1';assert (saved/'pending').exists()
            h.rollback(saved,timer=True);assert files()==initial and not (saved/'pending').exists()
            count=len(calls);h.rollback(saved,timer=True);assert len(calls)==count


if __name__=='__main__':
    if sys.argv[1:] != ['--mapped-test']:
        subprocess.run(['unshare','--user','--map-root-user','--net','--',sys.executable,__file__,'--mapped-test'],check=True)
    else:
        assert os.getuid()==0 and '4294967295' not in Path('/proc/self/uid_map').read_text()
        rehearse();print('Private file handoff and rollback passed')
