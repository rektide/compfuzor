#!/usr/bin/env python3
"""Render real tmux declarations; publish references only into isolated registries."""
import json
import os
from pathlib import Path
import runpy
import tempfile
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
helpers = runpy.run_path(str(ROOT / 'tests/integration/tmux_plugins.test.py'))
render, run = helpers['render'], helpers['run']


def main():
    with tempfile.TemporaryDirectory(prefix='config-file-registry-', dir='/tmp/opencode') as tmp:
        root = Path(tmp)
        environment = {**os.environ, 'HOME': str(root / 'home'),
            **{key: str(root / key.lower()) for key in ['XDG_DATA_HOME', 'XDG_DATA_DIRS',
              'XDG_CONFIG_HOME', 'XDG_CONFIG_DIRS', 'XDG_STATE_HOME', 'XDG_CACHE_HOME', 'XDG_RUNTIME_DIR']}}
        for key in ['HOME', 'XDG_DATA_HOME', 'XDG_DATA_DIRS', 'XDG_CONFIG_HOME', 'XDG_CONFIG_DIRS']:
            Path(environment[key]).mkdir()
        p, c = root / 'registry/providers', root / 'registry/consumers'
        policy = {'version': 1, 'audiences': {'user': {
            'providers': {'roots': [str(p)], 'writeRoot': str(p)},
            'consumers': {'roots': [str(c)], 'writeRoot': str(c)}}}}
        declarations = []
        with patch.dict(os.environ, environment):
            for manager in ['tpm-ahiru', 'tmux-tpm']:
                owner = render(root / manager, manager + '.src.pb',
                    {'CONFIG_DEFAULT': 'other', 'CONFIG_REGISTRY_POLICY': policy})
                id = manager + '.plugins.user'
                descriptor = owner / f'etc/configs/files/consumers/user/{id}.json'
                data = json.loads(descriptor.read_text())
                assert data['config'] == {'definition': 'tmux', 'recipe': 'plugins', 'input': 'plugins',
                    'context': 'user', 'spec': {'path': str(owner / 'etc/config/tmux/spec.json')},
                    'runner': {'path': str(owner / 'bin/config/run.sh')}}
                assert data['accepts'] == {'contract': 'compfuzor.tmux.plugins/v1'}
                assert json.loads((owner / 'etc/config/instances.json').read_text())['default'] == 'other'
                assert not (owner / 'etc/tmux-plugins.conf').exists()  # generation is not assembly
                assert not list((owner / 'etc/tmux-plugins.d').glob('*resurrect*'))
                declarations.append((owner, 'consumer', id, descriptor))
            for producer, filename in [('tmux-resurrect', '80-resurrect.conf'),
                                       ('tmux-continuum', '99-continuum.conf')]:
                owner = render(root / producer, producer + '.etc.pb', {'CONFIG_REGISTRY_POLICY': policy})
                id = producer + '.plugins'
                descriptor = owner / f'etc/configs/files/providers/user/{id}.json'
                data = json.loads(descriptor.read_text())
                assert data['files'] == [{'name': filename, 'source': {'path': str(owner / 'etc' / filename)}}]
                assert data['contract'] == 'compfuzor.tmux.plugins/v1' and data['audience'] == 'user'
                assert not (owner / 'etc/config.spec.json').exists()  # no dummy receiving CONFIG
                # Unrelated emitted residue does not enter the descriptor on reinspection.
                (owner / 'etc/00-unoffered.conf').write_text('not an offer\n')
                assert len(json.loads(descriptor.read_text())['files']) == 1
                declarations.append((owner, 'provider', id, descriptor))
            assert not p.exists() and not c.exists()
            for key in ['XDG_DATA_HOME', 'XDG_DATA_DIRS', 'XDG_CONFIG_HOME', 'XDG_CONFIG_DIRS']:
                assert not (Path(environment[key]) / 'compfuzor').exists()
            for owner, role, id, descriptor in declarations:
                status = run([owner / f'bin/status-file-{role}-{id}.sh', '--json'], owner, check=False)
                assert status.returncode == 1 and json.loads(status.stdout)['disposition'] == 'create'
                assert not p.exists() and not c.exists()
            for owner, role, id, descriptor in declarations:
                registered = run([owner / f'bin/register-file-{role}-{id}.sh', '--json'], owner)
                destination = (p if role == 'provider' else c) / (id + '.json')
                assert registered.returncode == 0 and destination.is_symlink()
                assert destination.resolve() == descriptor
                assert json.loads(run([owner / f'bin/status-file-{role}-{id}.sh', '--json'], owner).stdout)['disposition'] == 'current'
            runtime = declarations[0][0] / 'bin/compfuzor-runtime.mjs'
            policy_path = declarations[0][0] / 'etc/configs/files/policy.json'
            for role in ['providers', 'consumers']:
                result = json.loads(run([runtime, 'registry', 'list', '--collection', 'config-file-' + role,
                    '--scope', 'user', '--registry-policy', policy_path, '--json'], root).stdout)
                assert len(result['records']) == 2 and all(record['state'] == 'active' for record in result['records'])
            # Registry state is passive: no aggregate, native root or manager activation.
            for owner, role, id, descriptor in declarations:
                assert not (owner / 'etc/tmux-plugins.conf').exists()
            assert not (Path(environment['HOME']) / '.tmux.conf').exists()
            assert not (Path(environment['XDG_CONFIG_HOME']) / 'tmux').exists()
        print('ok: real tmux declarations, exact file offers and passive registry publication')


if __name__ == '__main__':
    main()
