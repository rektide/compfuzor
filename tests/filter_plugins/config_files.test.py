#!/usr/bin/env python3
"""Exact, passive CONFIG file ownership and receiver compilation."""
import copy
import sys
from pathlib import Path

import yaml
from ansible.errors import AnsibleFilterError

sys.path.insert(0, 'library/filter_plugins')
from config_definitions import compile_definitions
from config_registry import compile_file_offers, compile_receivers


def rejected(callback):
    try:
        callback()
    except AnsibleFilterError:
        return
    raise AssertionError('expected rejection')


def main():
    shared = yaml.safe_load(Path('vars/tmux-plugins.yaml').read_text())
    definitions = shared['CONFIG_DEFINITIONS']
    definitions['tmux']['contexts']['user']['subpath'] = 'tmux/manager'
    # Exact definition selection, even beside a different default and same input.
    definitions['other'] = copy.deepcopy(definitions['tmux'])
    definitions['other']['etc'] = '/other'
    definitions['other']['contexts']['user']['subpath'] = 'other'
    compiled = compile_definitions(definitions, '/owner/etc', '/owner/bin', default='other')
    original = copy.deepcopy(compiled)
    receiver = next(iter(shared['CONFIG_RECEIVERS'].values()))
    result = compile_receivers(compiled, {'manager.plugins.user': receiver}, '/owner/etc', '/owner/bin')
    descriptor = result['contrib']['ETC_FILES'][-1]['json']
    assert compiled == original  # packaging is a pure contribution, no mutations
    assert descriptor == {
        'version': 1, 'id': 'manager.plugins.user', 'audience': 'user', 'enabled': True,
        'accepts': {'contract': 'compfuzor.tmux.plugins/v1'}, 'registration': 'link',
        'config': {'spec': {'path': '/owner/etc/config/tmux/spec.json'}, 'definition': 'tmux',
                   'recipe': 'plugins', 'input': 'plugins', 'context': 'user',
                   'runner': {'path': '/owner/bin/config/run.sh'}}}
    assert all(not b.get('run', False) and b.get('compose') is False
               for b in result['contrib']['BINS'][-2:])
    for field, value in [('definition', 'missing'), ('recipe', 'missing'), ('input', 'missing'),
                         ('context', 'canonical'), ('context', []), ('domain', 'tmux'),
                         ('accepts', {'contract': 'tmux'}), ('enabled', 'false'),
                         ('accepts', {'contract': 'compfuzor.tmux.plugins/v1', 'transports': ['local']})]:
        rejected(lambda: compile_receivers(compiled, {'bad': {**receiver, field: value}}, '/owner/etc', '/owner/bin'))
    rejected(lambda: compile_receivers(compiled, {'a': receiver, 'b': receiver}, '/owner/etc', '/owner/bin'))
    not_remote = copy.deepcopy(compiled)
    not_remote['instances']['tmux']['spec']['remotes'] = {}
    rejected(lambda: compile_receivers(not_remote, {'bad': receiver}, '/owner/etc', '/owner/bin'))

    empty = compile_definitions({}, '/producer/etc', '/producer/bin')
    for playbook, filename in [('tmux-resurrect.etc.pb', '80-resurrect.conf'),
                               ('tmux-continuum.etc.pb', '99-continuum.conf')]:
        variables = yaml.safe_load(Path(playbook).read_text())[0]['vars']
        offer = next(iter(variables['CONFIG_OFFERS'].values()))
        result = compile_file_offers(empty, {'producer.plugins': offer}, '/producer/etc', variables['ETC_FILES'])
        assert empty['contrib']['ETC_FILES'] == []
        assert result['instances'] == {} and result['contrib']['PKGS'] == []
        assert result['contrib']['ETC_FILES'][-1]['json'] == {
            'version': 1, 'id': 'producer.plugins', 'audience': 'user', 'enabled': True,
            'contract': 'compfuzor.tmux.plugins/v1',
            'files': [{'name': filename, 'source': {'path': '/producer/etc/' + filename}}]}
        rejected(lambda: compile_file_offers(empty, {'bad': offer}, '/producer/etc', []))

    base = {'domain': 'files', 'contract': 'example.fragments/v1', 'files': [{'etc_file': 'part'}]}
    # Reuse the real filesystem writer's dest precedence, not ETC + identity.
    records = [{'name': 'part', 'dest': 'fragments/70-fragment.conf', 'content': 'literal\n'}]
    result = compile_file_offers(compiled, {'offer': base}, '/owner/etc', records)
    assert result['contrib']['ETC_FILES'][-1]['json']['files'] == [
        {'name': '70-fragment.conf', 'source': {'path': '/owner/etc/fragments/70-fragment.conf'}}]
    ordered = {**base, 'files': [{'definition': 'tmux', 'recipe': 'plugins'}, {'etc_file': 'part'}]}
    result = compile_file_offers(compiled, {'offer': ordered}, '/owner/etc', records)
    assert [f['name'] for f in result['contrib']['ETC_FILES'][-1]['json']['files']] == ['tmux-plugins.conf', '70-fragment.conf']
    for files in [[], [{'path': '/arbitrary.conf'}], [{'glob': '*.conf'}], [{'etc_file': 'missing'}],
                  [{'definition': 'missing', 'recipe': 'plugins'}], [{'definition': 'tmux', 'recipe': 'missing'}],
                  [{'etc_file': 'part'}, {'etc_file': 'part'}]]:
        rejected(lambda: compile_file_offers(compiled, {'offer': {**base, 'files': files}}, '/owner/etc', records))
    for records in [[records[0], records[0]], [{'name': 'part', 'line': 'value'}],
                    [{'name': 'part', 'copyDir': True}], [{'name': 'part', 'dest': '~/file.conf'}],
                    [{'name': 'part', 'dest': '/path/../bad\n.conf'}]]:
        rejected(lambda: compile_file_offers(compiled, {'offer': base}, '/owner/etc', records))
    for change in [{'scope': 'other'}, {'enabled': 'false'}, {'receivers': []}, {'domain': 'mcp'}]:
        rejected(lambda: compile_file_offers(compiled, {'offer': {**base, **change}}, '/owner/etc', []))
    print('CONFIG file ownership/receiver compiler: ok')


if __name__ == '__main__':
    main()
