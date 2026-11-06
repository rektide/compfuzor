#!/usr/bin/env python3
"""Exact compiled CONFIG bindings and emitted producer records, no filesystem writes."""
import copy
import sys
import yaml
from pathlib import Path
sys.path.insert(0, 'library/filter_plugins')
from ansible.errors import AnsibleFilterError
from config_definitions import compile_definitions
from config_registry import compile_receivers, compile_offer

def rejected(callback):
    try:
        callback()
    except AnsibleFilterError:
        return
    raise AssertionError('expected rejection')

def main():
    for playbook, recipe, references in [('mcp-cli.src.pb', 'mcp-cli', 'native-dollar-env'), ('amp.opt.pb', 'amp', 'none'), ('opencode.src.pb', 'server', 'rewrite-env')]:
        play = yaml.safe_load(Path(playbook).read_text())[0]['vars']
        # Materialize only known controller path references, not Jinja evaluation.
        configs = copy.deepcopy(play['CONFIGS'])
        for config in configs.values():
            config.pop('validate', None)
        contexts = copy.deepcopy(play.get('OPENCODE_CONFIG_CONTEXTS', play['CONFIG_CONTEXTS']))
        for binding in contexts['user']['configs'].values():
            binding['inputs'] = {key: value.replace('{{ETC}}', '/owner/etc') for key, value in binding['inputs'].items()}
        compiled = compile_definitions({}, '/owner/etc', '/owner/bin', configs, {'contexts': contexts})
        receiver = {'domain': 'mcp', 'definition': 'default', 'recipe': recipe, 'input': 'mcp-portable', 'context': 'user', 'accepts': {'transports': ['local', 'remote'], 'optional_fields': ['environment', 'headers'], 'references': references}}
        result = compile_receivers(compiled, {'main.user': receiver}, '/owner/etc', '/owner/bin')
        descriptor = next(f['json'] for f in result['contrib']['ETC_FILES'] if f['name'].endswith('main.user.json'))
        assert descriptor['config']['spec']['path'] == '/owner/etc/config/default/spec.json'
        assert descriptor['config']['recipe'] == recipe and descriptor['audience'] == 'user'
        for key, value in [('definition', 'missing'), ('recipe', 'missing'), ('input', 'missing'), ('context', 'canonical')]:
            rejected(lambda: compile_receivers(compiled, {'bad': {**receiver, key: value}}, '/owner/etc', '/owner/bin'))
        rejected(lambda: compile_receivers(compiled, {'../bad': receiver}, '/owner/etc', '/owner/bin'))
        rejected(lambda: compile_receivers(compiled, {'a': receiver, 'b': receiver}, '/owner/etc', '/owner/bin'))
        split = copy.deepcopy(compiled)
        split['instances']['default']['spec']['contexts']['user']['configs'][recipe]['inputs'][0] = {'path': '/other'}
        rejected(lambda: compile_receivers(split, {'a': receiver}, '/owner/etc', '/owner/bin'))
    # Two independent definitions reuse local names; CONFIG_DEFAULT cannot redirect receiver.
    declaration = {'configs': {'main.json': {'name': 'main', 'processor': 'json-deep-merge', 'inputs': [{'glob': 'mcp/*.json', 'name': 'portable', 'remote': True, 'place': {'at': 'servers', 'as': 'object'}}]}}, 'contexts': {'user': {'scope': 'user', 'root': '/client', 'configs': {'main': {'inputs': {'portable': '/alpha/mcp'}}}}}, 'etc': '/alpha'}
    beta = copy.deepcopy(declaration); beta['etc'] = '/beta'; beta['contexts']['user']['root'] = '/client-beta'; beta['contexts']['user']['configs']['main']['inputs']['portable'] = '/beta/mcp'
    compiled = compile_definitions({'alpha': declaration, 'beta': beta}, '/owner/etc', '/owner/bin', default='beta')
    receiver = {'domain': 'mcp', 'definition': 'alpha', 'recipe': 'main', 'input': 'portable', 'context': 'user', 'accepts': {'transports': ['remote'], 'references': 'none'}}
    result = compile_receivers(compiled, {'alpha.user': receiver}, '/owner/etc', '/owner/bin')
    descriptor = result['contrib']['ETC_FILES'][-1]['json']
    assert descriptor['config']['definition'] == 'alpha' and descriptor['config']['spec']['path'].endswith('/alpha/spec.json')
    offer = compile_offer({'id': 'playwright', 'name': 'playwright', 'receivers': []}, '/producer/etc', True, {'playwright-chrome': {}})
    assert [r['id'] for r in offer['files'][-1]['json']['records']] == ['playwright', 'playwright-chrome']
    assert offer['files'][-1]['json']['receivers'] == []
    rejected(lambda: compile_offer({'id': 'p'}, '/etc', True, {}))
    rejected(lambda: compile_offer({'id': 'p', 'name': 'same'}, '/etc', True, {'same': {}}))
    rejected(lambda: compile_offer({'id': 'p', 'receivers': ['a', 'a']}, '/etc', False, {'one': {}}))
    print('CONFIG MCP registry compiler: ok')

if __name__ == '__main__':
    main()
