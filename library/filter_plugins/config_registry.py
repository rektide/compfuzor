"""Exact CONFIG receiver/file ownership descriptions; packaging never registers."""
from __future__ import annotations
import copy
import posixpath
import re
from ansible.template import accept_args_markers
from config_compile import _error, _mapping, _sequence, _ID
from artifact_links import compile_family_entries
from template_data import raw_copy_template_data
from registry_compile import registration_bins, compile_registry_policy
from runtime_bundles import compfuzor_runtime_bins

CONTRACT = "compfuzor.mcp.server/v1"

def identity(value):
    if not isinstance(value, str) or not _ID.fullmatch(value) or value.endswith('.disabled'):
        _error('CONFIG registry requires a safe stable identity')
    return value

def policy_files(policy, etc, domain='mcp'):
    name = 'configs/{}/policy.json'.format(domain)
    return ([{'name': name, 'json': compile_registry_policy(policy)}], posixpath.join(etc, name)) if policy is not None else ([], None)

def file_contract(value):
    if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]*/v[1-9][0-9]*', value):
        _error('file contract requires a namespaced versioned identity, e.g. compfuzor.tmux.plugins/v1')
    return value

def receiver_binding(compiled, raw, etc, bins_dir):
    """Bind identity, not CONFIG_DEFAULT; domain compatibility stays with its caller."""
    definition, recipe, input, context = (raw.get(key) for key in ('definition', 'recipe', 'input', 'context'))
    for value in (definition, recipe, input, context):
        identity(value)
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
    binding = {'spec': {'path': posixpath.join(etc, 'config', definition, 'spec.json')},
        'definition': definition, 'recipe': recipe, 'input': input, 'context': context,
        'runner': {'path': posixpath.join(bins_dir, 'config/run.sh')}}
    return selected_context, selected, inputs[0], binding

def mcp_accepts(raw, selected_context, selected, source, recipe):
    if selected['processor'] != 'json-deep-merge' or source.get('place', {}).get('as') != 'object':
        _error('MCP receiver requires json-deep-merge object placement')
    # Controller cannot bind HOME/XDG/env selectors. This is MCP's operative
    # canonical-only pilot restriction, not a generic passive file contract.
    bindings = selected_context['configs'][recipe]['inputs']
    expected = [{'path': i.get('file', i.get('directory'))} for i in selected['inputs']]
    if bindings != expected:
        _error('MCP receiver has split input inventory; bind every input to canonical paths')
    if any(i.get('fuzings') for i in selected['inputs']):
        _error('MCP pilot does not admit fuzings inventory')
    accepts = _mapping(raw, 'MCP accepts')
    if set(accepts) - {'transports', 'optional_fields', 'references'} or not isinstance(accepts.get('transports'), list) or not accepts['transports'] or any(t not in ('local', 'remote') for t in accepts['transports']) or not isinstance(accepts.get('optional_fields', []), list) or any(f not in ('environment', 'headers', 'cwd') for f in accepts.get('optional_fields', [])) or accepts.get('references') not in ('none', 'native-dollar-env', 'rewrite-env'):
        _error('invalid MCP capabilities')
    subst = source.get('envsubst')
    if (accepts['references'] == 'rewrite-env' and subst != {'reference': '{env:%s}'}) or (accepts['references'] != 'rewrite-env' and subst is not None):
        _error('MCP reference capability disagrees with envsubst')
    return {'contract': CONTRACT, 'transports': accepts['transports'], 'optionalFields': accepts.get('optional_fields', []), 'references': accepts['references']}

@accept_args_markers
def compile_receivers(compiled, declarations, etc, bins_dir, policy=None, file_policy=None):
    compiled = copy.deepcopy(raw_copy_template_data(compiled))
    declarations = _mapping(raw_copy_template_data(declarations), 'CONFIG_RECEIVERS')
    if not declarations:
        return compiled
    files, bins, claimed, policies = [], [], set(), {}
    for id, raw in declarations.items():
        identity(id)
        raw = _mapping(raw, 'CONFIG receiver')
        domain = raw.get('domain')
        if set(raw) - {'domain', 'definition', 'recipe', 'input', 'context', 'accepts', 'enabled'} or domain not in ('mcp', 'files'):
            _error('CONFIG receiver requires the mcp or files domain and known settings')
        selected_context, selected, source, config = receiver_binding(compiled, raw, etc, bins_dir)
        if domain == 'mcp':
            accepts = mcp_accepts(raw.get('accepts'), selected_context, selected, source, raw['recipe'])
        else:
            accepts = _mapping(raw.get('accepts'), 'file accepts')
            if set(accepts) != {'contract'}:
                _error('file accepts requires only contract; domain semantics are not MCP capabilities')
            accepts = {'contract': file_contract(accepts['contract'])}
        binding = (source['directory'], source['pattern'])
        if binding in claimed:
            _error('duplicate CONFIG receiver input binding')
        claimed.add(binding)
        audience = selected_context['scope']
        enabled = raw.get('enabled', True)
        if not isinstance(enabled, bool):
            _error('CONFIG receiver enabled must be boolean')
        if domain not in policies:
            extra, locator = policy_files(raw_copy_template_data(policy if domain == 'mcp' else file_policy), etc, domain)
            files += extra
            policies[domain] = locator
        name = 'configs/{}/consumers/{}/{}.json'.format(domain, audience, id)
        descriptor = {'version': 1, 'id': id, 'audience': audience, 'enabled': enabled,
            'accepts': accepts, 'config': config, 'registration': 'link'}
        files.append({'name': name, 'json': descriptor})
        role = 'mcp' if domain == 'mcp' else 'file'
        bins += registration_bins(role + '-consumer-' + id, 'config-' + role + '-consumers', posixpath.join(etc, name), audience, policies[domain])
    compiled['contrib']['ETC_FILES'] += files
    compiled['contrib']['BINS'] += bins
    return compiled

@accept_args_markers
def compile_file_offers(compiled, declarations, etc, etc_files=None, policy=None):
    """Offer only exact emitted CONFIG outputs or existing ETC_FILES identities."""
    compiled = copy.deepcopy(raw_copy_template_data(compiled))
    declarations = _mapping(raw_copy_template_data(declarations), 'CONFIG_OFFERS')
    if not declarations:
        return compiled
    # Same destination precedence/identity as the real filesystem writer. No
    # source path duplication, guessed ETC joins, or scan of deployed residue.
    artifacts = compile_family_entries(raw_copy_template_data(etc_files), 'ETC_FILES', 'etc', etc)
    files, locator = policy_files(raw_copy_template_data(policy), etc, 'files')
    bins = compfuzor_runtime_bins()
    for id, raw in declarations.items():
        identity(id)
        raw = _mapping(raw, 'CONFIG offer')
        if set(raw) - {'domain', 'contract', 'scope', 'enabled', 'files'} or raw.get('domain') != 'files':
            _error('CONFIG offer requires the files domain and known settings')
        contract = file_contract(raw.get('contract'))
        audience, enabled = raw.get('scope', 'user'), raw.get('enabled', True)
        if audience not in ('user', 'system') or not isinstance(enabled, bool):
            _error('invalid CONFIG offer scope/enabled')
        offered, paths, names = [], set(), set()
        for reference in _sequence(raw.get('files'), 'CONFIG offer files'):
            reference = _mapping(reference, 'CONFIG offer file reference')
            if set(reference) == {'etc_file'}:
                matches = [a for a in artifacts if a['identity'] == reference['etc_file']]
                if len(matches) != 1 or matches[0]['writer'] != 'copy' or (isinstance(matches[0]['item'], dict) and matches[0]['item'].get('copyDir')):
                    _error('CONFIG offer etc_file requires one exact emitted ETC_FILES file identity')
                path = matches[0]['resolved_dest']
            elif set(reference) == {'definition', 'recipe'}:
                definition, recipe = reference['definition'], reference['recipe']
                identity(definition); identity(recipe)
                spec = compiled.get('instances', {}).get(definition, {}).get('spec', {})
                selected = spec.get('configs', {}).get(recipe)
                if not selected:
                    _error('CONFIG offer names unknown exact definition/recipe output')
                path = selected['output']
            else:
                _error('CONFIG offer file requires etc_file or exact definition/recipe, not arbitrary paths/globs')
            if not path.startswith('/') or any(c in path for c in '\0\r\n\t'):
                _error('CONFIG offer source must be an exact absolute emitted file')
            name = identity(posixpath.basename(path))
            if name in names or path in paths:
                _error('CONFIG offer requires unique literal filenames and source paths')
            names.add(name); paths.add(path)
            offered.append({'name': name, 'source': {'path': path}})
        if not offered:
            _error('CONFIG offer requires at least one exact emitted file')
        name = 'configs/files/providers/{}/{}.json'.format(audience, id)
        files.append({'name': name, 'json': {'version': 1, 'id': id, 'audience': audience, 'enabled': enabled, 'contract': contract, 'files': offered}})
        bins += registration_bins('file-provider-' + id, 'config-file-providers', posixpath.join(etc, name), audience, locator)
    for family, records in [('ETC_FILES', files), ('BINS', bins)]:
        for record in records:
            if record not in compiled['contrib'][family]:
                compiled['contrib'][family].append(record)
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
        return {'config_receivers_compile': compile_receivers, 'config_offers_compile': compile_file_offers, 'mcp_offer_compile': compile_offer}
