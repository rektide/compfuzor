"""Explicit MCP advertisements over complete compiled CONFIGs; no registry writes."""
from __future__ import annotations
import copy
import posixpath
from ansible.template import accept_args_markers
from config_compile import _error, _mapping, _ID
from template_data import raw_copy_template_data
from registry_compile import registration_bins, compile_registry_policy
from runtime_bundles import compfuzor_runtime_bins

CONTRACT = "compfuzor.mcp.server/v1"

def identity(value):
    if not isinstance(value, str) or not _ID.fullmatch(value) or value.endswith('.disabled'):
        _error('MCP registry requires a safe stable identity')
    return value

def policy_files(policy, etc):
    return ([{'name': 'configs/mcp/policy.json', 'json': compile_registry_policy(policy)}], posixpath.join(etc, 'configs/mcp/policy.json')) if policy is not None else ([], None)

@accept_args_markers
def compile_receivers(compiled, declarations, etc, bins_dir, policy=None):
    compiled = copy.deepcopy(raw_copy_template_data(compiled))
    declarations = _mapping(raw_copy_template_data(declarations), 'CONFIG_RECEIVERS')
    if not declarations:
        return compiled
    files, locator = policy_files(raw_copy_template_data(policy), etc)
    bins, claimed = [], set()
    for id, raw in declarations.items():
        identity(id)
        raw = _mapping(raw, 'CONFIG receiver')
        if set(raw) - {'domain', 'definition', 'recipe', 'input', 'context', 'accepts', 'enabled'} or raw.get('domain') != 'mcp':
            _error('CONFIG receiver requires the mcp domain and known settings')
        definition, recipe, input, context = (raw.get(key) for key in ('definition', 'recipe', 'input', 'context'))
        spec = compiled.get('instances', {}).get(definition, {}).get('spec')
        if not spec or recipe not in spec['configs'] or context not in spec['contexts']:
            _error('CONFIG receiver names unknown exact definition/recipe/context')
        selected_context = spec['contexts'][context]
        if selected_context.get('canonical') or recipe not in selected_context['configs']:
            _error('CONFIG receiver requires noncanonical recipe context')
        selected = spec['configs'][recipe]
        inputs = [i for i in selected['inputs'] if i.get('name') == input]
        remote = spec.get('remotes', {}).get(input)
        if len(inputs) != 1 or not remote or remote['config'] != recipe:
            _error('CONFIG receiver requires one exact named remote input')
        source = inputs[0]
        if selected['processor'] != 'json-deep-merge' or source.get('place', {}).get('as') != 'object':
            _error('MCP receiver requires json-deep-merge object placement')
        # Controller cannot bind HOME/XDG/env selectors, so require declared exact
        # canonical inventories. Runtime independently checks physical resolution.
        bindings = selected_context['configs'][recipe]['inputs']
        expected = [{'path': i.get('file', i.get('directory'))} for i in selected['inputs']]
        if bindings != expected:
            _error('MCP receiver has split input inventory; bind every input to canonical paths')
        if any(i.get('fuzings') for i in selected['inputs']):
            _error('MCP pilot does not admit fuzings inventory')
        accepts = _mapping(raw.get('accepts'), 'MCP accepts')
        if set(accepts) - {'transports', 'optional_fields', 'references'} or not accepts.get('transports') or any(t not in ('local', 'remote') for t in accepts['transports']) or any(f not in ('environment', 'headers', 'cwd') for f in accepts.get('optional_fields', [])) or accepts.get('references') not in ('none', 'native-dollar-env', 'rewrite-env'):
            _error('invalid MCP capabilities')
        subst = source.get('envsubst')
        if (accepts['references'] == 'rewrite-env' and subst != {'reference': '{env:%s}'}) or (accepts['references'] != 'rewrite-env' and subst is not None):
            _error('MCP reference capability disagrees with envsubst')
        binding = (source['directory'], source['pattern'])
        if binding in claimed:
            _error('duplicate CONFIG receiver input binding')
        claimed.add(binding)
        audience = selected_context['scope']
        enabled = raw.get('enabled', True)
        if not isinstance(enabled, bool):
            _error('MCP enabled must be boolean')
        name = 'configs/mcp/consumers/{}/{}.json'.format(audience, id)
        descriptor = {'version': 1, 'id': id, 'audience': audience, 'enabled': enabled,
            'accepts': {'contract': CONTRACT, 'transports': accepts['transports'], 'optionalFields': accepts.get('optional_fields', []), 'references': accepts['references']},
            'config': {'spec': {'path': posixpath.join(etc, 'config', definition, 'spec.json')}, 'definition': definition, 'recipe': recipe, 'input': input, 'context': context, 'runner': {'path': posixpath.join(bins_dir, 'config/run.sh')}}, 'registration': 'link'}
        files.append({'name': name, 'json': descriptor})
        bins += registration_bins('mcp-consumer-' + id, 'config-mcp-consumers', posixpath.join(etc, name), audience, locator)
    compiled['contrib']['ETC_FILES'] += files
    compiled['contrib']['BINS'] += bins
    return compiled

@accept_args_markers
def compile_offer(registry, etc, shorthand=False, named=None, policy=None):
    raw = _mapping(raw_copy_template_data(registry), 'MCP_REGISTRY')
    if set(raw) - {'id', 'name', 'receivers', 'enabled', 'scope'}:
        _error('unknown MCP_REGISTRY setting')
    id = identity(raw.get('id'))
    records = []
    if shorthand:
        records.append({'id': identity(raw.get('name')), 'source': {'path': posixpath.join(etc, 'mcp.json')}})
    for name in sorted(raw_copy_template_data(named) or {}):
        records.append({'id': identity(name), 'source': {'path': posixpath.join(etc, 'mcp', name + '.json')}})
    if not records or len(set(r['id'] for r in records)) != len(records):
        _error('MCP offer requires unique exact emitted records (including shorthand)')
    receivers = raw.get('receivers')
    if receivers is not None:
        if not isinstance(receivers, list) or len(set(receivers)) != len(receivers):
            _error('MCP receivers requires null or unique list')
        for receiver in receivers:
            identity(receiver)
    audience = raw.get('scope', 'user')
    if audience not in ('user', 'system') or not isinstance(raw.get('enabled', True), bool):
        _error('invalid MCP scope/enabled')
    files, locator = policy_files(raw_copy_template_data(policy), etc)
    files.append({'name': 'configs/mcp/provider.json', 'json': {'version': 1, 'id': id, 'enabled': raw.get('enabled', True), 'contract': CONTRACT, 'records': records, 'receivers': receivers}})
    bins = compfuzor_runtime_bins() + registration_bins('mcp-provider', 'config-mcp-providers', posixpath.join(etc, 'configs/mcp/provider.json'), audience, locator)
    return {'files': files, 'bins': bins}

class FilterModule(object):
    def filters(self):
        return {'config_receivers_compile': compile_receivers, 'mcp_offer_compile': compile_offer}
